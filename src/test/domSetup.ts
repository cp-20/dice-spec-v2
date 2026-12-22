import { configure } from '@testing-library/react';

// 初回のチャンク取得や Emulator への接続を含めて待ち、条件を満たしたら直ちに進む。
configure({ asyncUtilTimeout: 15_000 });
