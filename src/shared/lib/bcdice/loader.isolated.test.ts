import { createGameSystemCatalog, gameSystems, gameSystemsById, loadGameSystem } from './loader';

const examples = [
  ['DiceBot', '1D6'],
  ['Cthulhu7th', 'CC<=100'],
  ['SwordWorld2.5', 'K20+5'],
] as const;

describe('BCDice の読み込みと評価', () => {
  test('同じ読みの異なる版を収録順に並べ、どちらもIDで選択できる', () => {
    const sixth = gameSystemsById.get('Cthulhu')!;
    const seventh = { ...gameSystemsById.get('Cthulhu7th')!, sortKey: sixth.sortKey };
    const swordWorld = gameSystemsById.get('SwordWorld2.5')!;
    const catalog = createGameSystemCatalog([swordWorld, seventh, sixth]);
    expect(catalog.gameSystems.map((system) => system.id)).toEqual(['Cthulhu7th', 'Cthulhu', 'SwordWorld2.5']);
    expect(catalog.gameSystemsById.get('Cthulhu')).toBe(sixth);
    expect(catalog.gameSystemsById.get('Cthulhu7th')).toBe(seventh);
  });

  test('一覧の各システムはIDと名前が一致し、ヘルプを表示して共通のダイスを振れる', async () => {
    expect(gameSystems).toHaveLength(336);
    expect(gameSystemsById.size).toBe(gameSystems.length);
    const ids = import.meta.env.MODE === 'stress' ? gameSystemsById.keys() : examples.map(([id]) => id);
    for (const id of ids) {
      const engine = await loadGameSystem(id);
      expect(engine.ID, id).toBe(id);
      expect(engine.NAME, id).toBe(gameSystemsById.get(id)?.name);
      expect(engine.HELP_MESSAGE.trim().length, id).toBeGreaterThan(0);
      expect(engine.COMMAND_PATTERN.test('1d6'), id).toBe(true);
      expect(engine.eval('1D1')?.rands, id).toEqual([[1, 1]]);
    }
  });

  test.each(examples)('%sに対応する%sを入力すると判定の本文を返す', async (id, command) => {
    const engine = await loadGameSystem(id);
    expect(engine.COMMAND_PATTERN.test(command)).toBe(true);
    expect(engine.eval(command)?.text.length).toBeGreaterThan(0);
  });

  test('無効コマンド・秘匿・成功・失敗を同期的に評価する', async () => {
    const engine = await loadGameSystem('DiceBot');
    expect(engine.eval('invalid')).toBeNull();
    expect(engine.eval('S1D6')).toMatchObject({ secret: true });
    expect(engine.eval('1D6>=1')).toMatchObject({ success: true });
    expect(engine.eval('1D6>=7')).toMatchObject({ failure: true });
  });

  test('同時読み込みと読込済みエンジンを共有し、失敗はキャッシュに残さない', async () => {
    const first = loadGameSystem('Cthulhu7th');
    expect(loadGameSystem('Cthulhu7th')).toBe(first);
    expect(await loadGameSystem('Cthulhu7th')).toBe(await first);

    const failed = loadGameSystem('MissingSystem');
    await expect(failed).rejects.toThrow('GameSystem is not found');
    const retry = loadGameSystem('MissingSystem');
    expect(retry).not.toBe(failed);
    await expect(retry).rejects.toThrow('GameSystem is not found');
  });
});
