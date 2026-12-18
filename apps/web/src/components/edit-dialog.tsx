'use client';

import type { ReactNode } from 'react';
import { Drawer } from './drawer';
import type { IconName } from './icons';

/**
 * A button that opens its form in a drawer (see Drawer); inside a RowMenu, a menu item. Kept for
 * the many row editors that use it; new code can use Drawer directly.
 */
export function EditDialog({
  title,
  label = 'Edit',
  size,
  icon,
  danger,
  children,
}: {
  title: string;
  label?: string;
  size?: 'md' | 'lg' | 'xl';
  icon?: IconName;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <Drawer title={title} label={label} size={size} icon={icon} danger={danger}>
      {children}
    </Drawer>
  );
}
