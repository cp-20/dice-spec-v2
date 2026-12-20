import { viteDynamicImportVarsPlugin, viteImportGlobPlugin } from 'rolldown/experimental';

// 依存の事前バンドルでも、BCDice の相対 import() を移動前のディレクトリで展開する。
export const bcdicePlugins = () => [
  viteDynamicImportVarsPlugin({ include: /\/bcdice\/lib\/loader\/dynamic_loader\.js$/ }),
  viteImportGlobPlugin(),
];
