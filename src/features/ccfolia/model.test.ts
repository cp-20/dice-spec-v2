import { Timestamp } from 'firebase/firestore';
import * as v from 'valibot';

import { parseCcfoliaCharacterDocument } from './firebase/schema';
import {
  ccfoliaEditorCharacterSchema,
  createDefaultCcfoliaEditorCharacter,
  CcfoliaCharacterTooLargeError,
  parseCcfoliaClipboardCharacter,
  stringifyCcfoliaClipboardCharacter,
  toCcfoliaCharacterData,
  toCcfoliaEditorCharacter,
} from './model';

describe('CCFOLIA character model', () => {
  const editor = {
    name: ' 探索者A ',
    memo: 'メモ',
    initiative: undefined,
    externalUrl: '',
    status: [{ key: 'status-1', label: 'HP', value: 10, max: undefined }],
    params: [{ key: 'param-1', label: 'STR', value: '50' }],
    color: '#123abc',
    commands: 'CC<=50 【目星】',
  };

  test('Firestore向けデータではUI用keyを除き、未入力値をnullへ正規化する', () => {
    expect(toCcfoliaCharacterData(editor)).toEqual({
      name: '探索者A',
      memo: 'メモ',
      initiative: null,
      externalUrl: '',
      status: [{ label: 'HP', value: 10, max: null }],
      params: [{ label: 'STR', value: '50' }],
      color: '#123abc',
      commands: 'CC<=50 【目星】',
    });
  });

  test('保存前のフォーム検証で空文字と空白だけの名前を拒否する', () => {
    const defaultEditor = createDefaultCcfoliaEditorCharacter();

    expect(v.safeParse(ccfoliaEditorCharacterSchema, defaultEditor).success).toBe(false);
    expect(v.safeParse(ccfoliaEditorCharacterSchema, { ...defaultEditor, name: '   ' }).success).toBe(false);
    expect(v.safeParse(ccfoliaEditorCharacterSchema, { ...defaultEditor, name: ' 探索者 ' }).success).toBe(true);
  });

  test('Firestoreデータを編集用に戻すとUI用keyが生成される', () => {
    const restored = toCcfoliaEditorCharacter(toCcfoliaCharacterData(editor));

    expect(restored.name).toBe('探索者A');
    expect(restored.initiative).toBeUndefined();
    expect(restored.status[0]?.key).toEqual(expect.any(String));
    expect(restored.status[0]?.max).toBeUndefined();
    expect(restored.params[0]?.key).toEqual(expect.any(String));
  });

  test('公式Clipboard API形式で出力し、UI用keyやundefinedを含めない', () => {
    const json = stringifyCcfoliaClipboardCharacter(editor);
    const clipboard = JSON.parse(json);

    expect(json).not.toContain('status-1');
    expect(json).not.toContain('param-1');
    expect(clipboard).toEqual({
      kind: 'character',
      data: {
        name: ' 探索者A ',
        memo: 'メモ',
        externalUrl: '',
        status: [{ label: 'HP', value: 10, max: 0 }],
        params: [{ label: 'STR', value: '50' }],
        color: '#123abc',
        commands: 'CC<=50 【目星】',
      },
    });

    const restored = parseCcfoliaClipboardCharacter(json);
    expect(restored.name).toBe(' 探索者A ');
    expect(restored.status[0]).toMatchObject({ label: 'HP', value: 10, max: 0 });
    expect(restored.params[0]).toMatchObject({ label: 'STR', value: '50' });
  });

  test('公式Clipboard APIのPartial Characterを読み込み、意味のある追加フィールドを保持する', () => {
    const extensions = {
      angle: 90,
      width: 2.5,
      height: 1,
      secret: true,
      invisible: true,
      hideStatus: false,
      owner: 'owner-1',
    };
    const restored = parseCcfoliaClipboardCharacter(
      JSON.stringify({
        kind: 'character',
        data: {
          name: 'Chicken',
          ...extensions,
          iconUrl: null,
          x: 10,
          active: true,
        },
      }),
    );

    expect(restored.name).toBe('Chicken');
    expect(restored.memo).toBe('');
    expect(restored.status).toHaveLength(3);
    expect(restored.color).toBe('#888888');
    expect(restored.clipboardExtensions).toEqual(extensions);
    const restoredFromAccount = toCcfoliaEditorCharacter(toCcfoliaCharacterData(restored));
    expect(JSON.parse(stringifyCcfoliaClipboardCharacter(restoredFromAccount)).data).toMatchObject(extensions);
  });

  test.each(['\n', '\r', '\r\n'])(
    '単一行欄の改行 %j を含むクリップボードの取り込みを拒否し、複数行欄は保持する',
    (newline) => {
      const text = '行' + newline + '末';
      const parse = (data: object) => parseCcfoliaClipboardCharacter(JSON.stringify({ kind: 'character', data }));
      for (const data of [
        { name: text },
        { externalUrl: text },
        { status: [{ label: text, value: 1, max: 2 }] },
        { params: [{ label: text, value: '値' }] },
        { params: [{ label: '項目', value: text }] },
      ])
        expect(() => parse(data)).toThrow(v.ValiError);
      expect(parse({ memo: text, commands: text })).toMatchObject({ memo: text, commands: text });
    },
  );

  test('保存済みの単一行欄に含まれていた改行は読み込みや再保存で取り除かない', () => {
    const existing = {
      ...toCcfoliaCharacterData(editor),
      name: '探索\n者',
      status: [{ label: 'H\rP', value: 1, max: 2 }],
      params: [{ label: 'S\nTR', value: 'x\r\ny' }],
    };
    const restored = toCcfoliaEditorCharacter(existing);
    expect(toCcfoliaCharacterData(restored)).toEqual(existing);
    expect(JSON.parse(stringifyCcfoliaClipboardCharacter(restored)).data).toMatchObject({
      name: existing.name,
      status: existing.status,
      params: existing.params,
    });
  });

  test('名前やURLが省略されたデータは空欄から編集でき、名前を補うと保存できる', () => {
    const draft = parseCcfoliaClipboardCharacter('{"kind":"character","data":{"owner":null}}');
    expect(draft).toMatchObject({ name: '', externalUrl: '', clipboardExtensions: { owner: null } });
    expect(() => toCcfoliaCharacterData(draft)).toThrow(v.ValiError);
    const completed = { ...draft, name: '探索者', externalUrl: undefined };
    expect(toCcfoliaCharacterData(completed)).toMatchObject({
      name: '探索者',
      externalUrl: '',
      clipboardExtensions: { owner: null },
    });
    expect(JSON.parse(stringifyCcfoliaClipboardCharacter(completed)).data).toMatchObject({
      name: '探索者',
      externalUrl: '',
      owner: null,
    });
  });

  test('保存データ全体のUTF-8表現は800,000バイトまで許可し、1バイトでも超えたら拒否する', () => {
    const params = Array.from({ length: 26 }, (_, index) => ({
      key: String(index),
      label: '値',
      value: 'あ'.repeat(10_000),
    }));
    const draft = { ...editor, params, memo: '' };
    const size = new TextEncoder().encode(JSON.stringify(toCcfoliaCharacterData(draft))).length;
    const memo = 'a'.repeat(800_000 - size);
    expect(toCcfoliaCharacterData({ ...draft, memo }).memo).toBe(memo);
    expect(() => toCcfoliaCharacterData({ ...draft, memo: memo + 'a' })).toThrow(CcfoliaCharacterTooLargeError);
  });

  test('revisionがない保存データは読み込まない', () => {
    const data = toCcfoliaCharacterData(editor);
    const timestamp = Timestamp.fromDate(new Date('2026-08-28T00:00:00.000Z'));

    expect(() =>
      parseCcfoliaCharacterDocument(
        {
          ...data,
          id: 'character-1',
          schemaVersion: 1,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
        'character-1',
      ),
    ).toThrow(v.ValiError);
  });
});
