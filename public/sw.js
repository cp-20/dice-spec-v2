const CACHE_NAME = 'dice-spec-v3';
const PRECACHE_URLS = ['/', '/manifest.webmanifest', '/favicon.ico', '/icon-192.png', '/icon-512.png', '/dice.wav'];
const PUBLIC_PAGE_PATTERN =
  /^\/(?:$|dice\/?$|expect\/?$|ccfolia\/?$|analyze-logs\/?$|blogs(?:\/|$)|terms\/?$|privacy-policy\/?$|specified-commercial-transactions\/?$)/;
const ASSET_TYPES = new Set(['script', 'style', 'font', 'image', 'audio']);

// ページが手元になくても、他のアセットに依存せず元のURLで再試行できるようにする。
const offlinePage = () =>
  new Response(
    `<!doctype html>
<html lang="ja">
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>オフライン | ダイススペック</title>
  <style>
    body { margin:0; color:#334155; font:1rem/1.7 system-ui,sans-serif }
    main { max-width:28rem; margin:12vh auto 0; padding:1.5rem }
    h1 { font-size:1.5rem; line-height:1.4 }
    div { display:flex; flex-wrap:wrap; gap:.75rem }
    button { cursor:pointer; font:inherit; border:1px solid #cbd5e1; border-radius:.375rem; padding:.5rem 1rem; background:white; color:inherit }
    button:first-child { background:#334155; border-color:#334155; color:white }
  </style>
  <main>
    <h1>オフラインのため、このページを開けません</h1>
    <p>インターネットに接続してから、もう一度お試しください。</p>
    <div>
      <button onclick="location.reload()">再読み込み</button>
      <button onclick="history.back()">戻る</button>
    </div>
  </main>
  <script>
    // アプリ内移動の履歴では、案内の文書を残したままURLだけが変わる。
    const shownUrl = location.href;
    addEventListener('popstate', () => {
      if (location.href !== shownUrl) location.reload();
    });
  </script>
</html>`,
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => /^dice-spec-v\d+$/.test(name) && name !== CACHE_NAME)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// 応答をブラウザに返す前に分岐させる。保存完了はページの描画を待たせず、Workerの終了だけを待たせる。
const fetchAndCache = async (event, cache) => {
  const { request } = event;
  const response = await fetch(request);
  if (
    response.ok &&
    !response.redirected &&
    !/\b(?:private|no-store)\b/i.test(response.headers.get('cache-control') ?? '')
  ) {
    const copy = response.clone();
    event.waitUntil(
      cache
        .then((store) => store.put(request, copy))
        .catch((error) => console.warn('キャッシュに保存できませんでした', error)),
    );
  } else if (response.status === 404 || response.status === 410) {
    event.waitUntil(cache.then((store) => store.delete(request)));
  }
  return response;
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('range')) return;

  if (request.mode === 'navigate') {
    // 決済の戻り先や個別の解析URL、共有画像を指定したクエリを端末に保存しない。
    const cacheable = !url.search && PUBLIC_PAGE_PATTERN.test(url.pathname);
    const cache = caches.open(CACHE_NAME);
    const response = cacheable ? fetchAndCache(event, cache) : fetch(request);
    event.respondWith(
      response.catch(async () => {
        const cached = cacheable && (await cache.then((store) => store.match(request)).catch(() => undefined));
        return cached || offlinePage();
      }),
    );
    return;
  }

  if (ASSET_TYPES.has(request.destination)) {
    const cache = caches.open(CACHE_NAME);
    event.respondWith(
      cache
        .then((store) => store.match(request))
        .catch(() => undefined)
        .then((cached) => cached ?? fetchAndCache(event, cache)),
    );
  }
});
