import { useMemo, useState } from "preact/hooks";
import { LIMITS } from "./config.ts";
import { artwork, customer, dueOrders, dueText, late, type Order } from "./orders.ts";
import { type Thread } from "./store.ts";
import { Chip, Empty, Face, Icon, Search, Source, STATES, useStore, when } from "./ui.tsx";

const OPEN = ["ready", "needs", "pending", "sending", "alert"];
const FILTERS = { open: "To reply", sent: "Sent", all: "All" } as const;
type Filter = keyof typeof FILTERS;
const RANK: Record<string, number> = { Refund: 0, Problem: 1, Deadline: 2 };
/** Pinned first, then the most pressing, then the newest. */
export const byNeed = (a: Thread, b: Thread) => Number(b.pinned) - Number(a.pinned) || (RANK[a.urgency] ?? 3) - (RANK[b.urgency] ?? 3) || b.receivedAt.localeCompare(a.receivedAt);
/** Sales and orders stay out of the inbox. They are under All. */
const isOpen = (thread: Thread) => !thread.notice && OPEN.includes(thread.state);
export const waiting = (thread: Thread) => !thread.notice && ["ready", "needs"].includes(thread.state);

export function ThreadRow({ thread, onOpen, on }: { thread: Thread; onOpen: (id: string) => void; on?: boolean }) {
  const last = thread.messages[thread.messages.length - 1];
  return <button type="button" class={`thread${on ? " on" : ""}`} aria-current={on || undefined} onClick={() => onOpen(thread.id)}>
    <Face thread={thread} />
    <span class="grow">
      <span class="line"><b>{thread.name}</b>{thread.pinned && <Icon name="pin" size={13} fill />}<time>{when(thread.receivedAt || thread.updatedAt)}</time></span>
      <span class="preview">{last && !(thread.notice && thread.summary) ? `${last.us ? "You: " : ""}${last.body.slice(0, 160)}` : thread.summary || thread.subject}</span>
      <span class="tags"><Source name={thread.source} />{thread.urgency && <Chip kind="late">{thread.urgency}</Chip>}<Chip kind={thread.state}>{STATES[thread.state] ?? thread.state}</Chip></span>
    </span>
  </button>;
}

function MacNote() {
  const store = useStore();
  if (store.unpaired) return <p class="note warn">This computer was disconnected from your Mac. Connect it again in Settings.</p>;
  if (store.offline) return <p class="note warn">You’re offline. Showing the last saved copy.</p>;
  if (store.loaded && store.macSeenAt && !store.macAwake) return <p class="note">Your Mac is asleep or Everwood Inbox is closed there. Saved {when(new Date(store.macSeenAt).toISOString(), true)}.</p>;
  return null;
}
export function ConnectCard({ onConnect }: { onConnect: () => void }) {
  return <div class="card connect"><Icon name="inbox" size={30} /><h2>Connect your inbox</h2>
    <p>Read and answer customer messages here. You need the code from Everwood Inbox on your Mac.</p>
    <button type="button" class="primary" onClick={onConnect}>Connect</button></div>;
}

export function Inbox({ current, onOpen, onConnect }: { current: string; onOpen: (id: string) => void; onConnect: () => void }) {
  const store = useStore();
  const [filter, setFilter] = useState<Filter>("open"), [search, setSearch] = useState("");
  const shown = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const found = store.threads.filter((thread) => {
      if (words.length) {
        const text = [thread.name, thread.subject, thread.source, thread.summary, ...thread.messages.map((one) => one.body)].join(" ").toLowerCase();
        return words.every((word) => text.includes(word));
      }
      return filter === "all" || (filter === "open" ? isOpen(thread) : thread.state === "sent");
    });
    return filter === "open" && !words.length ? found.sort(byNeed) : found;
  }, [store.threads, filter, search]);
  if (!store.paired) return <main class="page"><ConnectCard onConnect={onConnect} /></main>;
  return <main class="page">
    <Search value={search} onInput={setSearch} label="Search messages" />
    {!search && <div class="segments" role="tablist">{(Object.keys(FILTERS) as Filter[]).map((one) =>
      <button type="button" role="tab" aria-selected={one === filter} class={one === filter ? "on" : ""} onClick={() => setFilter(one)}>{FILTERS[one]}
        {one === "open" && <i>{store.threads.filter(isOpen).length}</i>}</button>)}</div>}
    <MacNote />
    {!store.loaded ? <Skeleton /> : shown.length ? <div class="list">{shown.slice(0, LIMITS.search).map((thread) => <ThreadRow key={thread.id} thread={thread} onOpen={onOpen} on={thread.id === current} />)}</div>
      : <Empty title={search ? "Nothing found" : filter === "open" ? "All caught up" : "Nothing here yet"} />}
  </main>;
}
export const Skeleton = () => <div class="list" aria-label="Loading">{[0, 1, 2, 3].map((one) => <div class="ghost" key={one} />)}</div>;

/** Orders aren't kept on this computer, so there is nothing to show until the first answer. */
export const NoOrders = () => (useStore().offline ? <Empty title="Orders show when you’re back online" /> : <Skeleton />);

export const OrderRow = ({ order, onOpen, stage }: { order: Order; onOpen: (id: string) => void; stage?: boolean }) =>
  <button type="button" class={`order${late(order) ? " is-late" : ""}`} onClick={() => onOpen(order.id)}>
    <span class="grow"><b>{customer(order)}</b><small>{artwork(order) || "No design yet"}</small></span>
    <span class="end">{dueText(order) && <span class={late(order) ? "due late" : "due"}>{dueText(order)}</span>}{stage && <small>{order.status}</small>}{order.isWip && <small>Working on it</small>}</span>
  </button>;

export function Today({ onThread, onOrder, onConnect, onInbox, onOrders }: { onThread: (id: string) => void; onOrder: (id: string) => void; onConnect: () => void; onInbox: () => void; onOrders: () => void }) {
  const store = useStore();
  const replies = store.threads.filter(waiting).sort(byNeed);
  const check = store.threads.filter((thread) => thread.state === "pending" || thread.state === "sending");
  const due = dueOrders(store.orders ?? []);
  const orders = [...due.late, ...due.today];
  const hour = new Date().getHours(), NOON = 12, EVENING = 17;
  return <main class="page">
    <h1 class="hello">Good {hour < NOON ? "morning" : hour < EVENING ? "afternoon" : "evening"}{store.viewer?.name ? `, ${store.viewer.name.split(" ")[0]}` : ""}</h1>
    <div class="numbers">
      <button type="button" onClick={onInbox}><b class="amber">{store.paired ? replies.length : "–"}</b><span>To reply</span></button>
      <button type="button" onClick={onOrders}><b class={due.late.length ? "rose" : ""}>{store.orders ? due.late.length : "–"}</b><span>Late orders</span></button>
      <button type="button" onClick={onOrders}><b class="peach">{store.orders ? due.today.length : "–"}</b><span>Due today</span></button>
    </div>
    {!store.paired ? <ConnectCard onConnect={onConnect} /> : <>
      <MacNote />
      {!!check.length && <><h2 class="head">On its way</h2><div class="list">{check.map((thread) => <ThreadRow key={thread.id} thread={thread} onOpen={onThread} />)}</div></>}
      <h2 class="head">Replies<button type="button" onClick={onInbox}>See all</button></h2>
      {!store.loaded ? <Skeleton /> : replies.length ? <div class="list">{replies.slice(0, LIMITS.dueShown).map((thread) => <ThreadRow key={thread.id} thread={thread} onOpen={onThread} />)}</div> : <Empty title="All caught up" />}
    </>}
    <h2 class="head">Orders due<button type="button" onClick={onOrders}>See all</button></h2>
    {!store.orders ? <NoOrders /> : orders.length ? <div class="list">{orders.slice(0, LIMITS.dueShown).map((order) => <OrderRow key={order.id} order={order} onOpen={onOrder} stage />)}</div> : <Empty title="Nothing due today" />}
  </main>;
}
