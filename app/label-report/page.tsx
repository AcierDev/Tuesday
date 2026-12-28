"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FEDEX_PICKUP, LABEL_SOURCES } from "@/config/fedex-pickup";
import type { LabelPurchase } from "@/lib/label-purchases/store";
import type { PickupStatus } from "@/lib/fedex-pickup";

type Current = { labels: LabelPurchase[]; pickup: PickupStatus };
const API = "/api/shipping/label-purchases";

const pacificInput = new Intl.DateTimeFormat("sv-SE", {
  timeZone: FEDEX_PICKUP.timeZone, dateStyle: "short", timeStyle: "short",
});
const nowPacific = () => pacificInput.format(new Date()).replace(" ", "T");
const shown = new Intl.DateTimeFormat("en-US", {
  timeZone: FEDEX_PICKUP.timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});
const sourceName = (account: string | null) =>
  LABEL_SOURCES.find((source) => source.account === account)?.label ?? "Account not shown";

/** Tells the dashboard about a label that was already bought. The Shipping chat uses this after each purchase. */
export default function LabelReportPage() {
  const [tracking, setTracking] = useState("");
  const [boughtFrom, setBoughtFrom] = useState("");
  const [boughtAt, setBoughtAt] = useState("");
  const [orderId, setOrderId] = useState("");
  const [voided, setVoided] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [current, setCurrent] = useState<Current | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch(API, { cache: "no-store" });
      if (response.ok) setCurrent(await response.json());
    } catch {
      // The form still works; the list fills in after the next save.
    }
  }, []);
  useEffect(() => {
    setBoughtAt(nowPacific());
    void load();
  }, [load]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(API, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trackingNumbers: tracking, boughtFrom, boughtAt, orderId, voided }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Not saved.");
      setCurrent(body);
      setMessage({ ok: true, text: `Saved ${body.saved.join(", ")}` });
      setTracking("");
      setOrderId("");
      setVoided(false);
      setBoughtAt(nowPacific());
    } catch (error) {
      setMessage({ ok: false, text: `${error instanceof Error ? error.message : "Not saved."} Don’t buy the label again. Try saving again.` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-6 pb-24">
      <header>
        <h1 className="text-xl font-semibold">Report a bought label</h1>
        <p className="mt-1 text-sm text-gray-400">This only records a label that was already bought. It never buys one.</p>
      </header>
      <form onSubmit={save} className="space-y-4 rounded-xl border border-white/10 bg-gray-950/40 p-4">
        <div className="space-y-1.5">
          <Label htmlFor="tracking">Tracking numbers</Label>
          <Input id="tracking" value={tracking} onChange={(event) => setTracking(event.target.value)} placeholder="One per box, separated by commas" autoComplete="off" required />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="bought-from">Bought from</Label>
            <select id="bought-from" value={boughtFrom} onChange={(event) => setBoughtFrom(event.target.value)} required
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
              <option value="" disabled>Choose</option>
              {LABEL_SOURCES.map((source) => <option key={source.id} value={source.id}>{source.label}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bought-at">Bought at (Pacific)</Label>
            <Input id="bought-at" type="datetime-local" value={boughtAt} onChange={(event) => setBoughtAt(event.target.value)} required />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="order-id">Dashboard order id (optional)</Label>
          <Input id="order-id" value={orderId} onChange={(event) => setOrderId(event.target.value)} autoComplete="off" />
        </div>
        <div className="flex items-center justify-between gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={voided} onChange={(event) => setVoided(event.target.checked)} /> This label was voided
          </label>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </div>
        {message && <p role="alert" className={`text-sm ${message.ok ? "text-emerald-400" : "text-red-400"}`}>{message.text}</p>}
      </form>
      {current && (
        <section className="space-y-2 text-sm">
          <p>{current.pickup.label}. <span className="text-gray-400">{current.pickup.detail}</span></p>
          <ul className="divide-y divide-white/10">
            {current.labels.map((label) => (
              <li key={label.trackingNumber} className="flex flex-wrap items-center justify-between gap-x-4 py-2">
                <span className={`font-mono ${label.voided ? "line-through opacity-60" : ""}`}>{label.trackingNumber}</span>
                <span className="text-gray-400">
                  {label.carrier === "FedEx" || label.source === "report" ? sourceName(label.account) : label.carrier} · {label.exact ? "" : "uploaded "}{shown.format(label.boughtAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
