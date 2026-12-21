export const InlineCommand = ({ children }: { children: string }) => (
  <code className="mx-1 inline-block rounded bg-slate-100 px-1.5 font-mono text-sm font-semibold whitespace-nowrap">
    {children}
  </code>
);
