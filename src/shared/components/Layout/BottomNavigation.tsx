import type { IconProps } from '@tabler/icons-react';
import clsx from 'clsx';
import type { ComponentProps, FC } from 'react';
import { twMerge } from 'tailwind-merge';

import type { CustomLinkProps } from '@/shared/components/elements/CustomLink';
import { CustomLink } from '@/shared/components/elements/CustomLink';
import type { NavPaths } from '@/shared/lib/navigation';
import { navLinks } from '@/shared/lib/navigation';

type BottomNavigationProps = {
  active?: NavPaths | null;
};

export const BottomNavigation: FC<ComponentProps<'nav'> & BottomNavigationProps> = ({
  active,
  className,
  ...props
}) => (
  <nav aria-label="主要機能" className={twMerge('flex border-t', className)} {...props}>
    {navLinks
      .filter((link) => !link.sideNavOnly)
      .map(({ label, href, icon }) => (
        <BottomNavigationLink key={href} href={href} icon={icon} isActive={href === active}>
          {label}
        </BottomNavigationLink>
      ))}
  </nav>
);

type SideNavigationLinkProps = {
  icon: FC<IconProps>;
  isActive?: boolean;
};

const BottomNavigationLink: FC<CustomLinkProps & SideNavigationLinkProps> = ({
  className,
  icon: Icon,
  isActive,
  children,
  ...props
}) => (
  <CustomLink
    aria-current={isActive ? 'page' : undefined}
    className={twMerge(
      clsx(
        'min-w-0 flex-auto flex flex-col items-center gap-0.5 px-1 py-1.5 transition-colors duration-100 active:duration-0 hover:bg-slate-50 active:bg-slate-100',
        isActive && 'bg-slate-100 hover:bg-slate-100',
      ),
      className,
    )}
    {...props}
  >
    <Icon />
    <span className="max-w-full wrap-anywhere text-xs font-bold text-balance text-center">{children}</span>
  </CustomLink>
);
