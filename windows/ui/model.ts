import { createContext } from "preact";
import { useContext, useEffect, useLayoutEffect, useReducer, useRef, useState } from "preact/hooks";

/** Something the screens watch. Call changed() after any change that shows. */
export class Model {
  private listeners = new Set<() => void>();
  private queued = false;
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  changed() {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => { this.queued = false; for (const listener of [...this.listeners]) listener(); });
  }
}

/** False while a page waits, ready, behind the one on screen. */
export const PageShown = createContext(true);
export const usePageShown = () => useContext(PageShown);

/** Draws again when any of these change, but only while the page is on screen. A hidden page catches up when it comes back. */
export function useModel<T extends Model>(first: T, ...more: Model[]): T {
  const [, draw] = useReducer((count: number) => count + 1, 0);
  const shown = usePageShown(), now = useRef(shown), missed = useRef(false);
  now.current = shown;
  useLayoutEffect(() => {
    const heard = () => { if (now.current) draw(0); else missed.current = true; };
    const stops = [first, ...more].map((one) => one.subscribe(heard));
    return () => stops.forEach((stop) => stop());
  }, []);
  useLayoutEffect(() => { if (shown && missed.current) { missed.current = false; draw(0); } }, [shown]);
  return first;
}
/** Runs each time the page comes on screen, whether it was just built or waiting. */
export function useOnShow(action: () => void) { const shown = usePageShown(); useEffect(() => { if (shown) action(); }, [shown]); }

/** Small choices kept on this computer, never anything private. */
export const saved = {
  read<T>(key: string, fallback: T): T { try { const text = localStorage.getItem(key); return text === null ? fallback : JSON.parse(text) as T; } catch { return fallback; } },
  write(key: string, value: unknown) { localStorage.setItem(key, JSON.stringify(value)); },
  remove(key: string) { localStorage.removeItem(key); },
};
export function useSaved<T>(key: string, fallback: T): [T, (next: T) => void] {
  const [value, set] = useState<T>(() => saved.read(key, fallback));
  return [value, (next) => { set(next); saved.write(key, next); }];
}
export const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
