export const notFoundTitle = '404 | DiceSpec';

export function NotFoundContent() {
  return (
    <div className="w-full max-w-xl space-y-6 text-center">
      <p className="text-sm text-muted-foreground">404</p>
      <h1 className="text-2xl font-bold">ページが見つかりません</h1>
      <div className="space-y-2">
        <p>指定されたページは存在しないか、移動または削除された可能性があります。</p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        {/* oxlint-disable-next-line nextjs/no-html-link-for-pages -- 復帰画面ではクライアントルーターに依存しない。 */}
        <a className="inline-flex min-h-11 items-center rounded-md border px-4 py-2 hover:bg-accent" href="/">
          トップへ
        </a>
      </div>
    </div>
  );
}

export default function NotFound() {
  return (
    <div className="mx-auto flex justify-center px-6 py-24">
      <title>{notFoundTitle}</title>
      <NotFoundContent />
    </div>
  );
}
