import { spawnSync } from 'node:child_process';

import { appServer } from '../../playwright.config';

// 探索を並行するときだけ、E2Eと同じエミュレータと本番ビルドを共有する。
const { command, env } = appServer('preview');
const server = spawnSync(command, { shell: true, env: { ...process.env, ...env }, stdio: 'inherit' });
if (server.error) throw server.error;
process.exitCode = server.status ?? 1;
