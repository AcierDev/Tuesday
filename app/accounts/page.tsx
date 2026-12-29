"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Loader2, UserPlus } from "lucide-react";

import { showErrorToast, showToast } from "@/components/ui/app-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { AREAS, EMPLOYEE_DEFAULT_AREAS, EVERYTHING, type Area } from "@/lib/accounts/access-map";
import type { AccountSummary } from "@/lib/accounts/admin";
import { ACCOUNT_LIMITS } from "@/lib/accounts/config";
import { useViewerStore } from "@/stores/useViewerStore";

const ACCOUNTS_URL = "/api/accounts";
const CARD = "rounded-2xl border border-gray-800 bg-gray-950/60 p-5";

async function send<T>(url: string, method: string, body?: unknown): Promise<T> {
  const response = await fetch(url, { method, cache: "no-store",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? "Something went wrong. Try again.");
  return result as T;
}
const explain = (error: unknown) => showErrorToast(error instanceof Error ? error.message : "Something went wrong. Try again.");

function AccessSwitches({ areas, disabled, onChange, idPrefix }: {
  areas: Area[]; disabled?: boolean; onChange: (areas: Area[]) => void; idPrefix: string;
}) {
  const all = EVERYTHING.every((area) => areas.includes(area));
  return (
    <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
      <div className="flex items-center justify-between gap-3 border-b border-gray-800 pb-3 sm:col-span-2">
        <span className="text-sm text-gray-400">{all ? areas.includes("mac-send") ? "Sees everything and can answer customers." : "Sees everything. Sending replies is a separate switch." : "Start with everything, then turn off what they shouldn't see."}</span>
        <Button type="button" size="sm" variant="outline" disabled={disabled || all} onClick={() => onChange([...new Set([...areas, ...EVERYTHING])])}>Show everything</Button>
      </div>
      {AREAS.map((area) => {
        const id = `${idPrefix}-${area.id}`;
        return (
          <div key={area.id} className="flex items-start justify-between gap-3">
            <label htmlFor={id} className="min-w-0">
              <span className="block text-sm font-medium">{area.label}</span>
              <span className="block text-xs text-gray-400">{area.detail}</span>
            </label>
            <Switch id={id} disabled={disabled} checked={areas.includes(area.id)}
              onCheckedChange={(on) => onChange(on ? [...areas, area.id] : areas.filter((other) => other !== area.id))} />
          </div>
        );
      })}
    </div>
  );
}

function AddPerson({ onAdded, onCancel }: { onAdded: () => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [areas, setAreas] = useState<Area[]>(EMPLOYEE_DEFAULT_AREAS);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await send(ACCOUNTS_URL, "POST", { name, username, password, areas });
      showToast({ message: `${name.trim()} can sign in now` });
      onAdded();
    } catch (error) {
      explain(error);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={CARD}>
      <div className="grid gap-4 sm:grid-cols-3">
        <div><Label htmlFor="new-name">Name</Label>
          <Input id="new-name" autoFocus required maxLength={ACCOUNT_LIMITS.maxNameLength} value={name} onChange={(event) => setName(event.target.value)} /></div>
        <div><Label htmlFor="new-username">Username</Label>
          <Input id="new-username" required autoComplete="off" autoCapitalize="none" value={username} onChange={(event) => setUsername(event.target.value)} /></div>
        <div><Label htmlFor="new-password">Password</Label>
          <Input id="new-password" type="password" required autoComplete="new-password" minLength={ACCOUNT_LIMITS.minPasswordLength.employee}
            placeholder={`${ACCOUNT_LIMITS.minPasswordLength.employee} characters or more`} value={password} onChange={(event) => setPassword(event.target.value)} /></div>
      </div>
      <h3 className="mb-3 mt-5 text-xs font-semibold uppercase tracking-wide text-gray-400">Can see</h3>
      <AccessSwitches idPrefix="new" areas={areas} onChange={setAreas} />
      <div className="mt-5 flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={busy}>Add employee</Button>
      </div>
    </form>
  );
}

function Person({ account, isYou, onChanged }: { account: AccountSummary; isYou: boolean; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState<string | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const url = `${ACCOUNTS_URL}/${account.id}`;
  const isAdmin = account.role === "admin";

  const run = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await work();
      if (done) showToast({ message: done });
      await onChanged();
      return true;
    } catch (error) {
      explain(error);
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`${CARD} ${account.active ? "" : "opacity-70"}`} aria-label={account.name}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">{account.name}{isYou && <span className="ml-2 text-xs font-normal text-gray-400">you</span>}</h2>
          <p className="text-xs text-gray-400">{account.username} · {isAdmin ? "Admin" : "Employee"}{account.active ? "" : " · Paused, can't sign in"}</p>
        </div>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setPassword(password === null ? "" : null)}>New password</Button>
          {!isYou && <>
            <Button size="sm" variant="ghost" disabled={busy}
              onClick={() => void run(() => send(url, "PATCH", { role: isAdmin ? "employee" : "admin" }))}>
              {isAdmin ? "Make employee" : "Make admin"}</Button>
            <Button size="sm" variant="ghost" disabled={busy}
              onClick={() => void run(() => send(url, "PATCH", { active: !account.active }))}>{account.active ? "Pause" : "Resume"}</Button>
            <Button size="sm" variant={confirmingRemove ? "destructive" : "ghost"} disabled={busy} onBlur={() => setConfirmingRemove(false)}
              onClick={() => confirmingRemove ? void run(() => send(url, "DELETE"), `${account.name} was removed`) : setConfirmingRemove(true)}>
              {confirmingRemove ? "Remove for good" : "Remove"}</Button>
          </>}
        </div>
      </div>

      {password !== null && (
        <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={async (event) => {
          event.preventDefault();
          if (await run(() => send(url, "PATCH", { password }), "Password changed. Older sign-ins no longer work.")) setPassword(null);
        }}>
          <div className="min-w-56"><Label htmlFor={`${account.id}-password`}>New password</Label>
            <Input id={`${account.id}-password`} type="password" autoFocus required autoComplete="new-password"
              minLength={ACCOUNT_LIMITS.minPasswordLength[account.role]}
              placeholder={`${ACCOUNT_LIMITS.minPasswordLength[account.role]} characters or more`} value={password} onChange={(event) => setPassword(event.target.value)} /></div>
          <Button type="submit" disabled={busy}>Save</Button>
        </form>
      )}

      <div className="mt-4 border-t border-gray-800 pt-4">
        {isAdmin ? <p className="text-sm text-gray-400">Sees everything and manages people.</p>
          : <AccessSwitches idPrefix={account.id} areas={account.areas} disabled={busy}
              onChange={(areas) => void run(() => send(url, "PATCH", { areas }))} />}
      </div>
    </section>
  );
}

export default function AccountsPage() {
  const viewer = useViewerStore((state) => state.viewer);
  const [accounts, setAccounts] = useState<AccountSummary[] | null>(null);
  const [sharedPassword, setSharedPassword] = useState(true);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await send<{ accounts: AccountSummary[]; settings: { sharedPassword: boolean } }>(ACCOUNTS_URL, "GET");
      setAccounts(result.accounts);
      setSharedPassword(result.settings.sharedPassword);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const changeShared = async (on: boolean) => {
    setSharedPassword(on);
    try {
      await send(ACCOUNTS_URL, "PATCH", { sharedPassword: on });
    } catch (error) {
      setSharedPassword(!on);
      explain(error);
    }
  };

  const you = viewer?.kind === "account" ? viewer.id : null;
  const ordered = [...(accounts ?? [])].sort((left, right) =>
    Number(right.role === "admin") - Number(left.role === "admin") || left.name.localeCompare(right.name));

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-8">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">People and access</h1>
          <p className="text-sm text-gray-400">Changes apply within a few seconds.</p>
        </div>
        {!adding && <Button onClick={() => setAdding(true)}><UserPlus className="mr-2 h-4 w-4" />Add employee</Button>}
      </header>

      {adding && <AddPerson onCancel={() => setAdding(false)} onAdded={() => { setAdding(false); void load(); }} />}
      {failed && <p role="alert" className="text-sm text-red-400">Could not load people. <button type="button" className="underline" onClick={() => void load()}>Try again</button></p>}
      {!accounts && !failed && <Loader2 className="mx-auto h-6 w-6 animate-spin text-gray-500" aria-label="Loading" />}
      {ordered.map((account) => <Person key={account.id} account={account} isYou={account.id === you} onChanged={load} />)}

      {accounts && (
        <section className={`${CARD} flex items-start justify-between gap-4`}>
          <label htmlFor="shared-password">
            <span className="block font-medium">Old site password</span>
            <span className={`block text-sm ${sharedPassword ? "text-amber-300" : "text-gray-400"}`}>
              {sharedPassword
                ? "On. Anyone who has it still sees everything except this page. Turn it off once everyone, and every shop screen, has an account."
                : "Off. Everyone signs in with their own username."}
            </span>
          </label>
          <Switch id="shared-password" checked={sharedPassword} onCheckedChange={(on) => void changeShared(on)} />
        </section>
      )}
    </div>
  );
}
