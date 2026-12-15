import { useSyncExternalStore } from 'react';

const key = 'ammas-pos.sidebar-hidden';
const listeners = new Set<() => void>();
let hidden = false;
try {
  hidden = window.localStorage.getItem(key) === 'true';
} catch {
  // Keep the in-memory default if browser storage is unavailable.
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function toggleSidebar() {
  hidden = !hidden;
  try {
    window.localStorage.setItem(key, String(hidden));
  } catch {
    // The toggle still works for this session.
  }
  listeners.forEach(listener => listener());
}

export function useSidebarHidden() {
  return useSyncExternalStore(subscribe, () => hidden, () => false);
}
