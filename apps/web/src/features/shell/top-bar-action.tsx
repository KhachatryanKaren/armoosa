'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const SLOT = 'top-bar-action';
const never = () => () => undefined;

/** The place in the top bar where a page puts its own button. */
export const TopBarSlot = () => <div id={SLOT} className="flex items-center gap-2" />;

export function TopBarAction({ children }: { children: ReactNode }) {
  const slot = useSyncExternalStore(
    never,
    () => document.getElementById(SLOT),
    () => null,
  );
  return slot === null ? null : createPortal(children, slot);
}
