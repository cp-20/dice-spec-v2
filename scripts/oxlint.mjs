import path from 'node:path';

const callOf = (module, names, check) => ({
  create(context) {
    const imports = new Set();
    const namespaces = new Set();
    return {
      ImportDeclaration({ source, specifiers }) {
        if (source.value !== module) return;
        for (const specifier of specifiers) {
          if (specifier.type !== 'ImportSpecifier') namespaces.add(specifier.local.name);
          else if (names.includes(specifier.imported.name)) imports.add(specifier.local.name);
        }
      },
      CallExpression(node) {
        const { callee } = node;
        if (callee.type === 'Identifier' && imports.has(callee.name)) check(context, node);
        if (
          callee.type === 'MemberExpression' &&
          namespaces.has(callee.object.name) &&
          names.includes(callee.computed ? callee.property.value : callee.property.name)
        )
          check(context, node);
      },
    };
  },
});

const noEffect = callOf('react', ['useEffect', 'useLayoutEffect', 'useInsertionEffect'], (context, node) => {
  context.report({
    node,
    message:
      '計算は描画時、操作はイベントやActionで行い、atomが持つ購読はonMountやwithAtomEffectに置いてください。ブラウザや外部ライブラリとの同期だけは、対象と理由を書いて例外にし、破棄時に解除してください。',
  });
});

const noStateCopy = callOf('react', ['useState'], (context, node) => {
  const [initial] = node.arguments;
  if (!initial) return;
  const inside = ({ identifier }) => identifier.range[0] >= initial.range[0] && identifier.range[1] <= initial.range[1];
  for (
    let scope = context.sourceCode.getScope(node);
    scope.type !== 'module' && scope.type !== 'global';
    scope = scope.upper
  ) {
    if (scope.variables.some(({ references }) => references.some(inside))) {
      context.report({ node: initial, message: 'propsや他の状態を初期値にコピーせず、正本から計算してください。' });
      return;
    }
  }
});

const readSaved = callOf(
  'firebase/firestore',
  ['getDoc', 'getDocFromServer', 'getDocs', 'getDocsFromServer'],
  (context, node) => {
    context.report({
      node,
      message:
        '同じ文書を購読している間は、getDocFromServerでも通信せずに購読側の古い内容を返します。最新の内容による判断はrunTransactionで、テストの確認はfirebase.read()で読んでください。',
    });
  },
);

const explicitTransition = {
  create(context) {
    const check = (node, value) => {
      if (typeof value !== 'string' || !value.includes('transition-')) return;
      const classes = value.split(/\s+/);
      for (const name of classes) {
        if (/(?:^|:)transition-all$/.test(name)) {
          context.report({ node, message: '色や透明度など変化させるプロパティだけを指定してください。' });
          return;
        }
        // durationだけが残ると、transition-propertyの初期値allで動いてしまう。
        if (!name.includes('motion-safe:') || !name.includes('transition-')) continue;
        const prefix = name.replace('motion-safe:', '').split('transition-')[0] + 'duration-';
        if (classes.some((item) => item.startsWith(prefix) && item !== prefix + '0')) {
          context.report({
            node,
            message: '端末の設定で動きを減らせるよう、durationにもmotion-safe:を付けてください。',
          });
          return;
        }
      }
    };
    return {
      Literal: (node) => check(node, node.value),
      TemplateElement: (node) => check(node, node.value.raw),
    };
  },
};

const appRouter = {
  create(context) {
    return {
      Program({ body }) {
        const client = body.find((item) => item.directive === 'use client');
        if (client && /[\\/]app[\\/](?:.*[\\/])?(?:page|layout|template|loading)\.tsx$/.test(context.filename)) {
          context.report({
            node: client,
            message: 'ルートはServer Componentに保ち、操作やブラウザAPIが必要な部分に use client を置いてください。',
          });
        }
        for (const node of body) {
          if (node.type !== 'ImportDeclaration' || node.importKind === 'type') continue;
          const id = node.source.value;
          if (/^next\/(?:router|head|document|app)$/.test(id)) {
            context.report({ node, message: 'App Routerのナビゲーション、メタデータ、レイアウトを使ってください。' });
          }
          if (client && id === 'next/headers') {
            context.report({ node, message: 'サーバー用の処理はクライアント境界の外側で実行してください。' });
          }
        }
      },
    };
  },
};

const features = ['account', 'dice-expectation', 'dice', 'log-analysis', 'ccfolia', 'stripe', 'profile', 'blog'];
const layers = ['shared', 'features', 'app'];
const sdks = [
  [/^@?firebase\//, /^src\/(?:shared\/lib|features\/[^/]+)\/firebase\//, 'firebase/ の中'],
  [/^(?:stripe|firebase-rest-firestore)(?:\/|$)/, /^src\/features\/stripe\/server[/.]/, 'features/stripe/server'],
  [/^bcdice(?:\/|$)/, /^src\/shared\/lib\/bcdice\//, 'shared/lib/bcdice'],
  [
    /^@sentry\//,
    /^src\/shared\/lib\/(?:sentryClient|server\/sentry)\.ts$/,
    'shared/lib/sentryClient.ts と shared/lib/server/sentry.ts',
  ],
];
const routeFile =
  /\/(?:page|layout|template|loading|error|default|not-found|forbidden|unauthorized|route|global-(?:error|not-found)|sitemap|robots|manifest|(?:apple-)?icon|(?:opengraph|twitter)-image)\.tsx?$/;

const locate = (file) => {
  const [, layer = 'app', name, rest = ''] = /^src\/(shared|features|app)\/([^/]+)(?:\/(.+))?$/.exec(file) ?? [];
  return {
    layer: layers.indexOf(layer),
    feature: layer === 'features' ? name : undefined,
    internal: rest.includes('/'),
    server: /\/server(?:[/.]|$)/.test(file),
  };
};

const boundaryError = (file, id, client, typeOnly) => {
  const sdk = sdks.find(([name]) => name.test(id));
  if (sdk && !sdk[1].test(file)) return `${id} は ${sdk[2]} だけで使えます。必要な操作か型をそこから公開してください。`;
  if (!id.startsWith('@/') && !id.startsWith('.')) return;
  const target = path.posix.join(...(id.startsWith('@/') ? ['src', id.slice(2)] : [path.posix.dirname(file), id]));
  if (!target.startsWith('src/')) return;
  const from = locate(file);
  const to = locate(target);
  if (to.layer > from.layer) return `依存できる向きは app → features → shared だけです: ${target}`;
  if (to.server && !from.server && !typeOnly && (from.layer < layers.indexOf('app') || client)) {
    return `サーバー専用のコードを使えるのは、サーバーのコードと 'use client' のないルートだけです: ${target}`;
  }
  if (!to.feature || to.feature === from.feature) return;
  if (from.feature && features.indexOf(to.feature) >= features.indexOf(from.feature)) {
    return `${from.feature} から ${to.feature} は使えません。使えるのは scripts/oxlint.mjs の features で前にある機能だけです。`;
  }
  if (to.internal) return `ほかの機能から使えるのは features/${to.feature}/ の直下のファイルだけです: ${target}`;
};

const moduleBoundary = {
  create(context) {
    const file = path.relative(context.cwd, context.filename).replaceAll('\\', '/');
    let client = file === 'src/instrumentation-client.ts';
    const check = (node) => {
      if (typeof node.source?.value !== 'string') return;
      const typeOnly = node.type === 'TSImportType' || node.importKind === 'type' || node.exportKind === 'type';
      const message = boundaryError(file, node.source.value, client, typeOnly);
      if (message) context.report({ node, message });
    };
    return {
      Program(node) {
        client ||= node.body.some(({ directive }) => directive === 'use client');
        const { feature } = locate(file);
        if (feature && !features.includes(feature)) {
          context.report({
            node,
            message: `${feature} を scripts/oxlint.mjs の features に加え、依存の順序を決めてください。`,
          });
        }
        if (file.startsWith('src/app/') && !routeFile.test(file)) {
          context.report({
            node,
            message:
              'src/app に置けるのはルートのファイルだけです。部品、状態、通信は src/features/<機能>/ に置いてください。',
          });
        }
      },
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
      TSImportType: check,
    };
  },
};

const guardSignOut = {
  create(context) {
    return {
      ImportDeclaration(node) {
        if (node.source.value === 'firebase/auth' && node.specifiers.some((s) => s.imported?.name === 'signOut')) {
          context.report({ node, message: '未保存の入力を保護するためsignOutWithGuardを使ってください。' });
        }
      },
    };
  },
};

const explainIgnore = {
  create(context) {
    return {
      Program() {
        for (const { loc, value } of context.sourceCode.getAllComments()) {
          const text = value.trim();
          if (
            /^(?:istanbul|[cv]8|node:coverage)\s+ignore\b/.test(text) &&
            !/^v8 ignore (?:if|else|next) -- @preserve \S.+$/.test(text)
          ) {
            context.report({
              loc,
              message:
                '計測から除外するのは再現困難な箇所だけです。v8 ignore if・else・next の直後に -- @preserve と具体的な理由が必要です。',
            });
          }
          if (/^(?:oxlint|eslint)-disable\b/.test(text) && !/^oxlint-disable-next-line [^\s,]+ -- \S.+$/.test(text)) {
            context.report({
              loc,
              message: 'Lintの例外は oxlint-disable-next-line にルールを1つ指定し、-- の後ろに理由を書いてください。',
            });
          }
        }
      },
    };
  },
};

export default {
  meta: { name: 'dice' },
  rules: {
    'no-effect': noEffect,
    'no-state-copy': noStateCopy,
    'read-saved': readSaved,
    'explicit-transition': explicitTransition,
    'app-router': appRouter,
    'module-boundary': moduleBoundary,
    'guard-sign-out': guardSignOut,
    'explain-ignore': explainIgnore,
  },
};
