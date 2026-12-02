"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, History, Pencil } from "lucide-react";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { companyCalendar } from "@/lib/company-calendar";
import type { CalendarNote } from "@/lib/company-calendar-entries";
import { calendarControl, calendarInstant, calendarPrimary, calendarSpan } from "./calendar-format";
import { cn } from "@/utils/functions";

const entriesUrl = "/api/calendar/entries";
const field = "block min-h-10 w-full rounded-lg border border-white/15 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400";
const modal = "max-h-[calc(100dvh-2rem)] w-[calc(100%-1.25rem)] overflow-y-auto rounded-2xl border-white/15 bg-slate-950";
const actionLabels = { created: "Added", updated: "Edited", canceled: "Canceled", restored: "Restored" };
const kindLabel = (kind: CalendarNote["kind"]) => kind === "vacation" ? "Vacation" : "Note";

async function calendarNotesRequest<Result>(suffix = "", options?: RequestInit): Promise<Result> {
  const response = await fetch(entriesUrl + suffix, { cache: "no-store", ...options });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new Error(data?.error ?? "Calendar entries are temporarily unavailable.");
  }
  return data as Result;
}

export function useCalendarNotes() {
  const [notes, setNotes] = useState<CalendarNote[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const mergeNotes = useCallback((incoming: CalendarNote[]) => {
    setNotes((prior) => {
      const byId = new Map(prior.map((entry) => [entry.id, entry]));
      for (const entry of incoming) {
        if ((byId.get(entry.id)?.version ?? 0) <= entry.version) byId.set(entry.id, entry);
      }
      return [...byId.values()].sort((a, b) =>
        a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title));
    });
  }, []);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    setStatus("loading");
    try {
      const data = await calendarNotesRequest<{ entries: CalendarNote[] }>("", { signal });
      if (signal?.aborted) return;
      mergeNotes(data.entries);
      setStatus("ready");
    } catch {
      if (!signal?.aborted) setStatus("error");
    }
  }, [mergeNotes]);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    const onFocus = () => { void refresh(controller.signal); };
    window.addEventListener("focus", onFocus);
    return () => {
      controller.abort();
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  return {
    notes, status, refresh, saveNote: (note: CalendarNote) => mergeNotes([note]),
  };
}

export type CalendarEditorState =
  | { mode: "create"; date: string }
  | { mode: "update" | "cancel" | "restore"; note: CalendarNote };

export function CalendarEntryEditor({ edit, author, onClose, onSaved, onConflict }: {
  edit: CalendarEditorState;
  author: string;
  onClose: () => void;
  onSaved: (note: CalendarNote) => void;
  onConflict: () => void;
}) {
  const note = edit.mode === "create" ? undefined : edit.note;
  const initialDate = edit.mode === "create" ? edit.date : edit.note.startDate;
  const [draft, setDraft] = useState({
    kind: note?.kind ?? "vacation", title: note?.title ?? "", notes: note?.notes ?? "",
    startDate: initialDate, endDate: note?.endDate ?? initialDate, author,
  });
  const [requestId] = useState(() => crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const statusOnly = edit.mode === "cancel" || edit.mode === "restore";
  const verb = { create: "Add entry", update: "Save changes", cancel: "Cancel entry", restore: "Restore entry" }[edit.mode];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    setSaving(true);
    const clean = { ...draft, author: draft.author.trim(), title: draft.title.trim(), notes: draft.notes.trim() };
    const body = note
      ? { ...(statusOnly ? { author: clean.author } : clean), id: note.id, version: note.version, action: edit.mode }
      : { ...clean, id: requestId };
    try {
      const response = await fetch(entriesUrl, {
        method: note ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.entry) {
        if (response.status === 409) {
          setConflict(true);
          onConflict();
        }
        throw new Error(result?.error ?? "Unable to save this calendar entry.");
      }
      onSaved(result.entry);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save this calendar entry.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className={modal}>
        <DialogHeader>
          <DialogTitle>{edit.mode === "update" ? "Edit entry" : verb}</DialogTitle>
          <DialogDescription>
            {statusOnly ? `${note?.title} · ${edit.mode === "cancel" ? "Canceled entries stay in history." : "The entry will appear on the calendar again."}`
              : "Add a vacation or share something the team should know."}
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-3" onSubmit={submit}>
          {!statusOnly && (
            <>
              <div className="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
                <label className="space-y-1.5 text-sm">
                  <span className="font-medium">Type</span>
                  <select className={field} value={draft.kind}
                    onChange={(event) => setDraft({ ...draft, kind: event.target.value as CalendarNote["kind"] })}>
                    <option value="vacation">Vacation</option>
                    <option value="note">Company note</option>
                  </select>
                </label>
                <label className="space-y-1.5 text-sm">
                  <span className="font-medium">Title</span>
                  <input className={field} required maxLength={120} value={draft.title}
                    placeholder={draft.kind === "vacation" ? "e.g. Sam on vacation" : "e.g. Shop maintenance"}
                    onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
                </label>
              </div>
              <div className="grid min-w-0 grid-cols-1 gap-3 min-[380px]:grid-cols-2">
                <label className="min-w-0 space-y-1.5 text-sm">
                  <span className="font-medium">Start date</span>
                  <input className={field} type="date" required min={companyCalendar.start} max={companyCalendar.end}
                    value={draft.startDate} onChange={(event) => {
                      const startDate = event.target.value;
                      setDraft({ ...draft, startDate, endDate: draft.endDate < startDate ? startDate : draft.endDate });
                    }} />
                </label>
                <label className="min-w-0 space-y-1.5 text-sm">
                  <span className="font-medium">End date</span>
                  <input className={field} type="date" required min={draft.startDate || companyCalendar.start} max={companyCalendar.end}
                    value={draft.endDate} onChange={(event) => setDraft({ ...draft, endDate: event.target.value })} />
                </label>
              </div>
              <label className="space-y-1.5 text-sm">
                <span className="font-medium">Details <span className="font-normal text-slate-400">(optional)</span></span>
                <textarea className={cn(field, "min-h-20")} maxLength={2000} value={draft.notes}
                  onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
              </label>
            </>
          )}
          <label className="space-y-1.5 text-sm">
            <span className="font-medium">Your name</span>
            <input className={field} autoComplete="name" required maxLength={80} value={draft.author}
              onChange={(event) => setDraft({ ...draft, author: event.target.value })} />
          </label>
          <p className="text-xs text-slate-400">Your name and this change will appear in history.</p>
          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
          <DialogFooter>
            <button type="button" className={calendarControl} onClick={onClose} disabled={saving}>Back</button>
            <button type="submit" className={calendarPrimary}
              disabled={saving || conflict || !draft.author.trim() || (!statusOnly && !draft.title.trim())}>
              {saving ? "Saving…" : verb}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CalendarNoteCard({ note, highlighted, onEdit, onHistory }: {
  note: CalendarNote;
  highlighted: boolean;
  onEdit: (edit: CalendarEditorState) => void;
  onHistory: (id: string) => void;
}) {
  const action = "inline-flex items-center gap-1 rounded px-1.5 py-1 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-sky-400";
  return (
    <article className={cn("rounded-xl border border-teal-400/20 bg-teal-400/[0.055] p-3.5",
      highlighted && "ring-1 ring-teal-300")}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-teal-300/15 px-2 py-0.5 text-xs font-semibold text-teal-200">{kindLabel(note.kind)}</span>
        <span className="text-xs text-slate-300">{calendarSpan(note.startDate, note.endDate)}</span>
      </div>
      <h3 className="mt-2 break-words font-semibold text-white">{note.title}</h3>
      {note.notes && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-300">{note.notes}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <button type="button" className={action} aria-label={`Edit ${note.title}`} onClick={() => onEdit({ mode: "update", note })}>
          <Pencil size={12} aria-hidden="true" /> Edit
        </button>
        <button type="button" className={action} aria-label={`History for ${note.title}`} onClick={() => onHistory(note.id)}>
          <History size={13} aria-hidden="true" /> History
        </button>
        <button type="button" className={action} aria-label={`Cancel ${note.title}`} onClick={() => onEdit({ mode: "cancel", note })}>
          Cancel
        </button>
      </div>
    </article>
  );
}

export function CalendarEntryHistory({ notes, listStatus, onRetryList, initialId, onClose, onRestore }: {
  notes: CalendarNote[];
  listStatus: "loading" | "ready" | "error";
  onRetryList: () => void;
  initialId: string | null;
  onClose: () => void;
  onRestore: (note: CalendarNote) => void;
}) {
  const [id, setId] = useState(initialId);
  const [loaded, setLoaded] = useState<{ id: string; history?: CalendarNote[]; error?: string }>();
  const [retry, setRetry] = useState(0);
  const entry = notes.find((note) => note.id === id);
  const history = loaded?.id === id ? loaded : undefined;

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void calendarNotesRequest<{ history: CalendarNote[] }>(`?entryId=${encodeURIComponent(id)}`, {
      signal: controller.signal,
    }).then((result) => {
      if (!controller.signal.aborted) setLoaded({ id, history: result.history });
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setLoaded({ id, error: err instanceof Error ? err.message : "Could not load history." });
    });
    return () => controller.abort();
  }, [id, retry]);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={cn(modal, "max-w-xl")}>
        <DialogHeader>
          <DialogTitle>{id ? "Entry history" : "Calendar history"}</DialogTitle>
          <DialogDescription>Every saved version is kept, including canceled entries.</DialogDescription>
        </DialogHeader>
        {id ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" className={calendarControl} onClick={() => setId(null)}><ArrowLeft size={14} aria-hidden="true" /> All entries</button>
              {entry?.status === "canceled" && (
                <button type="button" className={calendarControl} onClick={() => onRestore(entry)}>Restore entry</button>
              )}
            </div>
            {!history && <p role="status" className="text-sm text-slate-400">Loading history…</p>}
            {history?.error && (
              <div className="space-y-2"><p role="alert" className="text-sm text-rose-300">{history.error}</p>
                <button type="button" className={calendarControl} onClick={() => { setLoaded(undefined); setRetry(retry + 1); }}>Try again</button>
              </div>
            )}
            {history?.history && (
              <ol className="space-y-2">
                {[...history.history].reverse().map((version) => (
                  <li key={version.version} className="rounded-xl border border-white/10 bg-slate-900/70 p-3">
                    <p className="break-words text-xs text-slate-400">{actionLabels[version.action]} by {version.author} · {calendarInstant(version.changedAt, true)}</p>
                    <p className="mt-1 break-words text-sm font-semibold text-white">{version.title}</p>
                    <p className="mt-0.5 text-xs text-teal-200">{kindLabel(version.kind)} · {calendarSpan(version.startDate, version.endDate)}</p>
                    {version.notes && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-300">{version.notes}</p>}
                  </li>
                ))}
              </ol>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {listStatus === "loading" && <p role="status" className="text-sm text-slate-400">Loading entries…</p>}
            {listStatus === "error" && (
              <p role="alert" className="text-sm text-rose-300">
                Calendar entries could not load. <button type="button" className="underline" onClick={onRetryList}>Try again</button>
              </p>
            )}
            {listStatus === "ready" && notes.length === 0 && <p className="text-sm text-slate-400">No entries have been added yet.</p>}
            {[...notes].sort((a, b) => b.changedAt.localeCompare(a.changedAt)).map((note) => (
              <button type="button" key={note.id} onClick={() => setId(note.id)}
                className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-slate-900/70 p-3 text-left hover:bg-slate-800 focus-visible:outline focus-visible:outline-sky-400">
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-semibold text-white">{note.title}</span>
                  <span className="block text-xs text-slate-400">
                    {kindLabel(note.kind)} · {calendarSpan(note.startDate, note.endDate)}{note.status === "canceled" ? " · Canceled" : ""}
                  </span>
                </span>
                <ArrowRight size={16} aria-hidden="true" className="shrink-0 text-sky-300" />
              </button>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
