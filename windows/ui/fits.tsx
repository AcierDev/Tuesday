import type { ComponentChildren, JSX } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";

/** Shows the first of these that fits across. The last one is used when none do. `content` changes when the words do. */
export function Fits({ options, content = "", style, class: className }: { options: (() => ComponentChildren)[]; content?: string; style?: JSX.CSSProperties; class?: string }) {
  const [level, setLevel] = useState(0), box = useRef<HTMLDivElement>(null), width = useRef(0), words = useRef(content);
  useLayoutEffect(() => {
    if (words.current !== content) { words.current = content; if (level) return setLevel(0); }
    const now = box.current!;
    if (now.clientWidth && now.scrollWidth > now.clientWidth + 1 && level < options.length - 1) setLevel(level + 1);
  });
  useLayoutEffect(() => {
    const watch = new ResizeObserver(() => { const next = box.current?.clientWidth ?? 0; if (next && next !== width.current) { width.current = next; setLevel(0); } });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return <div ref={box} class={className} style={{ minWidth: 0, overflow: "hidden", ...style }}>{options[level]()}</div>;
}
