// What each account may open. Safe to import in the browser: no secrets here.
// Anything not listed below is admin-only, so a new page or API stays private
// until someone adds it to a rule.

import { NO_ACCESS_PATH } from "../app-boot";

export const AREAS = [
  { id: "orders", label: "Orders", detail: "See, add and edit orders", employeeDefault: true, home: "/orders" },
  { id: "shipping", label: "Shipping labels", detail: "View, upload and print labels, quick labels", employeeDefault: true, home: "/quick-label" },
  { id: "request-labels", label: "Buy label button", detail: "Asks your Shipping chat to buy a label, with instructions", employeeDefault: true, home: null },
  { id: "request-boxes", label: "Request boxes button", detail: "Asks your Box Making chat for boxes, which waits for your OK", employeeDefault: true, home: null },
  { id: "planner", label: "Planner", detail: "Weekly production plan", employeeDefault: true, home: "/production-planning" },
  { id: "calendar", label: "Company calendar", detail: "Closures and calendar notes", employeeDefault: true, home: "/calendar" },
  { id: "tools", label: "Shop tools", detail: "Print sheets, setup utility, calculator", employeeDefault: true, home: "/print" },
  { id: "shared", label: "Shared conversations", detail: "Only conversations an admin has shared", employeeDefault: true, home: "/shared" },
  { id: "stats", label: "Statistics", detail: "Reports, records and the morning briefing", employeeDefault: false, home: "/stats" },
  { id: "messages", label: "Messages queue", detail: "The full customer message queue", employeeDefault: false, home: "/messages" },
  { id: "ask", label: "Ask Dashboard", detail: "Searches all orders and customer messages", employeeDefault: false, home: null },
  { id: "deleted", label: "Deleted orders page", detail: "Look up and restore deleted orders", employeeDefault: false, home: "/deleted" },
  { id: "buy-labels", label: "Buy and cancel labels directly", detail: "Buys with FedEx without the Shipping chat", employeeDefault: false, home: null },
  { id: "settings", label: "Shipping and Etsy settings", detail: "Changes settings for everyone", employeeDefault: false, home: "/settings" },
  { id: "mac-today", label: "Today", detail: "In the Windows app, from your Mac", employeeDefault: false, home: null },
  { id: "mac-inbox", label: "Inbox", detail: "In the Windows app: customer messages, your private notes and draft replies", employeeDefault: false, home: null },
  { id: "mac-tasks", label: "Tasks", detail: "In the Windows app: your task list", employeeDefault: false, home: null },
  { id: "mac-custom", label: "Custom orders", detail: "In the Windows app: custom order details and files", employeeDefault: false, home: null },
  { id: "mac-send", label: "Send replies", detail: "In the Windows app: send replies to customers as the shop. Needs Inbox", employeeDefault: false, home: null },
] as const;

/** What the owner's Mac shares, one copy per employee, holding only what is on. */
export const MAC_AREAS = ["mac-today", "mac-inbox", "mac-tasks", "mac-custom", "mac-send"] as const satisfies readonly (typeof AREAS)[number]["id"][];

export type Area = (typeof AREAS)[number]["id"];
export type Role = "admin" | "employee";
export type Viewer =
  /** Signed in with the site password, before or alongside accounts. */
  | { kind: "shared" }
  | { kind: "account"; id: string; name: string; username: string; role: Role; areas: Area[] };

export { NO_ACCESS_PATH };
export const ACCOUNTS_PATH = "/accounts";
export const EMPLOYEE_DEFAULT_AREAS: Area[] = AREAS.filter((area) => area.employeeDefault).map((area) => area.id);

const AREA_IDS = new Set<string>(AREAS.map((area) => area.id));
export const isArea = (value: unknown): value is Area => typeof value === "string" && AREA_IDS.has(value);

type Allowed = readonly Area[] | "anyone";
type Rule = { path: string; exact?: boolean; methods?: readonly string[]; allow: Allowed };

const READ = ["GET", "HEAD", "OPTIONS"] as const;

// Each rule is one way in: a request passes when any rule that matches it allows
// one of the account's areas.
const RULES: readonly Rule[] = [
  { path: "/api/me", exact: true, allow: "anyone" },
  { path: NO_ACCESS_PATH, exact: true, allow: "anyone" },
  { path: "/api/client-errors", exact: true, methods: ["POST"], allow: "anyone" },
  { path: "/images", allow: "anyone" },
  { path: "/icons", allow: "anyone" },
  { path: "/pdf", allow: "anyone" },
  { path: "/data", allow: "anyone" },

  { path: "/orders", exact: true, allow: ["orders"] },
  { path: "/api/items", allow: ["orders"] },
  { path: "/api/items", methods: READ, allow: ["planner"] },
  { path: "/api/notifications", exact: true, allow: ["orders"] },
  { path: "/api/activities", exact: true, allow: ["orders", "stats"] },
  { path: "/api/buyer-photos", exact: true, methods: READ, allow: ["orders"] },
  { path: "/api/order-tracking", exact: true, allow: ["orders", "shipping"] },
  { path: "/api/tracking/changes", exact: true, allow: ["orders", "shipping"] },
  { path: "/api/settings/shipping", exact: true, methods: READ, allow: ["orders", "shipping", "settings"] },
  { path: "/api/settings/shipping", exact: true, allow: ["settings"] },
  // The orders page also records each day's snapshot.
  { path: "/api/backlog-snapshots", exact: true, allow: ["orders", "stats"] },
  { path: "/api/debt-snapshots", exact: true, allow: ["orders", "stats"] },
  { path: "/api/stats/glued", exact: true, methods: READ, allow: ["orders", "planner", "stats"] },

  { path: "/production-planning", exact: true, allow: ["planner"] },
  { path: "/api/production-planning", allow: ["planner"] },
  { path: "/api/weekly-schedules", methods: READ, allow: ["planner", "orders"] },
  { path: "/api/weekly-schedules/reconcile-overdue", exact: true, allow: ["planner", "orders"] },
  { path: "/api/weekly-schedules", allow: ["planner"] },

  { path: "/calendar", allow: ["calendar"] },
  { path: "/api/calendar", methods: READ, allow: ["calendar", "planner"] },
  { path: "/api/calendar", allow: ["calendar"] },

  { path: "/api/label-requests", allow: ["request-labels"] },
  { path: "/api/box-requests", allow: ["request-boxes"] },
  // The corner tag is on every signed-in page.
  { path: "/api/shipping/fedex-pickup-status", exact: true, methods: READ, allow: "anyone" },
  { path: "/api/shipping/label-purchases", exact: true, allow: ["shipping"] },
  { path: "/label-report", exact: true, allow: ["shipping"] },
  { path: "/api/shipping/fedex", allow: ["buy-labels"] },
  { path: "/api/shipping/labels", methods: READ, allow: ["orders", "shipping"] },
  { path: "/api/shipping/labels", allow: ["shipping"] },
  { path: "/api/shipping/pdf", methods: READ, allow: ["orders", "shipping"] },
  { path: "/api/shipping/pdf", allow: ["shipping"] },
  { path: "/api/shipping/pdfs", methods: READ, allow: ["orders", "shipping"] },
  { path: "/api/shipping/pdfs", allow: ["shipping"] },
  { path: "/api/shipping/tracker", allow: ["orders", "shipping"] },
  { path: "/api/shipping/extract-tracking", exact: true, allow: ["shipping"] },
  { path: "/api/shipping/upload-label", exact: true, allow: ["shipping"] },
  { path: "/api/quick-labels", exact: true, allow: ["shipping"] },
  { path: "/quick-label", exact: true, allow: ["shipping"] },

  { path: "/print", exact: true, allow: ["tools"] },
  { path: "/setup-utility", exact: true, allow: ["tools"] },
  { path: "/calculator", exact: true, allow: ["tools"] },

  { path: "/shared", exact: true, allow: ["shared"] },
  { path: "/api/shared-conversations", methods: READ, allow: ["shared"] },

  { path: "/stats", allow: ["stats"] },
  { path: "/api/stats", allow: ["stats"] },
  { path: "/api/reporting", allow: ["stats"] },
  { path: "/messages", exact: true, allow: ["messages"] },
  { path: "/api/messages", allow: ["messages"] },
  { path: "/api/ask-tuesday", allow: ["ask"] },
  { path: "/deleted", exact: true, allow: ["deleted"] },
  { path: "/api/etsy", allow: ["settings"] },
  { path: "/settings", exact: true, allow: ["settings"] },

  // An employee's own sealed copy. What the Mac itself calls stays admin-only.
  { path: "/api/phone-link", exact: true, methods: READ, allow: MAC_AREAS },
  { path: "/api/phone-link/news", exact: true, methods: READ, allow: MAC_AREAS },
  { path: "/api/phone-link/files", methods: READ, allow: MAC_AREAS },
  { path: "/api/phone-link/commands", allow: MAC_AREAS },
  { path: "/api/phone-link/device", exact: true, allow: MAC_AREAS },
];

// Never the site password: these need a named person. Employees still need a rule above.
const NAMED_PERSON_RULES: readonly Pick<Rule, "path" | "methods">[] = [
  { path: ACCOUNTS_PATH },
  { path: "/api/accounts" },
  { path: "/api/label-requests" },
  { path: "/api/box-requests" },
  { path: "/api/phone-link" },
  { path: "/api/shared-conversations", methods: ["POST", "PUT", "PATCH", "DELETE"] },
];

function matches(rule: Pick<Rule, "path" | "exact" | "methods">, method: string, path: string): boolean {
  if (rule.methods && !rule.methods.includes(method)) return false;
  return path === rule.path || (!rule.exact && path.startsWith(`${rule.path}/`));
}

/** Decodes the path the way the router does; null when it can't be trusted. */
function cleanPath(path: string): string | null {
  try {
    const decoded = decodeURIComponent(path);
    if (decoded.includes("\\") || decoded.includes("//") || decoded.split("/").includes("..")) return null;
    return decoded.length > 1 && decoded.endsWith("/") ? decoded.slice(0, -1) : decoded;
  } catch {
    return null;
  }
}

export function canOpen(viewer: Viewer, rawPath: string, method = "GET"): boolean {
  if (viewer.kind === "account" && viewer.role === "admin") return true;
  const path = cleanPath(rawPath);
  if (viewer.kind === "shared") {
    return path !== null && !NAMED_PERSON_RULES.some((rule) => matches(rule, method, path));
  }
  if (path === null) return false;
  const areas = new Set<Area>(viewer.areas);
  return RULES.some((rule) => matches(rule, method, path)
    && (rule.allow === "anyone" || rule.allow.some((area) => areas.has(area))));
}

export function hasArea(viewer: Viewer | null, area: Area): boolean {
  if (!viewer) return false;
  return viewer.kind === "shared" || viewer.role === "admin" || viewer.areas.includes(area);
}

/** What of the Mac this person may see and do. Sending means nothing without the inbox, and never gives a copy by itself. */
export const macAreas = (areas: readonly Area[]): Area[] => MAC_AREAS.filter((area) => areas.includes(area) && (area !== "mac-send" || areas.includes("mac-inbox")));
/** "Show everything" leaves sending to customers for its own press. */
export const EVERYTHING: Area[] = AREAS.map((area) => area.id).filter((id) => id !== "mac-send");
/** Admins read their own Mac's full copy, employees one with only what is on for them. */
export const readsMac = (viewer: Viewer | null): boolean => isAdmin(viewer) || (viewer?.kind === "account" && macAreas(viewer.areas).length > 0);

export const isAdmin = (viewer: Viewer | null): boolean => viewer?.kind === "account" && viewer.role === "admin";

/** Where a person lands after signing in. */
export function homePath(viewer: Viewer): string {
  return AREAS.find((area) => area.home && hasArea(viewer, area.id))?.home ?? NO_ACCESS_PATH;
}
