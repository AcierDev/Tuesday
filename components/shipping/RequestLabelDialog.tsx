"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { LabelRequest } from "@/lib/label-requests/requests";
import { useCan, useViewerStore } from "@/stores/useViewerStore";

const REFRESH_MS = 10_000;
const MAX_TEXT = 1000;
const STATE_TEXT: Record<LabelRequest["state"], string> = {
  waiting: "Waiting for the shop Mac",
  sending: "Sending",
  sent: "In the Shipping chat",
  closed: "Closed",
};

/** Asks the Shipping chat to buy this order's label, with any instructions. */
export function RequestLabelDialog({ orderId, customer, hasLabel }: { orderId: string; customer?: string; hasLabel: boolean }) {
  const allowed = useCan("request-labels", false);
  const viewer = useViewerStore((state) => state.viewer);
  const [open, setOpen] = useState(false);
  const [requests, setRequests] = useState<LabelRequest[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/label-requests?orderId=${encodeURIComponent(orderId)}`, { cache: "no-store" });
      if (response.ok) setRequests((await response.json()).requests);
    } catch {
      // Offline: keep what is shown and try again on the next refresh.
    }
  }, [orderId]);

  useEffect(() => {
    if (!open) return;
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [open, load]);

  if (!allowed || viewer?.kind !== "account") return null;

  const buy = requests?.find((entry) => entry.kind === "buy");
  const canTakeBack = !!buy && (viewer.role === "admin" || buy.state === "waiting");
  const canAsk = !!requests && (buy ? text.trim() !== "" : !hasLabel);

  const change = async (url: string, init: RequestInit) => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(url, init);
      if (response.ok) setText("");
      else setError((await response.json().catch(() => ({}))).error || "That didn’t work. Try again.");
    } catch {
      setError("Could not connect. Try again.");
    }
    await load();
    setBusy(false);
  };
  const send = () => change("/api/label-requests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderId, kind: buy ? "note" : "buy", text }),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="h-8 gap-2 rounded-full bg-emerald-600 px-3 text-sm font-medium text-white hover:bg-emerald-500">
          <Send className="h-4 w-4" />
          Buy label
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Buy label{customer ? ` for ${customer}` : ""}</DialogTitle>
          <DialogDescription>
            {buy ? "Shipping has one request for this order. Add anything it should know."
              : hasLabel ? "This order already has a label."
              : "Shipping buys the label and adds it to this order. This spends money."}
          </DialogDescription>
        </DialogHeader>
        {!requests && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />}
        {!!requests?.length && (
          <ul className="max-h-60 space-y-2 overflow-y-auto">
            {requests.map((entry) => (
              <li key={entry.id} className="rounded-lg bg-muted px-3 py-2 text-sm">
                <p className="whitespace-pre-wrap break-words">{entry.text || "Buy the label"}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {entry.by} · {hasLabel && entry.kind === "buy" ? "Label added" : STATE_TEXT[entry.state]}
                </p>
              </li>
            ))}
          </ul>
        )}
        {(buy || !hasLabel) && (
          <Textarea value={text} maxLength={MAX_TEXT} rows={3} onChange={(event) => setText(event.target.value)}
            aria-label="Instructions for Shipping"
            placeholder={buy ? "Tell Shipping something about this order" : "Instructions (optional), such as ship date or number of boxes"} />
        )}
        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
        <div className="flex items-center justify-between gap-2">
          {canTakeBack ? (
            <Button variant="ghost" size="sm" disabled={busy}
              onClick={() => change(`/api/label-requests/${encodeURIComponent(orderId)}`, { method: "DELETE" })}>
              {buy.state === "waiting" ? "Cancel request" : "Clear request"}
            </Button>
          ) : <span />}
          {(buy || !hasLabel) && (
            <Button size="sm" disabled={busy || !canAsk} onClick={send}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {buy ? "Send" : "Buy label"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
