"use client";

// Unsaved picks, kept on the device so a reload or a closed tab doesn't lose them.
import { useCallback, useMemo, useSyncExternalStore } from "react";

const memory = new Map<string, string>(); // only holds what localStorage refused
/** Window event fired after picks are confirmed saved. */
export const PICKS_SAVED = "ahfl-picks-saved";

const listeners = new Set<() => void>();

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? "{}";
  } catch {
    return memory.get(key) ?? "{}";
  }
}

function write(key: string, value: string) {
  memory.delete(key);
  try {
    if (value === "{}") localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    if (value !== "{}") memory.set(key, value); // still works for this visit
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  window.addEventListener("storage", l); // the same page open in another tab
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", l);
  };
};

export function useDraft<T>(key: string): [Record<string, T>, (next: Record<string, T>) => void] {
  const raw = useSyncExternalStore(subscribe, () => read(key), () => "{}");
  const draft = useMemo(() => {
    try {
      return JSON.parse(raw) as Record<string, T>;
    } catch {
      return {};
    }
  }, [raw]);
  const setDraft = useCallback((next: Record<string, T>) => write(key, JSON.stringify(next)), [key]);
  return [draft, setDraft];
}
