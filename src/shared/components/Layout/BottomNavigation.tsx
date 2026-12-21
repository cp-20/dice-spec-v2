import clsx from 'clsx';
import type { ComponentProps, FC } from 'react';
import { twMerge } from 'tailwind-merge';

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
  <nav aria-label="主要機能" className={twMerge('grid auto-cols-fr grid-flow-col border-t', className)} {...props}>
    {navLinks
      .filter((link) => !link.sideNavOnly)
      .map(({ label, href, icon: Icon }) => (
        <CustomLink
          key={href}
          href={href}
          aria-label={label.join('')}
          aria-current={href === active ? 'page' : undefined}
          className={clsx(
            'flex min-w-0 flex-col items-center gap-0.5 px-px py-1.5 transition-colors duration-100 active:duration-0 hover:bg-slate-50 active:bg-slate-100',
            href === active && 'bg-slate-100 hover:bg-slate-100',
          )}
        >
          <Icon />
          <span className="flex max-w-full flex-wrap justify-center text-center text-[clamp(0.6875rem,3vw,0.75rem)] leading-4 font-bold tracking-tight">
            {label.map((word) => (
              <span className="max-w-full wrap-anywhere text-balance" key={word}>
                {word}
              </span>
            ))}
          </span>
        </CustomLink>
      ))}
  </nav>
);
