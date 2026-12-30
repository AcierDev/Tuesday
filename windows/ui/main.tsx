import { render } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import "./mac.css";
import { board } from "./board.ts";
import { BOX_TAG, watchBoxes } from "./boxes.ts";
import { CustomOrdersView } from "./custom-view.tsx";
import { Dashboard, Kept } from "./dash.tsx";
import { InboxView } from "./inbox-view.tsx";
import { Button, C, covers, H, MenuLayer, PanelEdge, T, V, Field, hex } from "./kit.tsx";
import { useModel, useSaved } from "./model.ts";
import { onAlert, onExpired, onMenu, openLink, updates } from "./native.ts";
import { nav, opens, ordersScreen, type Page } from "./nav.ts";
import { SideRail } from "./rail.tsx";
import { ActivityPanel, SetupPanel } from "./setup-view.tsx";
import { inbox, stateOf } from "./shelves.ts";
import { store } from "./store.ts";
import { TaskEditor, TasksView } from "./tasks-view.tsx";
import { TodayView } from "./today-view.tsx";

const RAIL: [number, number] = [206, 320], RAIL_WIDTH = 214, KEEP_DASHBOARD_MS = 30 * 60_000;
const SHOPS: Record<string, string> = { "shop-shopify": "https://inbox.shopify.com", "shop-everwood": "https://www.etsy.com/messages", "shop-woodform": "https://www.etsy.com/messages" };

function SignIn() {
  useModel(store);
  const [name, setName] = useState(""), [password, setPassword] = useState(""), [busy, setBusy] = useState(false), [problem, setProblem] = useState(""), ready = !busy && !!name.trim() && !!password;
  const go = async () => { if (!ready) return; setBusy(true); setProblem(""); const wrong = await store.signIn(name.trim(), password); setBusy(false); if (wrong) setProblem(wrong); else setPassword(""); };
  return <V grow style={{ height: "100%" }}><div class="strip" /><V grow align="center" justify="center" gap={14}><img src="./icon.png" alt="" width="72" height="72" draggable={false} /><T size={24} weight={700}>Everwood</T><T size={14} color={C.muted}>Use your Everwood account.</T>
    <form onSubmit={(event) => { event.preventDefault(); void go(); }}><V gap={9} w={260}><input class="field" autofocus placeholder="Username" aria-label="Username" autocomplete="username" spellcheck={false} value={name} onInput={(event) => setName(event.currentTarget.value)} />
      <Field type="password" label="Password" value={password} onInput={setPassword} onEnter={() => void go()} />{(problem || store.notice) && <T color={hex(0xff9f0a)} center>{problem || store.notice}</T>}<Button prominent disabled={!ready} onClick={() => void go()}>{busy ? "Signing in…" : "Sign in"}</Button></V></form></V></V>;
}
function Everything() {
  const { page } = useModel(nav), [saved, setSaved] = useSaved("rail-width", RAIL_WIDTH), [visited, setVisited] = useState<Page[]>([]), [window_, setWindow] = useState(innerWidth), [sheet, setSheet] = useState<"" | "activity" | "setup" | "task">(""), [update, setUpdate] = useState("");
  const width = Math.min(RAIL[1], Math.max(RAIL[0], saved)), onSetup = () => setSheet("setup");
  useEffect(() => { const measure = () => setWindow(innerWidth); addEventListener("resize", measure); return () => removeEventListener("resize", measure); }, []);
  useEffect(() => {
    setVisited((all) => (all.includes(page) ? all : [...all, page]));
    if (page === "dashboard") return;
    const timer = setTimeout(() => setVisited((all) => all.filter((one) => one !== "dashboard")), KEEP_DASHBOARD_MS);
    return () => clearTimeout(timer);
  }, [page]);
  useEffect(() => {
    updates.onReady(setUpdate);
    onMenu((name) => {
      const current = nav.page === "inbox" ? inbox.current() : undefined, shelf = (one: "all" | "inbox") => { inbox.open(one); nav.go("inbox"); };
      if (name === "today" || name === "tasks" || name === "custom" || name === "dashboard") nav.go(name);
      else if (name === "setup" || (name === "activity" && store.sees("inbox"))) setSheet(name);
      else if (name === "new-task") { if (store.sees("tasks")) setSheet("task"); }
      else if (name === "all" || name === "inbox") shelf(name);
      else if (name === "reload") { store.wake(); board.refresh(); }
      else if (name === "previous" || name === "next") { if (nav.page === "inbox") inbox.step(name === "next" ? 1 : -1); }
      else if (name === "read") { if (current && ["ready", "needs", "alert"].includes(stateOf(current))) inbox.mark(current, "read"); }
      else if (name === "original") { if (current?.link) openLink(current.link); }
      else if (name === "search") { if (nav.page === "dashboard") { nav.open("Orders"); ordersScreen.set({ find: ordersScreen.find + 1 }); } else if (store.sees("inbox")) { if (nav.page !== "inbox") shelf("all"); inbox.set({ find: inbox.find + 1 }); } }
      else if (SHOPS[name]) openLink(SHOPS[name]);
    });
  }, []);
  // Made once, so a press in one page doesn't draw the others again. Each page follows its own data.
  const room = window_ - width, views = useMemo<[Page, preact.VNode][]>(() => [["dashboard", <Dashboard />], ["today", <TodayView onSetup={onSetup} onActivity={() => setSheet("activity")} />], ["tasks", <TasksView onSetup={onSetup} />], ["custom", <CustomOrdersView onSetup={onSetup} />]], []), messages = useMemo(() => <InboxView room={room} onSetup={onSetup} />, [room]);
  return <><SideRail width={width} update={update} onActivity={() => setSheet("activity")} onSetup={onSetup} onUpdate={() => void updates.install()} /><PanelEdge width={width} shown={width} range={RAIL} standard={RAIL_WIDTH} onChange={setSaved} />
    <div class="grow" style={{ position: "relative" }}>{[...views, ["inbox", messages] as const].filter(([name]) => opens(name) && (name === page || visited.includes(name))).map(([name, view]) => <Kept key={name} shown={name === page}>{view}</Kept>)}</div>
    {sheet === "activity" && store.sees("inbox") && <ActivityPanel onClose={() => setSheet("")} />}{sheet === "setup" && <SetupPanel onClose={() => setSheet("")} />}{sheet === "task" && store.sees("tasks") && <TaskEditor thread={nav.page === "inbox" ? inbox.current() : undefined} onClose={() => setSheet("")} />}</>;
}
function Root() {
  useModel(store);
  const ready = store.ready && store.viewer;
  return <>{!store.ready ? <H grow justify="center"><img src="./icon.png" alt="" width="72" height="72" /></H> : !store.viewer ? <SignIn /> : store.usesMac ? <Everything key={store.viewer.id} /> : <Dashboard key={store.viewer.id} alone />}<MenuLayer />{ready && store.notice && <div class="toast" role="status">{store.notice}</div>}</>;
}
render(<Root />, document.getElementById("app")!);
onExpired(() => store.wake());
onAlert((tag) => {
  if (!store.viewer) return;
  if (tag === BOX_TAG) { nav.open("Orders"); ordersScreen.set({ boxes: true }); }
  else if (tag === "inbox") { inbox.open("inbox"); nav.go("inbox"); }
  else if (store.threads.some((one) => one.id === tag)) { inbox.jump(tag); nav.go("inbox"); }
  else nav.go("today");
});
watchBoxes();
/** Boxes someone typed in. The Windows part asks before it restarts for an update. */
const typed = new Set<HTMLInputElement | HTMLTextAreaElement>(), CHOICES = ["checkbox", "radio", "range"];
document.addEventListener("input", ({ target }) => { if (target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && !CHOICES.includes(target.type))) typed.add(target); });
Object.assign(window, { everwoodBusy: () => {
  for (const one of typed) if (!one.isConnected || !one.value.trim()) typed.delete(one);
  return covers.count > 0 || typed.size > 0;
} });
void store.start();
