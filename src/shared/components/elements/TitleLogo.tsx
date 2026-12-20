import type { FC } from 'react';

import Logo from '@/shared/assets/title-logo.svg?react';

interface TitleLogoProps {
  className?: string;
}

export const TitleLogo: FC<TitleLogoProps> = (props) => {
  return <Logo aria-hidden="true" {...props} />;
};
