"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { showErrorToast } from "@/components/ui/app-toast";
import type { SharedConversation } from "@/lib/accounts/shared-conversations";
import { useIsAdmin } from "@/stores/useViewerStore";

const SOURCE_LABELS: Record<SharedConversation["source"], string> = { etsy: "Etsy", email: "Email", other: "Message" };

function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value
    : date.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function SharedConversationsPage() {
  const isAdmin = useIsAdmin();
  const [conversations, setConversations] = useState<SharedConversation[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/shared-conversations", { cache: "no-store" });
      if (!response.ok) throw new Error("unavailable");
      setConversations((await response.json()).conversations);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const stopSharing = async (conversation: SharedConversation) => {
    const response = await fetch(`/api/shared-conversations/${encodeURIComponent(conversation.id)}`, { method: "DELETE" }).catch(() => null);
    if (response?.ok) await load();
    else showErrorToast("Couldn't stop sharing. Try again.");
  };

  const selected = conversations?.find((conversation) => conversation.id === selectedId) ?? conversations?.[0];

  return (
    <div className="flex h-[calc(100dvh-1px)] flex-col p-4 sm:p-6">
      <h1 className="text-2xl font-semibold">Shared conversations</h1>
      {failed && <p role="alert" className="mt-3 text-sm text-red-400">Could not load conversations. <button type="button" className="underline" onClick={() => void load()}>Try again</button></p>}
      {conversations?.length === 0 && <p className="mt-3 text-sm text-gray-400">Nothing has been shared yet.</p>}
      {selected && (
        <div className="mt-4 flex min-h-0 flex-1 flex-col gap-4 md:flex-row">
          <nav aria-label="Conversations" className="max-h-48 shrink-0 space-y-1 overflow-y-auto md:max-h-none md:w-72">
            {conversations!.map((conversation) => (
              <button key={conversation.id} type="button" onClick={() => setSelectedId(conversation.id)}
                aria-current={conversation.id === selected.id}
                className={`w-full rounded-xl px-3 py-2.5 text-left ${conversation.id === selected.id ? "bg-gray-800" : "hover:bg-gray-800/50"}`}>
                <span className="block truncate text-sm font-medium">{conversation.customer}</span>
                <span className="block truncate text-xs text-gray-400">{SOURCE_LABELS[conversation.source]} · {conversation.title}</span>
              </button>
            ))}
          </nav>
          <article className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-gray-800 bg-gray-950/60 p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">{selected.title}</h2>
                <p className="text-xs text-gray-400">{[selected.customer, selected.order && `Order ${selected.order}`, selected.sharedBy && `Shared by ${selected.sharedBy}`].filter(Boolean).join(" · ")}</p>
              </div>
              {isAdmin && <Button size="sm" variant="ghost" onClick={() => void stopSharing(selected)}>Stop sharing</Button>}
            </div>
            {selected.note && <p className="mt-4 whitespace-pre-wrap rounded-xl bg-amber-400/10 p-3 text-sm text-amber-200">{selected.note}</p>}
            <ol className="mt-5 space-y-4">
              {selected.messages.map((message, index) => (
                <li key={index} className={`flex flex-col ${message.from === "us" ? "items-end" : "items-start"}`}>
                  <p className={`max-w-[42rem] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm ${message.from === "us" ? "bg-sky-600/30" : "bg-gray-800"}`}>{message.text}</p>
                  <span className="mt-1 text-xs text-gray-500">{message.from === "us" ? "Everwood" : selected.customer}{message.at && ` · ${formatTime(message.at)}`}</span>
                </li>
              ))}
            </ol>
          </article>
        </div>
      )}
    </div>
  );
}
