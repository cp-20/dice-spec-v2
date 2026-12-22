import { logTab, type StructuredLog } from './structuredLog';
import { canonicalLogTab } from './tabName';

export const parseHtmlLog = (html: string): StructuredLog[] => {
  const parser = new DOMParser();

  const doc = parser.parseFromString(html, 'text/html');
  if (doc.querySelector('main.message-list')) {
    return parseModernHtml(doc);
  }
  const logElements = Array.from(doc.querySelectorAll<HTMLElement>('body > p'));

  if (logElements.length === 0) throw new Error('Invalid log format');

  for (const br of doc.querySelectorAll('br')) br.replaceWith('\n');

  const logs = logElements.map((el) => {
    const [tab, character, ...rest] = Array.from(el.querySelectorAll(':scope > span'), (span) => span.textContent);
    // 秘匿ログには宛先のspanが挟まるため、本文は最後のspanから読む。
    const message = rest.at(-1);
    if (tab === undefined || character === undefined || message === undefined) throw new Error('Invalid log format');
    const color = el.style.color || null;

    return { color, tab: canonicalLogTab(tab), character, message: message.trim() };
  });

  return logs;
};

const parseModernHtml = (doc: Document): StructuredLog[] => {
  const titleTab = doc.querySelector('.log-title')?.textContent?.match(/\[([^\]]*)\]$/)?.[1] ?? '';
  return Array.from(doc.querySelectorAll('main.message-list > article.message')).map((el) => {
    const channel = el.getAttribute('data-channel');
    const text = el.querySelector('.message-text');
    const speaker = el.querySelector<HTMLElement>('.speaker');
    const system = el.classList.contains('system');
    if (!channel || !text || (!system && !speaker)) throw new Error('Invalid log format');
    const name =
      el
        .querySelector('.channel-name')
        ?.textContent?.trim()
        .replace(/^\[|\]$/g, '') ?? titleTab;
    const timestamp = el.querySelector('time')?.getAttribute('datetime');
    const createdAt = timestamp ? Date.parse(timestamp) : undefined;
    if (createdAt !== undefined && !Number.isFinite(createdAt)) throw new Error('Invalid log format');
    return {
      channel,
      ...(createdAt === undefined ? {} : { createdAt }),
      tab: logTab(channel, name),
      character: speaker?.textContent ?? 'system',
      color: speaker?.style.getPropertyValue('--speaker-color') || null,
      message: [text.textContent, el.querySelector('.roll-result')?.textContent].filter(Boolean).join(' ').trim(),
    };
  });
};
