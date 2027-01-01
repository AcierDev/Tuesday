// What Everwood Inbox on the Mac shares over the phone link for the desktop screens, and what it does when asked.
// Same sealed copy, key, labels ("item:", "file:", "command:", "result:") and rules as Thread and Desk.
// The Mac side is ../Mac/DeskLink.swift. Keep the two in step. An app that doesn't know a type ignores it.
//
// Dates are ISO 8601 text, "" when there is none. "day" fields are YYYY-MM-DD. Show times in Las Vegas time.
// Thread marks are Thread.id. Task ids and dashboard order ids are used as they are.

// ---------------------------------------------------------------- Items

/** Extra fields on Thread. Optional, because an older Mac app doesn't send them. */
export type ThreadExtras = {
  /** The customer's picture, at Etsy or Google. "" when there is none. Load it without any sign-in. */
  photo?: string;
  /** "" unless Akiva asked to wait. Shown under "On hold — Akiva asked to wait". Sending is refused. */
  held?: boolean; hold?: string;
  /** Not every reply can move between wordings. True when there is an older or a newer one. */
  older?: boolean; newer?: boolean;
  /** Ask Codex. "writing", "again" (connection dropped, trying once more) and "asking" (the Messages chat is looking up a missing fact, up to 10 minutes) are under way. */
  revising?: "" | "writing" | "again" | "asking";
  /** Why the last revision failed, and what was asked for, for Try again. */
  revisionProblem?: string; revisionRequest?: string;
  /** Where a reply on its way is. "check" shows It was sent / It wasn't sent. */
  step?: "" | "waiting" | "slow" | "sending" | "pressing" | "stopping" | "check" | "email";
  /** When it was shared with the team, or "". Compare with the newest message for "Shared, not up to date". */
  sharedAt?: string;
  /** True when the reply was changed from the saved draft, so Reset shows. */
  edited?: boolean;
  /** Files the Mac can no longer open. They show by name only. */
  missingFiles?: string[];
};
/** Extra fields on Desk. */
export type DeskExtras = { savedProblem?: string; /** False: private notes couldn't be read, so nothing can be saved. */ canSave?: boolean };

export type TaskPart = { title: string; done: boolean; /** https page or "" */ link: string };
export type TaskOption = { /** payroll and reply first show their words, editable. find and look ask Codex. done completes. */ act: "payroll" | "reply" | "find" | "look" | "done"; label: string; text: string };
export type TaskLookup = {
  key: string; act: "find" | "look"; text: string; found: boolean; /** Can be asked again. Shown in orange. */ failed: boolean;
  /** The line to show, already worded. */ status: string; result: string; url: string;
};
export type Task = {
  id: string; title: string; due: string; /** True: "No set time", and due means nothing. */ anytime: boolean;
  note: string; source: string; /** "May already be done" */ uncertain: boolean; link: string;
  /** The linked conversation, or "". */ thread: string; threadName: string;
  completed: boolean; /** When it was ignored, or "". */ ignored: string;
  parts: TaskPart[]; options: TaskOption[]; lookups: TaskLookup[];
  /** Handed to a chat. trouble is "" while it goes fine. */
  handoff: { chat: string; text: string; status: string; trouble: string } | null;
  /** Belongs under Acknowledged. */ aside: boolean;
  /** "Updated from “…”" with Undo. "" when there is nothing to undo. */ said: string;
  /** "Working on it…" */ busy: boolean; problem: string;
  apple: "" | "linked" | "pending" | "outdated";
};
export type DailyLine = { id: string; section: string; /** Markdown, bold only. */ text: string; done: boolean; ignored: boolean };
/** Groups, in order. Overdue: timed, due <= now. Today: later today. Any time. Daily list. Upcoming. Acknowledged: aside. Completed. Ignored. */
export type Tasks = {
  type: "tasks"; items: Task[];
  /** The newest finished ones are shared. This many more are only on the Mac. */ hiddenDone: number;
  readOnly: boolean; warning: string; macAlerts: boolean;
  daily: { shown: boolean; day: string; problem: string; lines: DailyLine[] };
  /** Ignored daily-list lines that may no longer be on today's list, newest first. */ ignoredLines: { text: string; at: string }[];
  /** null on a Mac without WhatsApp requests. */ whatsApp: { on: boolean; checked: string; problem: string } | null;
};

export type CustomField = "design" | "size" | "orientation" | "due" | "crew" | "notes" | "colors" | "price" | "decisions" | "questions";
export type CustomChange = { field: CustomField; name: string; /** True: changes the dashboard. False: only on this page. */ shared: boolean; before: string; after: string; why: string; /** For crew, notes and other long texts: lines removed and added. */ gone: string[]; added: string[] };
export type CustomTurn = { id: string; question: string; answer: string; at: string; changes: CustomChange[]; state: "none" | "offered" | "applied" | "undone" | "declined" };
/** A design file on the Mac. file is a mark for the file route, or "" when it can't be shown away from the Mac. */
export type CustomFile = { name: string; detail: string; kind: "image" | "pdf" | "other"; file: string };
/** One custom order. id is the dashboard's order id. Name, picture, stage, due date and crew lines come from the dashboard's own order. */
export type CustomOrder = {
  type: "custom"; id: string; /** Place in the list. */ at: number; customer: string; artwork: string;
  /** Custom design, Custom size, Special instructions */ reasons: string[]; /** Added by hand, so the menu says "Remove from this page". */ byHand: boolean;
  /** Web pictures linked from the order, the approved one first. */ pictures: string[];
  /** "Needs an answer", in order. task is a task id for the ones that open Tasks. */ needs: { text: string; source: string; task: string }[];
  /** How many of them came from the order check. Shown in the list. */ flags: number;
  /** In order. "" with needed shows "Not recorded". */ facts: { label: string; text: string; source: string; needed: boolean }[];
  crewLines: string[]; notes: string;
  paints: { source: string; colors: { name: string; detail: string; hex: string; note: string }[] } | null;
  files: CustomFile[];
  /** Checked summaries, then the conversations. verified false shows "Same name only". */
  summaries: { text: string; next: string }[]; threads: { thread: string; verified: boolean }[];
  turns: CustomTurn[]; /** Colors or price is missing, so "Fill in what's missing" shows. */ canFill: boolean;
  asking: boolean; problem: string;
};
/** What belongs to the page, not to one order. */
export type CustomDesk = { type: "custom-desk"; gathering: boolean; fileProblem: string; /** One question at a time, for all orders. */ asking: string; applying: boolean; /** Send this as text for "Fill in what's missing". */ fill: string };

export type Event = { id: string; at: string; title: string; detail: string; kind: string; /** "" when it isn't about a conversation on the link. */ thread: string };
/** Orders due and the shop shortcuts come from the dashboard and the app itself. */
export type Today = {
  type: "today"; /** The Daily summary card is open. It opens again by itself at 7 AM. */ summaryOpen: boolean;
  /** Needs your answer, most pressing first. */ open: string[]; urgent: number;
  /** Waiting on the customer, longest first. */ waiting: { thread: string; preview: string; at: string }[];
  /** The orange line above the cards, or "". */ trouble: string;
  /** Newest first, up to 150. Recent activity shows 4, leaving out repeats of the same title and conversation in one minute. */ events: Event[]; eventsProblem: string;
};

/** Status only, for the Mac. version is the Mac app's. No password, token or key is ever shared. */
export type Setup = {
  type: "setup"; version: string;
  gmail: { connected: boolean; busy: boolean; failed: boolean; unreachable: boolean; automatic: boolean; /** On, but nothing has worked for 10 minutes. */ stale?: boolean; status: string; lastCheck: string; lastTest: string; account: string; alias: string };
  /** New messages go to the Messages chat. */ chat: { on: boolean; problem: string };
  /** The twice-a-day look for missed messages. */ missed: { on: boolean; asking: boolean; times: string; last: string; added: number; problem: string;
    /** "Nothing missed", "2 messages added" or "Partial check · WoodForm not checked". Show it as is. Never work it out from added. */ result?: string;
    /** A place needs a sign-in. Offer "Reconnect", which sends missed.reconnect. */ reconnect?: boolean;
    /** Each place's last good check. last is "" when there is none yet. */ sources?: { name: string; last: string; note: string; stale: boolean }[] };
  /** What this Mac shows as notifications. Windows keeps its own. */ alerts: { messages: boolean; urgent: boolean; summary: boolean; login: boolean; problem: string };
  /** Replies on Etsy go out through ChatGPT on the Mac. False: open ChatGPT there. */ etsyReady: boolean;
};

export type DeskItem = Tasks | CustomOrder | CustomDesk | Today | Setup;

// ---------------------------------------------------------------- Commands
//
// Send each with { at }, like the phone's. The Mac writes the id down before it acts, never does an id twice, and answers once with
// { ok, message? }. message is ready to show. A command left open when the Mac app closed answers "closed before this finished".
// The item itself changes too, so the next read shows the result. Anything marked CONFIRM must only be sent from the sheet or press that shows
// exactly what will happen. at must be under 3 days old for those.
// title and text are what the person was looking at. If the Mac has something else by then, it refuses and says so.

export type DeskCommand =
  // Tasks
  /** Adds (a new UUID, uppercase) or edits. thread is a Thread.id or "". */
  | { type: "task.save"; task: string; new: boolean; title: string; due: string; anytime: boolean; thread: string }
  | { type: "task.done"; task: string; on: boolean }
  | { type: "task.part"; task: string; index: number; title: string; on: boolean }
  | { type: "task.snooze"; task: string; due: string }
  /** After holding the button for 2 seconds. on false puts it back. */
  | { type: "task.ignore"; task: string; on: boolean }
  /** CONFIRM. Never removes the Apple Reminders copy. */
  | { type: "task.delete"; task: string; title: string }
  /** Tell GPT. Answers when GPT has, up to 100 seconds. */
  | { type: "task.tell"; task: string; title: string; text: string }
  | { type: "task.undo"; task: string }
  /** Asks Codex to look, never to buy. 20 a day. act and text are the option's. */
  | { type: "task.look"; task: string; act: "find" | "look"; text: string }
  | { type: "task.forget"; task: string; key: string }
  /** CONFIRM. Sends these words to the Gusto Payroll chat. No [blanks] left. */
  | { type: "task.payroll"; task: string; title: string; text: string }
  | { type: "task.takeBack"; task: string }
  /** Answers { ok, recipient: list name, token }. Then CONFIRM with task.appleAdd. */
  | { type: "task.apple"; task: string }
  | { type: "task.appleAdd"; task: string; token: string }
  /** update: brings the Apple copy up to date. clear: "I checked Apple Reminders and found no copy". */
  | { type: "task.appleFix"; task: string; how: "update" | "clear" }
  | { type: "daily.done"; line: string; on: boolean }
  /** line is DailyLine.text without ** or an ignoredLines text. */
  | { type: "daily.ignore"; line: string; on: boolean }
  | { type: "daily.show"; on: boolean }
  | { type: "tasks.alerts"; on: boolean }
  | { type: "whatsapp.on"; on: boolean }
  // Custom orders
  /** Up to 1,000 characters. Answers when GPT has, up to 110 seconds. 60 a day. */
  | { type: "custom.ask"; order: string; text: string }
  /** CONFIRM. Only the picked fields. shared ones change the dashboard the crew sees. */
  | { type: "custom.apply"; order: string; turn: string; fields: CustomField[] }
  | { type: "custom.undo"; order: string; turn: string }
  | { type: "custom.decline"; order: string; turn: string }
  | { type: "custom.clear"; order: string }
  /** Adds an order to the page, or takes it off. */
  | { type: "custom.list"; order: string; on: boolean }
  /** Looks for saved files and facts again. Send with on false whenever the page opens (does nothing if it looked in the last 10 minutes), on true for "Check for new files". */
  | { type: "custom.gather"; on: boolean }
  // Today
  | { type: "today.summary"; on: boolean }
  // Conversations. updatedAt is the Thread's, as in the phone's commands.
  /** Ask Codex, keeping every wording. draft is what is in the box. Answers when the new wording is in place, or as soon as the Messages chat is asked. */
  | { type: "rewrite"; thread: string; updatedAt: string; request: string; draft: string }
  | { type: "rewrite.stop"; thread: string; updatedAt: string }
  /** Clears the red line of a failed revision. */
  | { type: "rewrite.forget"; thread: string; updatedAt: string }
  /** Older (-1) or newer (1) wording. draft keeps what was typed. */
  | { type: "version"; thread: string; updatedAt: string; by: -1 | 1; draft: string }
  /** Back to the saved draft and its files. */
  | { type: "reset"; thread: string; updatedAt: string }
  /** Uses the reply written before the customer's newest message. */
  | { type: "keep"; thread: string; updatedAt: string }
  /** CONFIRM. The person looked on Etsy. Only when step is "check". */
  | { type: "settle"; thread: string; sent: boolean }
  /** "Check sent mail" for state "pending". Only looks in Gmail. */
  | { type: "verify"; thread: string }
  /** CONFIRM. The whole team can read a shared conversation. Repeat to update it. */
  | { type: "share"; thread: string; updatedAt: string; on: boolean }
  // Saved replies
  | { type: "saved.add"; text: string }
  | { type: "saved.change"; id: string; title: string; text: string }
  | { type: "saved.remove"; id: string }
  // Mail setup
  | { type: "mail.check" }
  | { type: "mail.automatic"; on: boolean }
  | { type: "chat.on"; on: boolean }
  | { type: "missed.on"; on: boolean }
  | { type: "missed.check" }
  /** Opens the shop's sign-in page in ChatGPT on the Mac, where the owner signs in. */
  | { type: "missed.reconnect" }
  | { type: "alerts"; how: "messages" | "urgent" | "summary"; on: boolean };

// Already there and unchanged: pin, note, stop, draft, files, mark, revise, send, prepare, confirm. "stop" also cancels an email that Codex hasn't started.

// ---------------------------------------------------------------- Files
//
// Custom order pictures and PDFs use the same route and the same treatment as conversation files: a JPEG at most 1600 pixels a side, a PDF as its first
// 6 pages. One goes up each round, conversation files first, up to 300 for custom orders. Until it is up the route has nothing, so show the name.
// Not shared, name only: 3D and design-program files, anything over 60 MB, pages after the 6th, and the full-size originals.
