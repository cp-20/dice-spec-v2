import clsx from 'clsx';
import type { ComponentProps, FC } from 'react';
import { twMerge } from 'tailwind-merge';

import type { CustomLinkProps } from '@/shared/components/elements/CustomLink';
import { CustomLink } from '@/shared/components/elements/CustomLink';
import { type NavPaths, navLinks } from '@/shared/lib/navigation';

type SideNavigationProps = {
  active: NavPaths | null;
};

export const SideNavigation: FC<ComponentProps<'nav'> & SideNavigationProps> = ({ className, active, ...props }) => (
  <nav aria-label="全機能" className={twMerge('flex w-60 flex-col border-r', className)} {...props}>
    {navLinks.map(({ label, href, icon }) => (
      <SideNavigationLink key={href} icon={icon} href={href} isActive={href === active}>
        <span className="wrap-anywhere">{label.join('')}</span>
      </SideNavigationLink>
    ))}
  </nav>
);

type SideNavigationLinkProps = {
  icon: FC;
  isActive?: boolean;
};

const SideNavigationLink: FC<CustomLinkProps & SideNavigationLinkProps> = ({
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
        'flex w-full items-center gap-1 rounded-none px-4 py-2 transition-colors duration-100 active:duration-0 hover:bg-slate-50 active:bg-slate-100 [&>svg]:shrink-0',
        isActive && 'bg-slate-100 hover:bg-slate-100',
      ),
      className,
    )}
    {...props}
  >
    <Icon />
    {children}
  </CustomLink>
);
