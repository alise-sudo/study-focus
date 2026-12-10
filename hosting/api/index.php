<?php
declare(strict_types=1);

const SESSION_SECONDS = 14 * 24 * 60 * 60;
const CATEGORIES = ['theory', 'practice', 'reading', 'review'];

final class RequestError extends RuntimeException {}

function sendJson(array $payload, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($payload ?: (object) [], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    exit;
}

function randomKey(int $bytes): string
{
    return bin2hex(random_bytes($bytes));
}

function openDatabase(): PDO
{
    $documentRoot = dirname(__DIR__);
    $storage = getenv('FOCUS_DATA_DIR') ?: dirname($documentRoot) . '/.focus-data-' . basename($documentRoot);
    if (!is_dir($storage) && !@mkdir($storage, 0700, true) && !is_dir($storage)) {
        throw new RuntimeException('Cannot create private data directory.');
    }
    $location = realpath($storage);
    $root = realpath($documentRoot);
    if ($location === false || $root === false || $location === $root || str_starts_with($location, $root . DIRECTORY_SEPARATOR)) {
        throw new RuntimeException('The data directory must be outside the document root.');
    }
    $database = new PDO('sqlite:' . $location . DIRECTORY_SEPARATOR . 'focus.sqlite3');
    $database->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $database->exec('PRAGMA foreign_keys = ON');
    $database->exec('PRAGMA busy_timeout = 4000');
    if ((int) $database->query('PRAGMA user_version')->fetchColumn() === 0) {
        $database->exec('BEGIN IMMEDIATE');
        try {
            if ((int) $database->query('PRAGMA user_version')->fetchColumn() === 0) {
                $database->exec(require __DIR__ . '/schema.php');
                $database->exec('PRAGMA user_version = 1');
            }
            $database->exec('COMMIT');
        } catch (Throwable $error) {
            $database->exec('ROLLBACK');
            throw $error;
        }
    }
    return $database;
}

function query(PDO $database, string $sql, array $parameters = []): PDOStatement
{
    $statement = $database->prepare($sql);
    $statement->execute($parameters);
    return $statement;
}

function isLocal(): bool
{
    return PHP_SAPI === 'cli-server' && (bool) preg_match('/^(127\.0\.0\.1|localhost)(:\d+)?$/D', $_SERVER['HTTP_HOST'] ?? '');
}

function cookieName(): string
{
    return isLocal() ? 'focus_session' : '__Host-focus_session';
}

function setSessionCookie(string $token, int $age): void
{
    setcookie(cookieName(), $token, [
        'expires' => time() + $age,
        'path' => '/',
        'secure' => !isLocal(),
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
}

function readInput(): array
{
    $type = strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '', 2)[0]));
    if ($type !== 'application/json') throw new RequestError('Ожидался JSON.', 415);
    $content = file_get_contents('php://input', false, null, 0, 4097);
    if ($content === false) throw new RequestError('Не удалось прочитать запрос.', 400);
    if (strlen($content) > 4096) throw new RequestError('Слишком большой запрос.', 413);
    try {
        $value = json_decode($content, true, 16, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        throw new RequestError('Некорректный JSON.', 400);
    }
    if (!is_array($value)) throw new RequestError('Ожидался объект JSON.', 400);
    return $value;
}

function normalizedText(mixed $value): string
{
    return is_string($value) ? preg_replace('/^\s+|\s+$/u', '', $value) : '';
}

function textLength(string $text): int
{
    return preg_match_all('/./us', $text) + preg_match_all('/[\x{10000}-\x{10FFFF}]/u', $text);
}

function validateEntry(array $values): array
{
    $title = normalizedText($values['title'] ?? null);
    $note = normalizedText($values['note'] ?? null);
    $category = $values['category'] ?? null;
    $minutes = $values['minutes'] ?? null;
    $date = $values['date'] ?? null;
    $errors = [];
    if ($title === '' || textLength($title) > 80) $errors['title'] = 'Введите тему от 1 до 80 символов.';
    if (!in_array($category, CATEGORIES, true)) $errors['category'] = 'Выберите категорию.';
    if (!is_int($minutes) || $minutes < 1 || $minutes > 720) $errors['minutes'] = 'Введите целое число от 1 до 720.';
    if (!is_string($date) || !preg_match('/^20\d\d-\d\d-\d\d$/D', $date)
        || !checkdate((int) substr($date, 5, 2), (int) substr($date, 8, 2), (int) substr($date, 0, 4))) {
        $errors['date'] = 'Укажите существующую дату с 2000 по 2099 год.';
    }
    if (textLength($note) > 140) $errors['note'] = 'Сократите заметку до 140 символов.';
    if ($errors) sendJson(['message' => 'Проверьте поля записи.', 'errors' => $errors], 422);
    return compact('title', 'note', 'category', 'minutes', 'date');
}

function issueSession(PDO $database, array $profile, ?string $previous, ?string $key = null): never
{
    $token = randomKey(32);
    $database->beginTransaction();
    try {
        if ($key !== null) {
            query($database, 'INSERT INTO profiles (id, name, key_hash) VALUES (?, ?, ?)',
                [$profile['id'], $profile['name'], hash('sha256', $key)]);
        }
        query($database, 'DELETE FROM sessions WHERE expires_at <= ? OR token_hash = ?', [time(), $previous]);
        query($database, 'INSERT INTO sessions (token_hash, profile_id, expires_at) VALUES (?, ?, ?)',
            [hash('sha256', $token), $profile['id'], time() + SESSION_SECONDS]);
        $database->commit();
    } catch (Throwable $error) {
        if ($database->inTransaction()) $database->rollBack();
        throw $error;
    }
    setSessionCookie($token, SESSION_SECONDS);
    $payload = ['profile' => $profile];
    if ($key !== null) $payload['key'] = implode('-', str_split($key, 4));
    sendJson($payload, $key === null ? 200 : 201);
}

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");

try {
    $method = $_SERVER['REQUEST_METHOD'] ?? '';
    $action = $_GET['action'] ?? '';
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $expectedOrigin = (isLocal() ? 'http://' : 'https://') . ($_SERVER['HTTP_HOST'] ?? '');
    if ($method !== 'GET' && $origin !== '' && $origin !== $expectedOrigin) {
        throw new RequestError('Источник запроса не разрешён.', 403);
    }

    $database = openDatabase();
    if ($method === 'GET' && $action === 'health') {
        $database->query('SELECT id FROM profiles LIMIT 1');
        sendJson(['ready' => true]);
    }

    $token = $_COOKIE[cookieName()] ?? '';
    $session = is_string($token) && preg_match('/^[a-f0-9]{64}$/D', $token) ? hash('sha256', $token) : null;
    if ($method === 'POST' && $action === 'profiles') {
        $name = normalizedText(readInput()['name'] ?? null);
        if ($name === '' || textLength($name) > 40) throw new RequestError('Введите имя от 1 до 40 символов.', 422);
        issueSession($database, ['id' => randomKey(16), 'name' => $name], $session, randomKey(16));
    }
    if ($method === 'POST' && $action === 'login') {
        $key = strtolower(preg_replace('/[\s-]/u', '', normalizedText(readInput()['key'] ?? null)));
        $profile = preg_match('/^[a-f0-9]{32}$/D', $key)
            ? query($database, 'SELECT id, name FROM profiles WHERE key_hash = ?', [hash('sha256', $key)])->fetch() : false;
        if (!$profile) throw new RequestError('Проверьте код входа и повторите попытку.', 401);
        issueSession($database, $profile, $session);
    }
    if ($method === 'POST' && $action === 'logout') {
        if ($session !== null) query($database, 'DELETE FROM sessions WHERE token_hash = ?', [$session]);
        setSessionCookie('', -3600);
        sendJson([]);
    }

    $profile = $session !== null ? query($database, 'SELECT profiles.id, profiles.name FROM profiles JOIN sessions
        ON profiles.id = sessions.profile_id WHERE sessions.token_hash = ? AND sessions.expires_at > ?', [$session, time()])->fetch() : false;
    if ($method === 'GET' && $action === 'profile') sendJson(['profile' => $profile ?: null]);
    if (!$profile) throw new RequestError('Войдите в профиль.', 401);

    if ($method === 'GET' && $action === 'entries') {
        $entries = query($database, 'SELECT id, title, category, minutes, date, note FROM entries
            WHERE profile_id = ? ORDER BY date DESC, created_at DESC, id DESC', [$profile['id']])->fetchAll();
        sendJson(['entries' => $entries]);
    }
    if ($method === 'POST' && $action === 'entries') {
        $entry = validateEntry(readInput());
        $entry['id'] = randomKey(16);
        query($database, 'INSERT INTO entries (id, profile_id, title, category, minutes, date, note, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [$entry['id'], $profile['id'], $entry['title'], $entry['category'],
            $entry['minutes'], $entry['date'], $entry['note'], (int) (microtime(true) * 1000)]);
        sendJson(['entry' => $entry], 201);
    }
    if ($method === 'DELETE' && $action === 'entries') {
        $id = $_GET['id'] ?? '';
        if (is_string($id) && preg_match('/^[a-f0-9]{32}$/D', $id)
            && query($database, 'DELETE FROM entries WHERE id = ? AND profile_id = ?', [$id, $profile['id']])->rowCount() > 0) {
            sendJson([]);
        }
        throw new RequestError('Запись не найдена.', 404);
    }
    throw new RequestError('Страница не найдена.', 404);
} catch (RequestError $error) {
    sendJson(['message' => $error->getMessage()], $error->getCode());
} catch (Throwable $error) {
    error_log('Focus: ' . $error->getMessage());
    sendJson(['message' => 'Сервис временно недоступен. Попробуйте ещё раз.'], 500);
}
