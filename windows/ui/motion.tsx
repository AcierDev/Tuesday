// The Inbox's motion, the same as the Mac app's. Only movement and opacity change, so nothing on the page is laid out again.
import { useLayoutEffect, useRef } from "preact/hooks";

/** Times in milliseconds, distances in pixels. */
const GLIDE = { ms: 300, easing: "cubic-bezier(.22, 1.04, .36, 1.01)" }, FADE_MS = 160, CLOSE = { ms: 300, /** The gap waits a moment, so the leaving card's words never cover the next one's. */ delay: 90, easing: "cubic-bezier(.22, 1, .36, 1)" }, LEAVE = { ms: 170, slide: -48 };

type Spot = { host: HTMLElement; x: number; y: number; run?: Animation };
const last = new Map<string, Spot>();
const inView = (box: DOMRect, area?: Element | null) => { const room = area?.getBoundingClientRect(); return !!box.width && (!room || (box.bottom > room.top && box.top < room.bottom)); };
/** The highlight of the chosen one in a group. It glides over from the one chosen before, or fades in when that one is gone or out of view. `stretch` is for lines that change width. */
export function Glide({ group, class: className, stretch }: { group: string; class: string; stretch?: boolean }) {
  const mark = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const light = mark.current!, host = light.parentElement!, before = last.get(group), now: Spot = { host, x: 0, y: 0 };
    last.set(group, now);
    if (!before || before.host === host) return;
    const to = host.getBoundingClientRect(), area = host.closest(".scroll"), from = before.host.isConnected ? before.host.getBoundingClientRect() : null;
    if (!from || !inView(from, area) || !to.width) { light.animate({ opacity: [0, 1] }, { duration: FADE_MS, easing: "ease-out" }); return; }
    // A second press mid-way starts from where the highlight was seen last.
    const left = 1 - (before.run?.effect?.getComputedTiming().progress ?? 1);
    now.x = from.left - to.left + before.x * left; now.y = from.top - to.top + before.y * left;
    now.run = light.animate({ transform: [`translate(${now.x}px, ${now.y}px) scaleX(${stretch ? from.width / to.width : 1})`, "none"] }, { duration: GLIDE.ms, easing: GLIDE.easing });
  }, []);
  return <i ref={mark} class={className} aria-hidden="true" />;
}

type Leaving = { copy: HTMLElement; top: number; height: number; at: number };
/** Lets a card that was just dealt with slide off while the ones below close the gap. `left` is its id, or "" when nothing left. Call it while drawing, before the card is gone. */
export function useLeaving(list: { current: HTMLElement | null }, left: string) {
  const gone = useRef<Leaving | null>(null), seen = useRef("");
  if (left && left !== seen.current) {
    const card = [...(list.current?.children ?? [])].find((one) => (one as HTMLElement).dataset.card === left) as HTMLElement | undefined;
    gone.current = card && inView(card.getBoundingClientRect(), list.current) ? { copy: card.cloneNode(true) as HTMLElement, top: card.offsetTop, height: card.getBoundingClientRect().height, at: [...list.current!.children].indexOf(card) } : null;
  }
  seen.current = left;
  useLayoutEffect(() => {
    const one = gone.current, box = list.current;
    gone.current = null;
    if (!one || !box) return;
    const room = box.getBoundingClientRect(), gap = one.height + (parseFloat(getComputedStyle(box).rowGap) || 0);
    for (const card of [...box.children].slice(one.at)) {
      if (card.getBoundingClientRect().top > room.bottom) break;
      card.animate({ transform: [`translateY(${gap}px)`, "none"] }, { duration: CLOSE.ms, delay: CLOSE.delay, fill: "backwards", easing: CLOSE.easing });
    }
    one.copy.inert = true; one.copy.setAttribute("aria-hidden", "true"); one.copy.removeAttribute("data-card");
    Object.assign(one.copy.style, { position: "absolute", top: `${one.top}px`, left: "9px", right: "9px", pointerEvents: "none" });
    box.append(one.copy);
    const end = () => one.copy.remove();
    one.copy.animate({ opacity: [1, 0], transform: ["none", `translateX(${LEAVE.slide}px)`] }, { duration: LEAVE.ms, easing: "ease-out", fill: "forwards" }).finished.then(end, end);
  });
}
