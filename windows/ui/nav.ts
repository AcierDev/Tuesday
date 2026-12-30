// Which screen is showing, and what was asked of it.
import { board, numbers, photos } from "./board.ts";
import { lookForBoxes, unreadBoxes } from "./boxes.ts";
import { Model } from "./model.ts";
import { customer, type Order, type OrderType, type Stage } from "./orders.ts";
import { store } from "./store.ts";

export type Page = "today" | "tasks" | "custom" | "dashboard" | "inbox";
export type Section = "Orders" | "Planner" | "Calendar" | "Shared" | "Stats" | "Print" | "People and access" | "Deleted orders" | "Quick label" | "Setup utility" | "Calculator" | "Shipping and Etsy settings";
/** Each section's icon and the permission that opens it. `site` is still a page of the website. */
export const SECTIONS: Record<Section, { icon: string; area: string; site?: string }> = {
  Orders: { icon: "shippingbox", area: "orders" }, Planner: { icon: "square.grid.3x2", area: "planner" }, Calendar: { icon: "calendar", area: "calendar" }, Shared: { icon: "square.and.arrow.up", area: "shared" },
  Stats: { icon: "chart.bar", area: "stats" }, Print: { icon: "printer", area: "tools" }, "People and access": { icon: "person.2", area: "people" }, "Deleted orders": { icon: "trash", area: "deleted" },
  "Quick label": { icon: "barcode", area: "shipping" }, "Setup utility": { icon: "pencil.and.ruler", area: "tools" }, Calculator: { icon: "plus.forwardslash.minus", area: "tools" }, "Shipping and Etsy settings": { icon: "gearshape", area: "settings", site: "/settings" },
};
const PAGES: Page[] = ["today", "tasks", "custom", "inbox", "dashboard"];
/** Whether this login has the page. The dashboard shows what is left when nothing else is on. */
export const opens = (page: Page) => page === "dashboard" || store.sees(page);
export const TABS: Section[] = ["Orders", "Planner", "Calendar", "Shared", "Stats", "Print"];
/** Kept ready once opened, because these take the longest to build. */
export const KEPT: Section[] = ["Orders", "Planner", "Calendar", "Stats"];
export const allowed = (section: Section) => (section === "People and access" ? store.isAdmin : store.can(SECTIONS[section].area));

class Nav extends Model {
  private wanted: Page = "today";
  /** Falls back to the first page this login has. */
  get page(): Page { return opens(this.wanted) ? this.wanted : PAGES.find(opens)!; }
  private chosen: Section | null = null;
  /** The Stats page to show, such as "/stats/health". */
  stats = "/stats";
  /** What the Setup utility should open with. Set anew for each request. */
  setup: Record<string, string> | null = null;
  get section(): Section | null { return this.chosen && allowed(this.chosen) ? this.chosen : TABS.find(allowed) ?? null; }
  go(page: Page) { if (!opens(page)) return; this.wanted = page; this.changed(); }
  open(section: Section, { path, query }: { path?: string; query?: Record<string, string> } = {}) {
    this.wanted = "dashboard"; this.chosen = section;
    if (section === "Stats" && path) this.stats = path;
    if (section === "Setup utility" && query) this.setup = query;
    this.changed();
  }
  showOrder(order: Order) { this.open("Orders"); ordersScreen.show(order); }
  clear() { this.wanted = "today"; this.chosen = null; this.stats = "/stats"; this.setup = null; ordersScreen.clear(); this.changed(); }
}
export const nav = new Nav();

/** What an order form starts from. No `order` means a new one. */
export type OrderDraft = { order?: Order; /** Filled in ahead for a new order. */ start?: Partial<Order> };
/** What is open on the Orders screen. Planner and others open these too. */
class OrdersScreen extends Model {
  search = ""; type: OrderType = "All"; closed = new Set<Stage>(["New", "Done"]);
  form: OrderDraft | null = null; labels: Order | null = null; removing: Order | null = null; boxes = false;
  /** A section to open and scroll to. */
  target: Stage | null = null;
  /** Goes up to put the cursor in the search box. */
  find = 0;
  /** The board opens at the bottom, where the most urgent work is. */
  opened = false;
  set(change: Partial<Pick<OrdersScreen, "search" | "type" | "closed" | "form" | "labels" | "removing" | "boxes" | "target" | "find" | "opened">>) { Object.assign(this, change); this.changed(); }
  show(order: Order) { this.set({ type: "All", search: customer(order) || order.id }); }
  jump(stage: Stage) { const closed = new Set(this.closed); closed.delete(stage); this.set({ closed, target: stage }); }
  clear() { this.set({ search: "", type: "All", closed: new Set<Stage>(["New", "Done"]), form: null, labels: null, removing: null, boxes: false, target: null, opened: false }); }
}
export const ordersScreen = new OrdersScreen();

/** Screens that keep something of the signed-in person add a way to forget it. */
const forgets: (() => void)[] = [() => board.clear(), () => numbers.clear(), () => photos.clear(), () => nav.clear(), () => unreadBoxes.seen()];
export const atSignOut = (forget: () => void) => { forgets.push(forget); };
store.onSignOut = () => forgets.forEach((forget) => forget());
store.onSignIn = () => { board.start(); void lookForBoxes(); };
