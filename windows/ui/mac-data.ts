// What only the Mac keeps, as it arrives scrambled through the phone link: tasks, custom orders, today's plan and how the mail checks are going.
import type { CustomDesk, CustomOrder, Setup, Task, Tasks, Today } from "./desk-types.ts";
import { Model } from "./model.ts";
import { store } from "./store.ts";

class MacData extends Model {
  tasks: Tasks | null = null; today: Today | null = null; setup: Setup | null = null; customDesk: CustomDesk | null = null; customs: CustomOrder[] = [];
  constructor() {
    super();
    store.subscribe(() => {
      this.tasks = store.shared("tasks")[0] ?? null; this.today = store.shared("today")[0] ?? null; this.setup = store.shared("setup")[0] ?? null;
      this.customDesk = store.shared("custom-desk")[0] ?? null; this.customs = store.shared("custom").sort((a, b) => a.at - b.at);
      this.changed();
    });
  }
  /** Connected, but the Mac app is from before it shared these. */
  get older() { return store.isAdmin && store.paired && store.loaded && !this.tasks; }
  get openTasks(): Task[] { return this.tasks?.items.filter((one) => !one.completed && !one.ignored && !one.aside) ?? []; }
  get dailyLeft() { const { tasks } = this; return tasks?.daily.shown ? tasks.daily.lines.filter((one) => !one.done && !one.ignored) : []; }
  /** Timed tasks that are due by now. */
  get tasksDue() { return this.openTasks.filter((one) => !one.anytime && Date.parse(one.due) <= Date.now()).length; }
  get tasksOpen() { return this.openTasks.length + this.dailyLeft.length; }
  get customCount() { return this.customs.length; }
  tasksOf(thread: string) { return this.openTasks.filter((one) => one.thread === thread); }
  /** The line at the bottom of the sidebar, and whether all is well. */
  status(): [string, boolean] { const [text, good] = this.state(); return [store.words(text), good]; }
  private state(): [string, boolean] {
    if (!store.paired || store.unpaired) return ["Not connected to your Mac", false];
    if (store.offline) return ["You’re offline", false];
    if (store.loaded && !store.macAwake) return ["Your Mac is asleep", false];
    const gmail = this.setup?.gmail;
    if (!gmail) return store.desk?.gmail === false ? ["Gmail disconnected", false] : ["Connected to your Mac", true];
    return !gmail.connected ? ["Gmail disconnected", false] : gmail.failed ? [gmail.unreachable ? "Can’t reach Gmail" : "Mail check failed", false] : [gmail.busy ? "Checking mail…" : gmail.stale ? "Mail check overdue" : gmail.automatic ? "Auto-check on" : "Manual checks", !gmail.stale];
  }
}
export const mac = new MacData();
