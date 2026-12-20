import type { ComponentProps, FC, ReactNode } from 'react';

import { Text } from '@/shared/components/Typography/Text';

export const RichText: FC<ComponentProps<'p'> & { text: string }> = ({ text, ...props }) => {
  const children: ReactNode[] = [];
  let offset = 0;
  // 同じURLが複数回現れても、原文の位置で区別する。
  for (const match of text.matchAll(/\r\n?|\n|https?:\/\/[\w!?/+\-~;.,*&@#$%()'[\]:=]+/g)) {
    const token = match[0];
    children.push(text.slice(offset, match.index));
    children.push(
      token.startsWith('http') ? (
        <a
          key={match.index}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-slate-500"
        >
          {token}
        </a>
      ) : (
        <br key={match.index} />
      ),
    );
    offset = match.index + token.length;
  }
  return (
    <Text {...props}>
      {children}
      {text.slice(offset)}
    </Text>
  );
};
