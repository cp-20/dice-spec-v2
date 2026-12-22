import { FirebaseUserError, getBearerToken, getBillingIdentity, readFirebaseUser } from './auth';

test.each(['Bearer', 'bearer', 'BEARER'])('%s に続くトークンを取り出す', (scheme) => {
  expect(getBearerToken(scheme + ' token')).toBe('token');
});

test.each([
  undefined,
  '',
  'Basic token',
  'Bearer',
  'Bearer  token',
  'Bearer token extra',
  'Bearer token  extra',
  'Bearer t\token',
])('不正な認証ヘッダー %s を拒否する', (value) => {
  expect(getBearerToken(value)).toBeNull();
});

test('ユーザーが返らない場合と、名前やアドレスがなくてもIDがある場合を区別する', async () => {
  expect(await readFirebaseUser(Response.json({ users: [] }))).toBeNull();
  expect(await readFirebaseUser(Response.json({}))).toBeNull();
  expect(await readFirebaseUser(Response.json({ users: [{ localId: 'one' }, { localId: 'two' }] }))).toEqual({
    localId: 'one',
  });
});

test('認証照会が成功しても、IDのないユーザーや空のリストから顧客を作成できない', async () => {
  for (const users of [[], [{ email: 'one@dicespec.test' }], [{ localId: '' }]]) {
    const user = await readFirebaseUser(Response.json({ users }));
    expect(() => getBillingIdentity(user)).toThrow(FirebaseUserError);
  }
});

test.each(['INVALID_ID_TOKEN', 'USER_NOT_FOUND'])('%s は利用者に起因する認証失敗として扱う', async (message) => {
  await expect(readFirebaseUser(Response.json({ error: { message } }, { status: 400 }))).rejects.toBeInstanceOf(
    FirebaseUserError,
  );
});

test.each([
  'API key not valid. Please pass a valid API key.',
  'Requests from referer <empty> are blocked.',
  'SERVICE_UNAVAILABLE',
])('%s はサービス障害として扱う', async (message) => {
  const result = readFirebaseUser(Response.json({ error: { message } }, { status: 403 }));
  await expect(result).rejects.toThrow('status 403');
  await expect(result).rejects.not.toBeInstanceOf(FirebaseUserError);
});

test.each([{ users: {} }, { users: [{ localId: 1 }] }])(
  '照会が成功しても、応答が %j ならサービス障害として扱う',
  async (body) => {
    await expect(readFirebaseUser(Response.json(body))).rejects.not.toBeInstanceOf(FirebaseUserError);
  },
);

test('不正なJSONや読み取り済みの本文はサービス障害として扱う', async () => {
  const response = new Response('Bad Gateway', { status: 502 });
  await expect(readFirebaseUser(response)).rejects.toThrow('status 502');
  await expect(readFirebaseUser(response)).rejects.not.toBeInstanceOf(FirebaseUserError);
  await expect(readFirebaseUser(new Response('{'))).rejects.not.toBeInstanceOf(FirebaseUserError);
});
