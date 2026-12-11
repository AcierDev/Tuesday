"use client";

import { ArrowUpRight, CheckCircle2, CircleHelp, RefreshCw, Store } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import type { MessageQueue } from "../api/messages/validation";

const groups = [
  { key: "needs", label: "Needs Akiva", icon: CircleHelp, color: "text-amber-300" },
  { key: "ready", label: "Ready to send", icon: CheckCircle2, color: "text-emerald-300" },
  { key: "etsy", label: "Etsy · manual review", icon: Store, color: "text-orange-300" },
] as const;

function age(date: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(date)) / 60000));
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / 1440)}d`;
}

// eslint-disable-next-line import/no-default-export -- Next.js page entry point
export default function Messages() {
  const [queue, setQueue] = useState<MessageQueue | null>(null);
  const [sync, setSync] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const pending = useRef(false);

  const refresh = useCallback(async (body?: string) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/messages", body === undefined
        ? { cache: "no-store" }
        : { method: "PUT", headers: { "Content-Type": "application/json" }, body });
      const data = await response.json() as MessageQueue | { error: string };
      if ("error" in data) throw new Error(data.error);
      if (!response.ok || !Array.isArray(data.items)) throw new Error("Refresh failed.");
      setQueue(data);
      if (body !== undefined) setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connection failed.");
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }, []);

  useEffect(() => {
    setSync(new URLSearchParams(location.search).get("sync") === "1");
    const reload = () => { if (!document.hidden) void refresh(); };
    reload();
    document.addEventListener("visibilitychange", reload);
    const timer = window.setInterval(reload, 60000);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", reload);
    };
  }, [refresh]);

  const checked = queue?.checkedAt;
  let fallback = busy ? "Loading…" : "No check available";
  if (queue) fallback = "Waiting for the first check";
  const stale = checked && Date.now() - Date.parse(checked) > 150 * 60000;
  return (
    <div className="mx-auto max-w-3xl px-5 pb-32 pt-20 sm:px-10 lg:pt-12">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Messages</h1>
          <p className="mt-1 text-sm text-gray-400">
            {checked ? `Checked ${new Date(checked).toLocaleString("en-US", {
              timeZone: "America/Los_Angeles", month: "short", day: "numeric",
              hour: "numeric", minute: "2-digit", timeZoneName: "short",
            })}` : fallback}
          </p>
        </div>
        <button type="button" aria-label="Reload saved list" className="rounded-full border border-white/15 p-3 hover:bg-white/10" disabled={busy}
          onClick={() => void refresh()}>
          <RefreshCw className={busy ? "animate-spin" : ""} size={17} />
        </button>
      </header>
      {sync ? <form className="mt-5" onSubmit={event => {
        event.preventDefault();
        void refresh(String(new FormData(event.currentTarget).get("snapshot")));
      }}>
        <textarea disabled={busy} required aria-label="Queue JSON" className="w-full rounded-lg bg-gray-800 p-3" name="snapshot"
          placeholder="Queue JSON" onChange={() => setSaved(false)} />
        <button type="submit" className="rounded-lg bg-sky-800 px-4 py-2" disabled={busy || saved}>
          {saved ? "Saved" : "Save queue"}
        </button>
      </form> : null}
      {error ? <p className="mt-4 text-rose-300" role="alert">{error}</p> : null}
      {stale ? <p className="mt-4 text-amber-300">Check overdue · showing the last saved list.</p> : null}
      {checked && queue.items.length === 0 ? <p className="my-10 text-gray-300">All caught up at the last check.</p> : null}
      {groups.map(({ key, label, icon: Icon, color }) => {
        const rows = queue?.items.filter(item => item.status === key)
          .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
        if (!rows?.length) return null;
        return <section key={key} className="mt-8">
          <h2 className={`mb-3 flex items-center gap-2 text-sm font-semibold ${color}`}>
            <Icon size={17} />{label}<span className="ml-auto tabular-nums">{rows.length}</span>
          </h2>
          <div className="divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-gray-800/70">
            {rows.map(item => <a key={item.url} className="flex items-center gap-3 px-4 py-3 hover:bg-white/5" href={item.url} rel="noreferrer"
              target="_blank">
              <div className="min-w-0 flex-1 break-words">
                <div className="font-medium">{item.name}</div>
                <div className="text-sm text-gray-300">{item.subject}</div>
              </div>
              <time className="text-sm text-gray-400" dateTime={item.receivedAt}>{age(item.receivedAt)}</time>
              <ArrowUpRight className="text-gray-400" size={16} />
            </a>)}
          </div>
        </section>;
      })}
      <p className="mt-7 text-xs leading-5 text-gray-400">Checks every 2 hours · Open a conversation in Gmail to review and send.</p>
    </div>
  );
}
