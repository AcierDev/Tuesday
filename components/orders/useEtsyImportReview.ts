"use client";

import { useRef, useState } from "react";
import { showToast } from "@/components/ui/app-toast";
import { useOrderStore } from "@/stores/useOrderStore";
import { etsyReviewAction } from "@/lib/etsy/import-review";
import type { Item } from "@/typings/types";

export function useEtsyImportReview(item?: Item) {
  const saveReview = useOrderStore((state) => state.saveEtsyImportReview);
  const action = etsyReviewAction(item);
  const reopening = action === "reopen";
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!item || !action || pending.current) return false;
    pending.current = true;
    setSaving(true);
    setError(null);
    try {
      await saveReview(item.id, action);
      showToast({ message: reopening ? "Etsy review reopened." : "Etsy import marked reviewed." });
      return true;
    } catch {
      setError("Couldn't save this Etsy review. Try again.");
      return false;
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  const label = reopening
    ? saving ? "Reopening review…" : "Reopen Etsy review"
    : saving ? "Marking reviewed…" : "Mark Etsy import reviewed";
  return { action, label, saving, error, save };
}
