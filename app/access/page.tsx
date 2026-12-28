"use client";

import { FormEvent, useState } from "react";
import { Download } from "lucide-react";
import { DownloadAppLink } from "@/components/ui/DownloadAppLink";

const HTTP_UNAUTHORIZED = 401;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVICE_UNAVAILABLE = 503;

// Error pages from a proxy or a crashed route may be HTML, not JSON.
async function errorMessage(response: Response): Promise<string> {
  const result: unknown = await response.json().catch(() => null);
  const error = result && typeof result === "object" && "error" in result ? result.error : null;
  if (typeof error === "string" && error) return error;
  if (response.status === HTTP_TOO_MANY_REQUESTS) return "Too many incorrect attempts. Try again later.";
  if (response.status === HTTP_SERVICE_UNAVAILABLE) return "Site access is not configured.";
  return `Could not unlock the site (error ${response.status}). Try again.`;
}

type SignInWay = "code" | "account";

const INPUT_CLASS = "mt-2 w-full rounded-lg border border-gray-600 bg-gray-800 px-3 py-2.5 text-base outline-none focus:border-sky-400";

export default function AccessPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [failure, setFailure] = useState<{ way: SignInWay; message: string } | null>(null);
  const [submitting, setSubmitting] = useState<SignInWay | null>(null);

  // The site code is the shared site password, sent without a username.
  async function submit(event: FormEvent<HTMLFormElement>, way: SignInWay) {
    event.preventDefault();
    if (submitting) return;
    const setError = (message: string) => setFailure({ way, message });
    setSubmitting(way);
    setFailure(null);
    let response: Response;
    try {
      response = await fetch("/api/site-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(way === "code" ? { username: "", password: code.trim() } : { username, password }),
      });
    } catch {
      setError("Could not connect. Try again.");
      setSubmitting(null);
      return;
    }
    if (!response.ok) {
      setError(way === "code" && response.status === HTTP_UNAUTHORIZED ? "Incorrect code." : await errorMessage(response));
      setSubmitting(null);
      return;
    }
    const result: { home?: string } = await response.json().catch(() => ({}));
    const home = result.home || "/orders";
    const next = new URLSearchParams(window.location.search).get("next") || home;
    const destination = new URL(next, window.location.origin);
    window.location.assign(destination.origin === window.location.origin ? destination.href : home);
  }

  const alertFor = (way: SignInWay) =>
    failure?.way === way && <p role="alert" className="mt-3 text-sm text-red-400">{failure.message}</p>;

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-950 px-4 py-6 text-gray-100">
      <main className="w-full max-w-sm rounded-2xl border border-gray-700 bg-gray-900 p-6 shadow-xl sm:p-8">
        <h1 className="text-2xl font-semibold">Everwood Dashboard</h1>
        <p className="mt-2 text-sm text-gray-400">Sign in once on this browser.</p>

        <form onSubmit={(event) => submit(event, "code")} className="mt-6">
          <label htmlFor="site-code" className="block text-sm font-medium">Site code</label>
          <input id="site-code" type="password" autoComplete="off" required autoFocus value={code} onChange={(event) => setCode(event.target.value)} aria-describedby="site-code-help" className={INPUT_CLASS} />
          <p id="site-code-help" className="mt-1.5 text-xs text-gray-400">The same code you used before.</p>
          {alertFor("code")}
          <button type="submit" disabled={submitting !== null} className="mt-4 w-full rounded-lg bg-sky-500 px-4 py-2.5 font-medium text-gray-950 disabled:opacity-50">
            {submitting === "code" ? "Checking…" : "Enter with code"}
          </button>
        </form>

        <div className="my-6 flex items-center gap-3 text-xs text-gray-400">
          <span aria-hidden className="h-px flex-1 bg-gray-700" />or use your account<span aria-hidden className="h-px flex-1 bg-gray-700" />
        </div>

        <form onSubmit={(event) => submit(event, "account")}>
          <label htmlFor="site-username" className="block text-sm font-medium">Username</label>
          <input id="site-username" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={username} onChange={(event) => setUsername(event.target.value)} className={INPUT_CLASS} />
          <label htmlFor="site-password" className="mt-4 block text-sm font-medium">Password</label>
          <input id="site-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className={INPUT_CLASS} />
          {alertFor("account")}
          <button type="submit" disabled={submitting !== null} className="mt-4 w-full rounded-lg border border-gray-600 px-4 py-2.5 font-medium disabled:opacity-50">
            {submitting === "account" ? "Checking…" : "Sign in"}
          </button>
        </form>

        <DownloadAppLink className="mt-6 flex items-center justify-center gap-2 text-sm text-sky-300 hover:underline">
          <Download aria-hidden className="h-4 w-4" />Download app
        </DownloadAppLink>
      </main>
    </div>
  );
}
