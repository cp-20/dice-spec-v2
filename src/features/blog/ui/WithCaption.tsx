import type { FC, ReactNode } from 'react';

type WithCaptionProps = {
  children: ReactNode;
  caption?: string;
};

export const WithCaption: FC<WithCaptionProps> = ({ children, caption }) => {
  return (
    <figure className="my-6">
      {children}
      {caption && (
        <figcaption className="text-sm text-slate-500 font-semibold my-6 italic mt-2 text-center">{caption}</figcaption>
      )}
    </figure>
  );
};
