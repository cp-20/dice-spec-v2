// バンドラーのチャンク分割に必要な import() を patches/bcdice@4.10.0.patch で維持する。
// CommonJS の default export は Vite で module.exports として解決されるため、名前付き export を使う。
import { DynamicLoader } from 'bcdice';
import * as v from 'valibot';

export type { default as DiceResult } from 'bcdice/lib/result';

const loader = new DynamicLoader();

// bcdice の型定義では一覧の要素が any になる。
const gameSystemSchema = v.object({ id: v.string(), name: v.string(), sortKey: v.string() });

export const createGameSystemCatalog = (systems: v.InferOutput<typeof gameSystemSchema>[]) => {
  const gameSystems = systems.slice().sort((a, b) => (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0));
  return { gameSystems, gameSystemsById: new Map(gameSystems.map((system) => [system.id, system])) };
};

export const { gameSystems, gameSystemsById } = createGameSystemCatalog(
  v.parse(v.array(gameSystemSchema), loader.listAvailableGameSystems()),
);

const systems = new Map<string, ReturnType<typeof loader.dynamicLoad>>();
export const loadGameSystem = (id: string) => {
  let system = systems.get(id);
  if (!system) {
    system = loader.dynamicLoad(id).catch((error: unknown) => {
      systems.delete(id);
      throw error;
    });
    systems.set(id, system);
  }
  return system;
};
