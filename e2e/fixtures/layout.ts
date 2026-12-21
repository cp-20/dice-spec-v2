import type { Locator } from '@playwright/test';

// innerTextには幅による折り返しが入らない。短い見出しやラベルを実際に表示された行ごとに読む。
export const renderedLines = (label: Locator) =>
  label.evaluate((element) => {
    const nodes = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const lines = new Map<number, string>();
    while (nodes.nextNode()) {
      const node = nodes.currentNode as Text;
      for (let i = 0; i < node.length; i++) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const y = Math.round(range.getBoundingClientRect().top);
        lines.set(y, (lines.get(y) ?? '') + node.data[i]);
      }
    }
    return Array.from(lines.values());
  });
