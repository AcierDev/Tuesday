// The Mac app's sidebar.
import { useEffect } from "preact/hooks";
import { board, PICKUP_MS, pickups } from "./board.ts";
import { C, H, hex, HRule, Press, Spacer, Symbol as Icon, T, Tiny, fade } from "./kit.tsx";
import { useModel } from "./model.ts";
import { nav, opens, SECTIONS, type Page } from "./nav.ts";
import { dueOrders } from "./orders.ts";
import { counts, inbox, SHELVES, type Shelf } from "./shelves.ts";
import { mac } from "./mac-data.ts";
import { Glide } from "./motion.tsx";
import { store } from "./store.ts";

const PAGES: { page: Page; name: string; icon: string; tint: string }[] = [
  { page: "today", name: "Today", icon: "sun.max.fill", tint: hex(0xffc56f) }, { page: "tasks", name: "Tasks", icon: "checklist", tint: hex(0xb6a2ff) },
  { page: "custom", name: "Custom orders", icon: "paintpalette.fill", tint: hex(0xff9fbf) }, { page: "dashboard", name: "Dashboard", icon: "shippingbox.fill", tint: hex(0xffb580) },
];
const TINTS: Record<Shelf, string> = { inbox: hex(0x84c8ff), ready: C.good, needs: hex(0xffbf70), alert: hex(0xff927b), pinned: hex(0xff9fbf), sent: hex(0x84c8ff), archive: hex(0xa4b6dc), all: hex(0xb6a2ff) };

function Item({ name, icon, tint, on, amount, big, onClick }: { name: string; icon: string; tint: string; on: boolean; amount: number; big?: boolean; onClick: () => void }) {
  return <button type="button" class={`rail-item${on ? " on" : ""}${big ? " big" : ""}`} aria-current={on ? "page" : undefined} style={{ "--tint": tint }} onClick={onClick}>{on && <Glide group="rail" class="rail-light" />}
    <Icon name={icon} size={14.5} color={tint} style={{ width: 17 }} /><span class="grow">{name}</span>{amount > 0 && <b>{amount}</b>}</button>;
}
export function SideRail({ width, update, onActivity, onSetup, onUpdate }: { width: number; update: string; onActivity: () => void; onSetup: () => void; onUpdate: () => void }) {
  useModel(nav, board, inbox, mac, store);
  const held = counts();
  const amounts: Partial<Record<Page, number>> = { today: mac.tasksDue + held.inbox, tasks: mac.tasksOpen, custom: mac.customCount, dashboard: dueOrders(board.orders).all.length };
  const shelf = (one: Shelf) => <Item key={one} name={SHELVES[one].name} icon={SHELVES[one].icon} tint={TINTS[one]} amount={held[one]} on={nav.page === "inbox" && inbox.shelf === one && !inbox.search} onClick={() => { inbox.open(one); nav.go("inbox"); }} />;
  const [status, good] = mac.status(), gmail = mac.setup?.gmail, webPage = nav.page === "dashboard" && !!nav.section && !!SECTIONS[nav.section].site;
  return <nav class="rail" style={{ width }}>
    <div class="strip" />
    <H gap={8} pad={[20, 5, 30, 9]}><img src="./icon.png" alt="" width="32" height="32" style={{ marginRight: 4 }} draggable={false} /><T size={18} weight={700} style={{ letterSpacing: 0.15 }}>Everwood</T></H>
    {PAGES.filter((one) => opens(one.page)).map((one) => <Item key={one.page} big {...one} on={nav.page === one.page} amount={amounts[one.page] ?? 0} onClick={() => nav.go(one.page)} />)}
    {store.sees("inbox") && <><HRule m={[14, 11, 12, 11]} /><div style={{ padding: "0 0 6px 12px" }}><Tiny>Messages</Tiny></div>
    {(["inbox", "ready", "needs", "alert"] as const).map(shelf)}<HRule m={[13, 11, 13, 11]} />{(["pinned", "sent", "archive", "all"] as const).map(shelf)}</>}
    <Spacer min={12} />
    {update && <button type="button" class="rail-line" style={{ color: C.good }} title={`Restarts to version ${update}`} onClick={onUpdate}><Icon name="arrow.clockwise" size={13} />Update ready</button>}
    {store.sees("inbox") && <button type="button" class="rail-line" onClick={onActivity}><Icon name="clock.arrow.circlepath" size={13} />Activity</button>}
    <button type="button" class="rail-line" onClick={onSetup}><Icon name="gearshape" size={13} />{store.isAdmin ? "Mail setup" : "This computer"}</button>
    <HRule m={[11, 10, 7, 10]} />
    <H style={{ marginBottom: 8, paddingRight: 8 }}><button type="button" class="rail-status" title={mac.setup?.gmail.status} onClick={onSetup}><i style={{ background: good ? C.good : C.amber }} />{status}</button><Spacer min={6} />{(gmail?.failed || gmail?.stale) && gmail.connected && <Press help="Check mail now" disabled={gmail.busy} style={{ width: 26, height: 22, justifyContent: "center", color: C.accent }} onClick={() => void store.command({ type: "mail.check" })}><Icon name="arrow.clockwise" size={12.5} weight={2.4} /></Press>}</H>
    <div style={{ visibility: webPage ? "hidden" : undefined }}><PickupTag /></div>
  </nav>;
}
/** Whether FedEx is coming today. */
export function PickupTag({ narrow }: { narrow?: boolean }) {
  const { pickup } = useModel(pickups), tint = pickup.state === "scheduled" ? C.good : pickup.state === "none" ? hex(0x94a3b8) : hex(0xfbbf24);
  useEffect(() => { void pickups.check(); const timer = setInterval(() => void pickups.check(), PICKUP_MS); return () => clearInterval(timer); }, []);
  const look = { color: tint, background: fade(tint, 0.13), boxShadow: `inset 0 0 0 1px ${fade(tint, 0.28)}`, borderRadius: 8 };
  return narrow ? <T center size={9.5} weight={600} lines={4} help={pickup.detail ?? pickup.label} style={{ ...look, padding: "6px 3px", width: 58 }}>{pickup.label}</T>
    : <H gap={7} pad={[0, 9]} minH={28} help={pickup.detail ?? pickup.label} style={{ ...look, margin: "0 0 13px" }}><Icon name="truck.box.fill" size={15} /><T size={12} weight={600} lines={1}>{pickup.label}</T></H>;
}
