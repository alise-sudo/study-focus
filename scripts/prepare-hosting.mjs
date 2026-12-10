import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const git = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const revision = process.env.GITHUB_SHA || git.stdout?.trim() || 'local';
const schema = await readFile('migrations/0001_initial.sql', 'utf8');
await mkdir('dist/api', { recursive: true });
await Promise.all([
  copyFile('hosting/api/index.php', 'dist/api/index.php'),
  copyFile('hosting/.htaccess', 'dist/.htaccess'),
  writeFile('dist/api/schema.php', `<?php\nreturn <<<'FOCUS_SQL'\n${schema.trimEnd()}\nFOCUS_SQL;\n`),
  writeFile('dist/version.json', JSON.stringify({ revision }) + '\n'),
]);
