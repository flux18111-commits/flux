'use client';

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Icon, type IconName } from './icons';
import styles from './row-menu.module.css';

/** Gap between the button and the menu, and the margin kept from the window's edges (px). */
const GAP = 4;
const EDGE = 8;

/** Closes the menu, putting the focus back on its button. */
const CloseMenu = createContext<() => void>(() => {});

/** Whether this component is inside a row menu. */
const InRowMenu = createContext(false);

/**
 * Inside a RowMenu, a component shows itself as a menu item rather than a button (Drawer does:
 * its Edit button becomes the Edit item).
 */
export function useInRowMenu() {
  return useContext(InRowMenu);
}

/** Under the button, right edges lined up; above it when there is no room below. */
function place(menu: HTMLElement, button: HTMLElement) {
  const at = button.getBoundingClientRect();
  const height = menu.offsetHeight;
  const below = window.innerHeight - at.bottom - GAP - EDGE;
  const up = height > below && at.top - GAP - EDGE > below;
  menu.style.top = `${up ? at.top - GAP - height : at.bottom + GAP}px`;
  menu.style.left = `${Math.max(EDGE, at.right - menu.offsetWidth)}px`;
}

/**
 * A table row's actions behind a ⋮ button. The menu is a popover (top layer), so the table's
 * scroll box does not cut it off. A click outside or Esc closes it; the arrow keys, Home and End
 * move between its items. Its items are RowMenuItems and Drawers (e.g. EditDialog), which open
 * from an item.
 */
export function RowMenu({
  label,
  error,
  children,
}: {
  /** e.g. "Actions for Afghanistan" */
  label: string;
  /** Why the last action failed (e.g. a delete refused while in use): shown beside the button. */
  error?: string | null;
  children: ReactNode;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const items = () =>
    Array.from(menu.current?.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)') ?? []);

  function close() {
    if (menu.current?.matches(':popover-open')) menu.current.hidePopover();
    button.current?.focus();
  }

  // The button opens it (popovertarget), so a click on the button while it is open just closes it.
  useEffect(() => {
    const el = menu.current;
    if (!el) return;
    const before = (e: Event) => {
      // Hidden until placed: its size is only known once it is showing.
      if ((e as ToggleEvent).newState === 'open') el.style.visibility = 'hidden';
    };
    const after = (e: Event) => {
      const opened = (e as ToggleEvent).newState === 'open';
      setOpen(opened);
      if (!opened || !button.current) return;
      place(el, button.current);
      el.style.visibility = '';
      items()[0]?.focus();
    };
    el.addEventListener('beforetoggle', before);
    el.addEventListener('toggle', after);
    return () => {
      el.removeEventListener('beforetoggle', before);
      el.removeEventListener('toggle', after);
    };
  }, []);

  // Stays with its button while the page or the table scrolls.
  useEffect(() => {
    if (!open) return;
    const follow = () => menu.current && button.current && place(menu.current, button.current);
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, true);
    return () => {
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, true);
    };
  }, [open]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    // React passes on keys from the drawers its items open (portals): those are not for the menu.
    if (!e.currentTarget.contains(e.target as Node)) return;
    if (e.key === 'Tab') {
      // Leaves the menu: Tab goes on from its button.
      close();
      return;
    }
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLElement);
    const last = list.length - 1;
    const moves: Partial<Record<string, number>> = {
      ArrowDown: at < last ? at + 1 : 0,
      ArrowUp: at > 0 ? at - 1 : last,
      Home: 0,
      End: last,
    };
    const next = moves[e.key];
    if (next === undefined) return;
    e.preventDefault();
    list[next]?.focus();
  }

  return (
    <div className={styles.wrap}>
      {error && (
        <span className={`field-error ${styles.error}`} role="alert">
          {error}
        </span>
      )}
      <button
        ref={button}
        type="button"
        className={styles.trigger}
        popoverTarget={id}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        title="Actions"
      >
        <Icon name="more" size={18} />
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        className={styles.menu}
        onKeyDown={onKeyDown}
      >
        <InRowMenu.Provider value={true}>
          <CloseMenu.Provider value={close}>{children}</CloseMenu.Provider>
        </InRowMenu.Provider>
      </div>
    </div>
  );
}

export function RowMenuItem({
  icon,
  danger = false,
  disabled = false,
  onSelect,
  children,
}: {
  icon?: IconName;
  /** Destructive (Delete): shown in red. */
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  const close = useContext(CloseMenu);
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      className={danger ? `${styles.item} ${styles.danger}` : styles.item}
      disabled={disabled}
      onClick={() => {
        close();
        // Runs once the menu has gone from the screen: a confirm() would otherwise show over it.
        requestAnimationFrame(() => setTimeout(onSelect));
      }}
    >
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  );
}

/** A line between groups of items, e.g. before Delete. */
export function RowMenuSeparator() {
  return <div role="separator" className={styles.separator} />;
}
