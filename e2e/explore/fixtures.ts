import type { FileChooser, Locator } from '@playwright/test';

import { expect, test as base } from '../fixtures/firebase';

declare global {
  interface Window {
    __unexpectedMotion?: Set<string>;
  }
}

function watchMotion() {
  const motion = (window.__unexpectedMotion = new Set<string>());
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const check = (event: Event) => {
    if (!reduced.matches || !(event.target instanceof Element)) return;
    const name = `${event.target.tagName}.${event.target.classList[0] ?? ''}`;
    // transition の transform はブラウザによっては行列に展開され、キーフレームから移動を判別できない。
    if (
      event instanceof TransitionEvent &&
      ['transform', 'translate', 'scale', 'rotate'].includes(event.propertyName)
    ) {
      motion.add(`${name}${event.pseudoElement} ${event.propertyName}`);
      return;
    }
    for (const animation of event.target.getAnimations()) {
      if (!(animation.effect instanceof KeyframeEffect)) continue;
      const frames = animation.effect.getKeyframes();
      if (
        animation.effect.getTiming().iterations === Infinity ||
        frames.some(
          ({ transform, translate, scale, rotate }) =>
            translate || scale || rotate || /translate|scale|rotate/.test(String(transform)),
        )
      ) {
        const property =
          animation instanceof CSSAnimation ? animation.animationName : (event as TransitionEvent).propertyName;
        motion.add(`${name} ${property}`);
      }
    }
  };
  document.addEventListener('animationstart', check, true);
  document.addEventListener('transitionrun', check, true);
}

type Exploration = {
  seed: number;
  activate: (control: Locator) => Promise<void>;
  chooseFiles: (control: Locator, files: Parameters<FileChooser['setFiles']>[0]) => Promise<void>;
  checkpoint: (label: string) => Promise<void>;
};

export const test = base.extend<Exploration>({
  seed: async ({ browserName }, use, info) => {
    const base = Number(info.config.metadata.seed ?? 1);
    const seed = ((base - 1 + info.repeatEachIndex) % (2 ** 31 - 1)) + 1;
    if (info.config.metadata.seed) {
      console.log(`EXPLORE_SEED=${seed} project=${info.project.name} browser=${browserName} ${info.title}`);
    }
    await use(seed);
  },
  activate: async ({ hasTouch }, use) => {
    await use((control) => (hasTouch ? control.tap() : control.click()));
  },
  chooseFiles: async ({ page, activate }, use) => {
    // Firefoxでは選択のたびに監視を解除すると、次のダイアログを取りこぼすことがある。
    let opened = 0;
    page.on('filechooser', () => opened++);
    await use(async (control, files) => {
      const before = opened;
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), activate(control)]);
      await chooser.setFiles(files);
      expect(opened).toBe(before + 1);
    });
  },
  checkpoint: async ({ page, seed }, use, info) => {
    const exceptions: string[] = [];
    let snapshot = 0;
    page.on('pageerror', (error) => exceptions.push(error.message));
    await page.addInitScript(watchMotion);
    await use((label) =>
      test.step(label, async () => {
        const issues = await page.evaluate(async () => {
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const found = Array.from(window.__unexpectedMotion ?? []);
          window.__unexpectedMotion?.clear();
          for (const heading of document.querySelectorAll('main :is(h1, h2, h3)')) {
            const { width, height } = heading.getBoundingClientRect();
            if (height && !width) found.push(`見出し「${heading.textContent}」の幅が0px`);
          }
          // アプリ内部の縦スクロール領域で発生する横溢れは、documentだけでは見つからない。
          if (document.querySelector('nav[aria-label="全機能"]')) {
            const { scrollHeight, clientHeight } = document.documentElement;
            if (scrollHeight > clientHeight + 1) {
              found.push(`本文の外側で${scrollHeight - clientHeight}pxスクロールできる`);
            }
          }
          const overlays = '[role="dialog"], [role="listbox"], [role="menu"]';
          const roots = new Set(document.querySelectorAll('html, body, header, nav, main, ' + overlays));
          for (const root of roots) {
            if (root.parentElement) roots.add(root.parentElement);
            if (root.matches(overlays) && root.clientWidth) {
              const { top, bottom, left, right } = root.getBoundingClientRect();
              const role = root.getAttribute('role');
              if (top < -1 || bottom > innerHeight + 1)
                found.push(`${role} の上下端が${Math.round(top)}〜${Math.round(bottom)}px (高さ${innerHeight}px)`);
              const width = document.documentElement.clientWidth;
              if (left < -1 || right > width + 1)
                found.push(`${role} の左右端が${Math.round(left)}〜${Math.round(right)}px (幅${width}px)`);
            }
            if (root.clientWidth && root.scrollWidth > root.clientWidth + 1) {
              found.push(`${root.tagName}.${root.classList[0] ?? ''} ${root.scrollWidth}px > ${root.clientWidth}px`);
            }
          }
          return found;
        });
        if (issues.length || process.env.EXPLORE_SHOTS === '1') {
          const path = info.outputPath(`checkpoint-${++snapshot}.png`);
          await page.screenshot({ path });
          await info.attach(label, { path, contentType: 'image/png' });
        }
        expect.soft(issues, `${label} ${page.url()} seed=${seed}`).toEqual([]);
      }),
    );
    expect(exceptions, '回遊中の未処理例外').toEqual([]);
  },
});

export { expect };
