"use client";

import { useRef, useState } from "react";

import { EtsySettings } from "@/components/settings/EtsySettings";
import {
  ShippingSettingsEditor,
  type ShippingSettingsEditorHandle,
} from "@/components/settings/ShippingSettingsEditor";

const TABS = ["Shipping", "Etsy"] as const;
type Tab = (typeof TABS)[number];

// The orders page's Shipping and Etsy settings as a page of their own, for the Mac app.
export default function SettingsPage() {
  const [tab, setTab] = useState<Tab>("Shipping");
  const shippingEditorRef = useRef<ShippingSettingsEditorHandle>(null);

  // Save pending shipping edits first. If that fails, stay so the error is visible.
  const open = async (next: Tab) => {
    const editor = shippingEditorRef.current;
    if (editor && !(await editor.flush())) return;
    setTab(next);
  };

  return (
    <main className="mx-auto w-full max-w-[1120px] p-4 text-foreground sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
        <div role="group" aria-label="Settings" className="flex gap-1 rounded-full bg-gray-200/70 p-1 dark:bg-gray-800">
          {TABS.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={tab === name}
              onClick={() => void open(name)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${tab === name ? "bg-blue-600 text-white" : "text-gray-700 hover:bg-gray-300/60 dark:text-gray-200 dark:hover:bg-gray-700"}`}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      {tab === "Shipping" ? <ShippingSettingsEditor ref={shippingEditorRef} /> : <EtsySettings />}
    </main>
  );
}
