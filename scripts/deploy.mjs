import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFile, readFile, readdir } from 'node:fs/promises';
import { apiPath } from '../shared/api.js';

const {
  REG_FTPS_HOST: host, REG_FTPS_USER: user, REG_FTPS_PASSWORD: password,
  PUBLIC_URL: publicUrl, GITHUB_STEP_SUMMARY: summary,
} = process.env;
if (!host || !/^[a-z0-9][a-z0-9.-]+$/i.test(host) || !user || !password || /[\r\n]/.test(user + password) || !publicUrl) {
  throw new Error('Укажите REG_FTPS_HOST, REG_FTPS_USER, REG_FTPS_PASSWORD и PUBLIC_URL.');
}
const origin = new URL(publicUrl);
if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
  throw new Error('PUBLIC_URL должен быть корнем HTTPS-сайта.');
}
const revision = JSON.parse(await readFile('dist/version.json', 'utf8')).revision;
const config = 'user = ' + JSON.stringify(`${user}:${password}`) + '\n';
const curl = process.platform === 'win32' ? 'curl.exe' : 'curl';

function upload(path, atomic = false) {
  const [file] = path.split('/').slice(-1);
  const prefix = path.slice(0, -file.length);
  const temporary = `.focus-upload-${randomBytes(8).toString('hex')}${file.endsWith('.php') ? '.php' : ''}`;
  const target = atomic ? `${prefix}${temporary}` : path;
  const args = ['--config', '-', '--ssl-reqd', '--silent', '--show-error', '--connect-timeout', '15', '--max-time', '50',
    '--ftp-create-dirs', '--upload-file', `dist/${path}`];
  if (atomic) args.push('--quote', `-RNFR ${temporary}`, '--quote', `-RNTO ${file}`);
  args.push(`ftp://${host}/${target}`);
  const result = spawnSync(curl, args, { input: config, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Не удалось загрузить ${path} по FTPS (код ${result.status}).`);
  console.log(`Загружен ${path}`);
}

async function fetchCheck(path) {
  const url = new URL(path, origin);
  url.searchParams.set('_check', `${Date.now()}`);
  const response = await fetch(url, { signal: AbortSignal.timeout(8000), cache: 'no-store' });
  if (!response.ok) throw new Error(`${url.pathname} вернул ${response.status}`);
  return response;
}

for (const asset of await readdir('dist/assets')) {
  if (!/^[a-z\d_.-]+$/i.test(asset)) throw new Error(`Неожиданное имя ассета: ${asset}`);
  upload(`assets/${asset}`);
}
for (const path of ['api/schema.php', 'api/index.php', '.htaccess']) upload(path, true);
const health = await fetchCheck(apiPath('health'));
if (!(await health.json()).ready) throw new Error('Сервер не подтвердил готовность.');
for (const path of ['index.html', 'version.json']) upload(path, true);
const [site, version] = await Promise.all([fetchCheck('/'), fetchCheck('/version.json')]);
if (!(await site.text()).includes('Фокус — журнал учебных сессий') || (await version.json()).revision !== revision) {
  throw new Error('Публичная версия не совпадает с текущей сборкой.');
}
console.log(`Проверено по HTTPS: ${origin.href} (${revision})`);
if (summary) await appendFile(summary, `### Опубликовано и проверено\n\n[Открыть приложение](${origin.href})\n`);
