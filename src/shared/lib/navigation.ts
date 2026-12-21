import { IconDice5, IconFileExport, IconList, IconSearch, IconSparkles, IconTimeline } from '@tabler/icons-react';

export const navLinks = [
  { label: ['ダイス', '予測'], href: '/expect', icon: IconSearch, sideNavOnly: false },
  { label: ['ダイス', 'ロール'], href: '/dice', icon: IconDice5, sideNavOnly: false },
  { label: ['ログ', '解析'], href: '/analyze-logs', icon: IconTimeline, sideNavOnly: false },
  { label: ['解析', '一覧'], href: '/analyze-logs/list', icon: IconList, sideNavOnly: true },
  { label: ['ココフォリア', '出力'], href: '/ccfolia', icon: IconFileExport, sideNavOnly: false },
  { label: ['PRO', 'プラン'], href: '/pricing', icon: IconSparkles, sideNavOnly: true },
] as const;

export const normalizePathname = (pathname: string): string => {
  return pathname.replace(/\/$/, '');
};

export type NavPaths = (typeof navLinks)[number]['href'];

const navLinksRegex = new RegExp(`^(${navLinks.map((link) => link.href).join('|')})$`);

export const isNavPath = (path: string): path is NavPaths => navLinksRegex.test(path);

const specialPageLinks = ['/profile', '/analyze-logs/[a-zA-Z0-9]+'] as const;

const specialPageLinksRegex = new RegExp(`^(${specialPageLinks.join('|')})$`);

export const isSpecialPagePath = (path: string) => specialPageLinksRegex.test(path);

// 進捗の表示と編集中の離脱確認で、ページを切り替える操作の判定を共有する。
export const isInternalPageClick = (event: MouseEvent, link: HTMLAnchorElement) => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return false;
  if (link.hasAttribute('download') || (link.target && link.target !== '_self')) return false;
  return link.origin === location.origin && (link.pathname !== location.pathname || link.search !== location.search);
};
