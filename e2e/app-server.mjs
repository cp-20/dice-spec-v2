export const appUrl = new URL('http://127.0.0.1:3100');
export const serverArgs = `--host ${appUrl.hostname} --port ${appUrl.port} --strictPort`;
