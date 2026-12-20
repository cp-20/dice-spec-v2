const standardTabs = new Map([
  ['main', 'メイン'],
  ['info', '情報'],
  ['other', '雑談'],
]);
const channelsByName = new Map([...standardTabs].map(([channel, name]) => [name, channel]));

export const canonicalLogTab = (tab: string) => {
  const name = tab.trim().replace(/^\[|\]$/g, '');
  const channel = channelsByName.get(name);
  return channel ? `[${channel}]` : tab.trim();
};

export const formatLogTabName = (tab: string) => {
  const bracketedTab = tab.match(/^\[(.+)\]$/);
  const tabName = bracketedTab?.[1] ?? tab;
  const formattedTabName = standardTabs.get(tabName) ?? tabName;
  return bracketedTab ? `[${formattedTabName}]` : formattedTabName;
};
