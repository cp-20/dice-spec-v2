import { checkoutLink } from './checkoutStatus';

test.each([null, ''])('決済用URLが %j のセッションは決済画面へのリンクとして返さない', (url) => {
  expect(() => checkoutLink({ id: 'cs_expired', url })).toThrow('Checkout session has no payment URL');
});
