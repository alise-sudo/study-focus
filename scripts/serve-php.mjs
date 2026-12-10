import { spawn, execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const port = process.argv[2] || '8787';
if (!/^\d{4,5}$/.test(port)) throw new Error('Invalid local port');
const extensions = execFileSync('php', ['-m'], { encoding: 'utf8' }).trim().split(/\s+/);
const sqlite = extensions.includes('pdo_sqlite') ? [] : ['-d', 'extension=pdo_sqlite'];
const server = spawn('php', [...sqlite, '-d', 'display_errors=0', '-S', `127.0.0.1:${port}`, '-t', 'dist'], {
  stdio: 'inherit',
  env: { ...process.env, FOCUS_DATA_DIR: resolve(port === '8788' ? '.test-state/php' : '.local-state/php') },
});
server.on('error', error => { throw error; });
server.on('exit', code => { process.exitCode = code ?? 1; });
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => server.kill(signal));
