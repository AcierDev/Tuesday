// Who can sign in and what each person sees. Only admins get an answer from the site, and passwords are never kept here.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Button, C, Confirm, Field, Glass, GhostLines, H, hex, HRule, PageTitle, PillButton, PillSwitch, Press, Sheet, Spacer, T, Tiny, Toggle, V } from "./kit.tsx";
import { Model, useModel } from "./model.ts";
import { send } from "./native.ts";
import { atSignOut } from "./nav.ts";
import { store } from "./store.ts";

type Person = { id: string; name: string; username: string; role: string; areas: string[]; active: boolean };
type Area = { id: string; label: string; detail: string; employeeDefault: boolean };
const isAdmin = (person: Person) => person.role === "admin";

/** The website's own rules for accounts, so a form can say what's missing before it's sent. The website still decides. */
const RULES = { employee: 4, admin: 8, username: 2, pattern: /^[a-z0-9][a-z0-9._@+-]*$/ };
const leastFor = (admin: boolean) => (admin ? RULES.admin : RULES.employee);
const passwordProblem = (text: string, admin: boolean) => (text.length >= leastFor(admin) ? "" : admin ? `Admins need a password of at least ${RULES.admin} characters.` : `Use a password of at least ${RULES.employee} characters.`);
/** The first thing a new account still needs, or "" when it's ready. */
function problemOf(name: string, username: string, password: string, admin: boolean) {
  const login = username.trim().toLowerCase();
  return !name.trim() ? "Enter a name." : !login ? "Enter a username." : login.length < RULES.username ? `Use a username of at least ${RULES.username} characters.`
    : !RULES.pattern.test(login) ? "Usernames use letters, numbers, dots and dashes, with no spaces." : passwordProblem(password, admin);
}

const PATH = "/api/accounts", OFFLINE = "Couldn’t reach Everwood. Check your connection and try again.";
class PeopleDesk extends Model {
  people: Person[] | null = null;
  areas: Area[] = [];
  sitePassword = true;
  busy = false;
  failed = false;
  problem = "";
  done = "";
  adding = false;
  private visit = 0;
  set(change: Partial<Pick<PeopleDesk, "adding" | "problem" | "done">>) { Object.assign(this, change); this.changed(); }
  async load() {
    const visit = this.visit, { status, data } = await send<{ accounts: Person[]; settings: { sharedPassword: boolean }; areas?: Area[] }>(PATH);
    if (visit !== this.visit) return;
    this.failed = status !== 200 || !Array.isArray(data?.accounts);
    if (!this.failed) {
      this.people = data!.accounts.sort((a, b) => Number(isAdmin(b)) - Number(isAdmin(a)) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
      this.areas = data!.areas ?? [];
      this.sitePassword = data!.settings.sharedPassword;
    }
    this.changed();
  }
  isYou(person: Person) { return person.username === store.viewer?.username; }
  add(name: string, username: string, password: string, admin: boolean, areas: string[]) { return this.save(PATH, "POST", { name, username, password, role: admin ? "admin" : "employee", areas: areas.sort() }, `${name} can sign in now`); }
  change(person: Person, fields: Partial<Person>, text = "") { return this.save(`${PATH}/${person.id}`, "PATCH", fields, text); }
  remove(person: Person) { return this.save(`${PATH}/${person.id}`, "DELETE", undefined, `${person.name} was removed`); }
  allowSitePassword(on: boolean) { return this.save(PATH, "PATCH", { sharedPassword: on }, ""); }
  /** A new password ends that person's older sign-ins. Your own starts a new one right away, so you stay signed in here.
   *  Making someone an admin takes a new password, because an employee's can be shorter than an admin's. */
  async setPassword(person: Person, password: string, makeAdmin: boolean) {
    const you = this.isYou(person);
    if (!await this.save(`${PATH}/${person.id}`, "PATCH", makeAdmin ? { password, role: "admin" } : { password }, makeAdmin ? `${person.name} is an admin now` : `Password changed for ${person.name}`, !you)) return false;
    if (you) { const trouble = await store.signIn(person.username, password); if (trouble) this.set({ problem: trouble }); await this.load(); }
    return true;
  }
  /** True once the server has saved it. */
  private async save(path: string, method: string, json: unknown, text: string, reload = true) {
    if (this.busy) return false;
    this.busy = true; this.problem = this.done = ""; this.changed();
    const visit = this.visit, { ok, data } = await send<{ error?: string }>(path, { method, json });
    if (visit !== this.visit) return false;
    if (ok) this.done = text; else this.problem = data?.error ?? OFFLINE;
    if (reload) await this.load();
    this.busy = false; this.changed();
    return ok;
  }
  clear() { this.visit++; Object.assign(this, { people: null, areas: [], sitePassword: true, busy: false, failed: false, problem: "", done: "", adding: false }); this.changed(); }
}
const desk = new PeopleDesk();
atSignOut(() => desk.clear());

const WIDTH = 860, WARN = hex(0xffbf70), CAUTION = hex(0xfcd34d), BAD = hex(0xf87171), GHOSTS = [0, 1, 2];
export function PeopleView() {
  const { people, problem, done, failed, sitePassword, busy, adding } = useModel(desk);
  useEffect(() => void desk.load(), []);
  return <V grow bg={C.page}><H gap={14} pad={[11, 20]} bg={C.header} style={{ flex: "none", borderBottom: `1px solid ${hex(0x1f2937)}` }}><PageTitle>People and Access</PageTitle><T size={13} color={C.quiet} lines={1}>Changes apply within a few seconds.</T><Spacer />
    <PillButton name="Add Person" icon="person.badge.plus" primary disabled={!people} onClick={() => desk.set({ adding: true })} /></H>
    {(problem || done) && <T size={14} weight={500} color={problem ? WARN : C.good} style={{ flex: "none", padding: "9px 20px", background: hex(0x111827) }}>{problem || done}</T>}
    <V grow scroll pad={20}><V gap={14} maxW={WIDTH} style={{ width: "100%", margin: "0 auto", flex: "none" }}>{people ? <>{people.map((person) => <PersonCard key={person.id} person={person} />)}
      <Glass r={16} pad={18}><H gap={16} align="start"><V gap={3}><T size={15} weight={600}>Old site password</T><T size={13} color={sitePassword ? CAUTION : C.quiet}>{sitePassword ? "On. Anyone who has it still sees everything on the website except this page. Turn it off once everyone, and every shop screen, has an account." : "Off. Everyone signs in with their own username."}</T></V><Spacer />
        <span class="people-switch large"><Switch name="Old site password" on={sitePassword} disabled={busy} set={(on) => void desk.allowSitePassword(on)} /></span></H></Glass></>
      : failed ? <V gap={14} align="center" pad={[70, 0, 0, 0]}><T size={17} weight={600}>People couldn’t load</T><Button onClick={() => void desk.load()}>Try again</Button></V>
        : GHOSTS.map((one) => <Glass key={one} r={16} pad={18}><GhostLines rows={3} /></Glass>)}</V></V>
    {adding && <AddPerson />}</V>;
}
const Switch = ({ name, on, disabled, set }: { name: string; on: boolean; disabled?: boolean; set: (on: boolean) => void }) => <span aria-label={name} role="group"><Toggle on={on} disabled={disabled} onChange={set} /></span>;

/** Sending to customers stays a separate press, even with everything on. */
const SEND = "mac-send";
function ShowEverything({ on, disabled, set }: { on: string[]; disabled?: boolean; set: (areas: string[]) => void }) {
  const all = desk.areas.map((area) => area.id).filter((id) => id !== SEND), full = all.length > 0 && all.every((id) => on.includes(id));
  return <H gap={12}><T size={12.5} color={C.quiet}>{!full ? "Turn everything on, then switch off what they shouldn’t see." : on.includes(SEND) ? "Sees everything and can answer customers." : "Sees everything. Sending replies is a separate switch."}</T><Spacer /><Button disabled={disabled || full} onClick={() => set([...new Set([...on, ...all])].sort())}>Show everything</Button></H>;
}
const AccessList = ({ on, disabled, set }: { on: string[]; disabled?: boolean; set: (areas: string[]) => void }) => <div class="people-access">{desk.areas.map((area) => <H key={area.id} gap={10} align="start"><V gap={1}><T size={13.5} weight={500}>{area.label}</T><T size={12} color={C.quiet}>{area.detail}</T></V><Spacer />
  <span class="people-switch"><Switch name={area.label} on={on.includes(area.id)} disabled={disabled} set={(yes) => set(yes ? [...on, area.id].sort() : on.filter((one) => one !== area.id))} /></span></H>)}</div>;

function PersonCard({ person }: { person: Person }) {
  const [password, setPassword] = useState<string | null>(null), [promoting, setPromoting] = useState(false), [removing, setRemoving] = useState(false);
  const { busy } = desk, you = desk.isYou(person), admin = isAdmin(person), strict = admin || promoting, wrong = passwordProblem(password ?? "", strict);
  const action = (name: string, run: () => void, color?: string) => <Press class="people-action" style={{ color }} disabled={busy} onClick={run}>{name}</Press>;
  /** Opens the password box for one purpose, or closes it when it was open for that already. */
  const ask = (promote: boolean) => { setPassword(password === null || promoting !== promote ? "" : null); setPromoting(promote); };
  const save = async () => { if (password === null || wrong || busy) return; if (await desk.setPassword(person, password, promoting)) { setPassword(null); setPromoting(false); } };
  return <Glass r={16} pad={18} gap={13} style={{ opacity: person.active ? 1 : 0.75 }}>
    <H gap={8}><V gap={2}><H gap={7} align="baseline"><T size={15} weight={600} lines={1}>{person.name}</T>{you && <T size={12} color={C.quiet}>you</T>}</H><T size={12.5} color={person.active ? C.quiet : CAUTION} lines={1}>{person.username} · {admin ? "Admin" : "Employee"}{!person.active && " · Turned off, can’t sign in"}</T></V><Spacer />
      {action("New password", () => ask(false))}
      {!you && <>{admin ? action("Make employee", () => void desk.change(person, { role: "employee" })) : action("Make admin", () => ask(true))}{action(person.active ? "Turn off" : "Turn on", () => void desk.change(person, { active: !person.active }))}{action("Remove", () => setRemoving(true), BAD)}</>}</H>
    {password !== null && <H gap={8}><Field key={String(promoting)} type="password" label={`New password, ${leastFor(strict)} characters or more`} value={password} onInput={setPassword} onEnter={() => void save()} style={{ flex: "0 1 320px" }} />
      <Button disabled={!!wrong || busy} onClick={() => void save()}>{promoting ? "Make admin" : "Save"}</Button><T size={12.5} color={wrong ? WARN : C.quiet}>{wrong || "Other devices will need it."}</T></H>}
    <HRule />{admin ? <T size={13.5} color={C.quiet}>Sees everything and manages people.</T> : <><ShowEverything on={person.areas} disabled={busy} set={(areas) => void desk.change(person, { areas })} /><AccessList on={person.areas} disabled={busy} set={(areas) => void desk.change(person, { areas })} />{person.areas.some((id) => id.startsWith("mac-")) && <T size={12.5} color={C.quiet}>To see the Mac’s sections, their computer needs a code once. On your Mac, press Connect their computer here.</T>}</>}
    {removing && <Confirm title={`Remove ${person.name}?`} text="They’re signed out everywhere within a few seconds. This can’t be undone. To keep the account for later, use Turn off instead." action="Remove" danger onYes={() => void desk.remove(person)} onClose={() => setRemoving(false)} />}</Glass>;
}

const SHEET = { width: 720, height: 590 };
function AddPerson() {
  const { busy, problem } = useModel(desk), [name, setName] = useState(""), [username, setUsername] = useState(""), [password, setPassword] = useState(""), [admin, setAdmin] = useState(false), [areas, setAreas] = useState(() => desk.areas.filter((one) => one.employeeDefault).map((one) => one.id));
  const missing = problemOf(name, username, password, admin), close = () => desk.set({ adding: false }), field = (label: string, box: ComponentChildren) => <V grow gap={5}><T size={12.5} weight={500} color={C.muted}>{label}</T>{box}</V>;
  useEffect(() => desk.set({ problem: "" }), []);
  return <Sheet label="Add Person" w={SHEET.width} h={SHEET.height} pad={22} onClose={close}><V grow gap={15}><PageTitle>Add Person</PageTitle>
    <H gap={12}>{field("Name", <Field label="Name" placeholder="" focus value={name} onInput={setName} />)}{field("Username", <Field label="Username" placeholder="" value={username} onInput={setUsername} />)}{field("Password", <Field label="Password" type="password" placeholder={`${leastFor(admin)}+ characters`} value={password} onInput={setPassword} />)}</H>
    <H><PillSwitch options={[{ value: "employee", name: "Employee" }, { value: "admin", name: "Admin" }]} selected={admin ? "admin" : "employee"} pick={(one) => setAdmin(one === "admin")} /></H>
    {admin ? <T size={13.5} color={CAUTION}>Sees everything, including your messages on a Mac that has them, and manages people.</T> : <><ShowEverything on={areas} set={setAreas} /><Tiny>Can see</Tiny><AccessList on={areas} set={setAreas} /></>}<Spacer />
    <H gap={10}><T size={13} color={WARN}>{missing || problem}</T><Spacer /><Button cancel onClick={close}>Cancel</Button><Button main disabled={!!missing || busy} onClick={() => void desk.add(name.trim(), username.trim(), password, admin, areas).then((saved) => { if (saved) close(); })}>{admin ? "Add admin" : "Add employee"}</Button></H></V></Sheet>;
}
