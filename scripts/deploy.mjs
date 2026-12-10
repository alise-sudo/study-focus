import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const packageFile = require.resolve('wrangler/package.json');
const wrangler = join(dirname(packageFile), JSON.parse(readFileSync(packageFile, 'utf8')).bin.wrangler);
const blankId = '00000000-0000-4000-8000-000000000001';
const { D1_DATABASE_ID: id, WORKER_NAME: name, GITHUB_STEP_SUMMARY: summary } = process.env;
if (!id || id === blankId || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) {
  throw new Error('D1_DATABASE_ID должен быть ID рабочей базы D1.');
}
if (!name || !/^[a-z][a-z0-9-]{0,62}$/.test(name)) throw new Error('Укажите WORKER_NAME.');

const config = JSON.parse(readFileSync('wrangler.json', 'utf8'));
config.name = name;
config.d1_databases[0].database_id = id;
const configFile = 'wrangler.production.json';
writeFileSync(configFile, JSON.stringify(config, null, 2), { flag: 'wx' });

function run(args) {
  const result = spawnSync(process.execPath, [wrangler, ...args, '--config', configFile], {
    encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'],
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Wrangler завершился с кодом ${result.status}.`);
  return result.stdout;
}

async function checkPublished(url) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const [health, page] = await Promise.all([
      fetch(new URL('/api/health', url), { signal: AbortSignal.timeout(8000) }),
      fetch(url, { signal: AbortSignal.timeout(8000) }),
    ]).catch(() => []);
    if (health?.ok && page?.ok && (await health.json().catch(() => ({}))).ready
        && (await page.text()).includes('Фокус — журнал учебных сессий')) return;
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  throw new Error(`Опубликованный сайт не прошёл дымовую проверку: ${url}`);
}

try {
  run(['d1', 'migrations', 'apply', 'DB', '--remote']);
  const deploy = run(['deploy']);
  const url = deploy.match(/https:\/\/[a-z\d][a-z\d.-]+\.workers\.dev\b/g)
    ?.find(candidate => new URL(candidate).hostname.startsWith(`${name}.`));
  if (!url) throw new Error('Wrangler не вернул публичный URL. Активируйте workers.dev в аккаунте Cloudflare.');
  await checkPublished(url);
  console.log(`Проверено по HTTPS: ${url}`);
  if (summary) appendFileSync(summary, `### Опубликовано и проверено\n\n[Открыть приложение](${url})\n`);
} finally {
  unlinkSync(configFile);
}
