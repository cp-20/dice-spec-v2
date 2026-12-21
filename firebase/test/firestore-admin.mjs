import { createServer, request } from 'node:http';

// サービスアカウントで動くサーバーの REST SDK にのみ管理権限を付ける。
// レスポンス・永続化は本物の Emulator、ブラウザの通信には Security Rules が適用される。
export const createFirestoreAdminProxy = (firestore) => {
  if (firestore.host !== '127.0.0.1') throw new Error('Firestore Emulator はローカル専用です');
  return createServer((req, res) => {
    const upstream = request(
      {
        hostname: firestore.host,
        port: firestore.port,
        path: req.url,
        method: req.method,
        headers: { ...req.headers, host: `${firestore.host}:${firestore.port}`, authorization: 'Bearer owner' },
      },
      (response) => {
        res.writeHead(response.statusCode, response.headers);
        response.pipe(res);
      },
    );
    upstream.on('error', () => {
      res.writeHead(502);
      res.end();
    });
    req.pipe(upstream);
  });
};
