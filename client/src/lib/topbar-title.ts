import { useEffect, useSyncExternalStore } from "react";

/**
 * Lets a page put its own title in the top navigation bar (e.g. "Production Order: PO-2026-012"),
 * instead of a large heading inside the page. The Topbar shows it in place of its route-based title.
 */
export interface TopbarTitle {
  title: string;
  subtitle?: string;
  /** Shows a back arrow before the title */
  onBack?: () => void;
}

let current: TopbarTitle | null = null;
const listeners = new Set<() => void>();

function set(next: TopbarTitle | null) {
  current = next;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useTopbarTitleOverride(): TopbarTitle | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}

/** Sets the top bar title while the calling page is mounted. */
export function useTopbarTitle(title: string | null, subtitle?: string, onBack?: () => void) {
  useEffect(() => {
    if (!title) return;
    set({ title, subtitle, onBack });
    return () => set(null);
    // onBack is a navigation callback; re-registering on every render is not needed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, subtitle]);
}
