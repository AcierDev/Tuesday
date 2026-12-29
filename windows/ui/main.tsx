import { render } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import "./styles.css";
import "./desktop.css";
import { onExpired, page, updates } from "./native.ts";
import { Inbox, Today, waiting } from "./inbox.tsx";
import { AddOrder, Orders, OrderSheet } from "./orders-page.tsx";
import { store } from "./store.ts";
import { Conversation } from "./thread.tsx";
import { closeTop, Empty, Icon, IconButton, Row, Sheet, useStore, type IconName } from "./ui.tsx";

type Site = { path: string; title: string; icon: IconName; area: string };
/** Shown as the dashboard draws them, inside the app. "admin" means admins only. */
const SITES: Site[] = [
  { path: "/orders", title: "Order board", icon: "grid", area: "orders" }, { path: "/production-planning", title: "Planner", icon: "plan", area: "planner" },
  { path: "/calendar", title: "Calendar", icon: "calendar", area: "calendar" }, { path: "/quick-label", title: "Quick label", icon: "label", area: "shipping" },
  { path: "/shared", title: "Shared conversations", icon: "chat", area: "shared" }, { path: "/stats", title: "Statistics", icon: "chart", area: "stats" },
  { path: "/print", title: "Print", icon: "print", area: "tools" }, { path: "/setup-utility", title: "Setup utility", icon: "ruler", area: "tools" },
  { path: "/calculator", title: "Calculator", icon: "calc", area: "tools" }, { path: "/deleted", title: "Deleted orders", icon: "trash", area: "deleted" },
  { path: "/accounts", title: "People", icon: "people", area: "admin" }, { path: "/settings", title: "Shipping and Etsy", icon: "gear", area: "settings" },
];
const SCREENS = [{ id: "today", title: "Today", icon: "sun" }, { id: "inbox", title: "Inbox", icon: "inbox" }, { id: "orders", title: "Orders", icon: "box" }] as const;

function SignIn() {
  const app = useStore();
  const [name, setName] = useState(""), [password, setPassword] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const go = async (event: Event) => { event.preventDefault(); setBusy(true); setProblem(""); const wrong = await app.signIn(name.trim(), password); setBusy(false); if (wrong) setProblem(wrong); else setPassword(""); };
  return <main class="signin"><img src="./icon.png" alt="" width="84" height="84" /><h1>Everwood</h1><p class="muted">Use your Everwood account.</p>
    <form onSubmit={(event) => void go(event)}>
      <input class="field" autofocus placeholder="Username" aria-label="Username" autocomplete="username" spellcheck={false} value={name} onInput={(event) => setName(event.currentTarget.value)} />
      <input class="field" placeholder="Password" aria-label="Password" type="password" autocomplete="current-password" value={password} onInput={(event) => setPassword(event.currentTarget.value)} />
      {(problem || app.notice) && <p class="hint" role="alert">{problem || app.notice}</p>}
      <button class="primary wide" disabled={busy || !name.trim() || !password}>{busy ? "Signing in…" : "Sign in"}</button>
    </form></main>;
}

/** Windows draws the page over this box, so the box is measured whenever it moves. */
function SitePage({ site }: { site: Site }) {
  const frame = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const place = () => { if (frame.current) void page.show(site.path, frame.current.getBoundingClientRect()); };
    const watch = new ResizeObserver(place);
    watch.observe(frame.current!);
    return () => { watch.disconnect(); void page.hide(); };
  }, [site.path]);
  return <><header class="bar"><IconButton icon="back" label="Back" onClick={() => void page.back()} /><h1 class="grow">{site.title}</h1><IconButton icon="refresh" label="Reload" onClick={() => void page.reload()} /></header>
    <main class="site muted" ref={frame}>Loading…</main></>;
}

function Connect({ onClose }: { onClose: () => void }) {
  const app = useStore();
  const [code, setCode] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const use = async (event: Event) => { event.preventDefault(); setBusy(true); setProblem(""); const wrong = await app.pair(code); setBusy(false); if (wrong) setProblem(wrong); else { app.say("Connected to your Mac."); onClose(); } };
  return <Sheet title="Connect your inbox" onClose={onClose}>
    <ol><li>On your Mac, open Everwood Inbox and go to Mail setup.</li><li>Under Phone, press Show code. If your phone isn’t connected yet, press Connect a phone.</li><li>Press Copy code, get it to this computer, and paste it here.</li></ol>
    <p class="muted">Your phone stays connected. Keep the code private: with your sign-in, it opens your inbox. The server only holds a scrambled copy.</p>
    <form onSubmit={(event) => void use(event)}><input class="field" autofocus aria-label="Code" placeholder="Paste the code" type="password" autocomplete="off" value={code} onInput={(event) => setCode(event.currentTarget.value)} />
      {problem && <p class="hint" role="alert">{problem}</p>}
      <button class="primary wide" disabled={busy || !code.trim()}>{busy ? "Connecting…" : "Connect"}</button></form>
  </Sheet>;
}

function Settings({ onConnect }: { onConnect: () => void }) {
  const app = useStore(), [leaving, setLeaving] = useState<"" | "inbox" | "account">("");
  const connected = app.paired && !app.unpaired;
  return <main class="page">
    {app.isAdmin && <><h2 class="head">Inbox</h2><div class="rows">
      <Row icon="inbox" title={connected ? "Connected to your Mac" : app.paired ? "Connect again" : "Connect your inbox"} detail={connected ? (app.macAwake ? "Your Mac is awake" : "Your Mac is asleep or the app is closed there") : "Use the code from your Mac"} onClick={connected ? undefined : onConnect} />
      {app.paired && <Row icon="close" title="Remove inbox from this computer" detail="Your Mac keeps everything" danger onClick={() => setLeaving("inbox")} />}</div>
      {app.desk?.troubles.map((one) => <p class="note warn" key={one}>{one}</p>)}</>}
    <h2 class="head">Account</h2><div class="rows"><Row icon="people" title={app.viewer?.name ?? ""} detail={app.isAdmin ? "Admin" : "Employee"} /><Row icon="out" title="Sign out" danger onClick={() => setLeaving("account")} /></div>
    {leaving && <Sheet title={leaving === "inbox" ? "Remove the inbox?" : "Sign out?"} onClose={() => setLeaving("")}><p class="copy">{leaving === "inbox" ? "Messages saved on this computer are removed. Unsent drafts your Mac hasn’t saved are lost." : app.paired ? "The inbox is removed from this computer too. To see it again, use the code from your Mac." : "You can sign in again any time."}</p>
      <button type="button" class="primary danger wide" onClick={() => { setLeaving(""); if (leaving === "inbox") void app.dropInbox(); else void app.signOut(); }}>{leaving === "inbox" ? "Remove" : "Sign out"}</button></Sheet>}
  </main>;
}

function Main() {
  const app = useStore();
  const [tab, setTab] = useState(""), [thread, setThread] = useState(""), [order, setOrder] = useState(""), [adding, setAdding] = useState(false), [connecting, setConnecting] = useState(false), [update, setUpdate] = useState("");
  const screens = SCREENS.filter((one) => (one.id === "orders" ? app.can("orders") : app.isAdmin));
  const sites = SITES.filter((site) => (site.area === "admin" ? app.isAdmin : app.can(site.area)));
  const allowed = [...screens.map((one) => one.id as string), ...sites.map((one) => one.path), "settings"];
  const current = allowed.includes(tab) ? tab : allowed[0], site = sites.find((one) => one.path === current);
  useEffect(() => { updates.onReady(setUpdate); }, []);
  useEffect(() => {
    const press = (event: KeyboardEvent) => { if (event.key === "Escape") closeTop(); };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, []);
  const go = (next: string) => { setOrder(""); setAdding(false); setConnecting(false); setTab(next); };
  const openThread = (id: string) => { setThread(id); go("inbox"); };
  const open = app.threads.filter(waiting).length;
  const link = (id: string, title: string, icon: IconName, count = 0) =>
    <button type="button" key={id} class={id === current ? "on" : ""} aria-current={id === current ? "page" : undefined} onClick={() => go(id)}><Icon name={icon} size={19} /><span class="grow">{title}</span>{count > 0 && <i>{count}</i>}</button>;
  return <>
    <nav class="side">
      <div class="brand"><img src="./icon.png" alt="" width="28" height="28" /><b>Everwood</b></div>
      {screens.map((one) => link(one.id, one.title, one.icon, one.id === "inbox" ? open : 0))}
      {!!sites.length && <h2>Dashboard</h2>}
      {sites.map((one) => link(one.path, one.title, one.icon))}
      <span class="grow" />
      {update && <button type="button" class="update" onClick={() => void updates.install()}><Icon name="refresh" size={19} /><span class="grow"><b>Update ready</b><small>Restart to get {update}</small></span></button>}
      {link("settings", "Settings", "people")}
    </nav>
    <section class="work">
      {site ? <SitePage key={site.path} site={site} /> : current === "inbox" && app.paired ? <div class="split">
        <div class="list-side"><header class="bar top"><h1 class="grow">Inbox</h1></header><Inbox current={thread} onOpen={setThread} onConnect={() => setConnecting(true)} /></div>
        <div class="read-side">{thread ? <Conversation key={thread} id={thread} onBack={() => setThread("")} onOrder={setOrder} /> : <Empty title="Choose a conversation" />}</div>
      </div> : <>
        <header class="bar top"><h1 class="grow">{current === "settings" ? "Settings" : SCREENS.find((one) => one.id === current)?.title}</h1>{current === "orders" && <button type="button" class="secondary" onClick={() => setAdding(true)}><Icon name="plus" size={18} />New order</button>}</header>
        {current === "today" && <Today onThread={openThread} onOrder={setOrder} onConnect={() => setConnecting(true)} onInbox={() => go("inbox")} onOrders={() => go("orders")} />}
        {current === "inbox" && <Inbox current="" onOpen={openThread} onConnect={() => setConnecting(true)} />}
        {current === "orders" && <Orders onOpen={setOrder} />}
        {current === "settings" && <Settings onConnect={() => setConnecting(true)} />}</>}
    </section>
    {order && <OrderSheet key={order} id={order} onClose={() => setOrder("")} onThread={openThread} />}
    {adding && <AddOrder onClose={() => setAdding(false)} onDone={(id) => { setAdding(false); setOrder(id); }} />}
    {connecting && <Connect onClose={() => setConnecting(false)} />}
    {app.notice && <div class="toast" role="status">{app.notice}</div>}
  </>;
}
const Root = () => { const app = useStore(); return !app.ready ? <main class="signin"><img src="./icon.png" alt="" width="84" height="84" /></main> : app.viewer ? <Main key={app.viewer.id} /> : <SignIn />; };

render(<Root />, document.getElementById("app")!);
onExpired(() => store.wake());
void store.start();
