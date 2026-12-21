// 同じURLでもリンクで開き直した履歴には、直前に読んでいた位置を引き継がない。
export const createScrollRestoration = () => {
  const positions = new Map<string, number>();
  let initial = true;

  return (pathname: string) => {
    const panel = document.querySelector<HTMLElement>('[data-page-scroll]');
    const scroller = panel ?? document.documentElement;
    const entry = () => window.navigation?.currentEntry?.key;
    let key = entry();
    const restore = () => {
      scroller.scrollTop = positions.get(pathname + key) ?? 0;
    };
    if (!initial && !location.hash) restore();
    initial = false;
    if (!key) return;

    const target = panel ?? document;
    const save = () => positions.set(pathname + key, scroller.scrollTop);
    // 同じパスの別の履歴へ一度に戻ると、ルーターのpathnameは変化しない。
    const restoreSamePath = () => {
      if (location.pathname !== pathname || location.hash) return;
      key = entry();
      restore();
    };
    target.addEventListener('scroll', save);
    window.addEventListener('popstate', restoreSamePath);
    return () => {
      target.removeEventListener('scroll', save);
      window.removeEventListener('popstate', restoreSamePath);
    };
  };
};
