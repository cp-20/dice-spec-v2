import type { FC } from 'react';

import Mark from '@/shared/assets/icon.svg?react';
import Logo from '@/shared/assets/title-logo.svg?react';

interface LogoProps {
  className?: string;
}

export const TitleLogo: FC<LogoProps> = (props) => <Logo aria-hidden="true" {...props} />;
export const AppIcon: FC<LogoProps> = (props) => <Mark aria-hidden="true" {...props} />;
