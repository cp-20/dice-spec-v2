const assign = (name: string, value: string | undefined) => {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
};

export const setEnv = (settings: Record<string, string | undefined>) => {
  const previous = Object.keys(settings).map((name) => [name, process.env[name]] as const);
  onTestFinished(() => {
    for (const [name, value] of previous) assign(name, value);
  });
  for (const [name, value] of Object.entries(settings)) assign(name, value);
};
