import type { Metadata } from "next";
import { Apple, Download, Monitor } from "lucide-react";
import { APP_RELEASES, downloadHref, type AppPlatform } from "@/lib/app-downloads";

export const metadata: Metadata = {
  title: "Download Everwood",
  description: "The Everwood app for Mac and Windows",
};

const PLATFORMS: readonly { id: AppPlatform; name: string; needs: string; Icon: typeof Monitor }[] = [
  { id: "windows", name: "Windows", needs: "Windows 10 or 11, 64-bit", Icon: Monitor },
  { id: "mac", name: "Mac", needs: "Apple silicon (M1 or newer), macOS 14 or newer", Icon: Apple },
];

export default function DownloadPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-950 px-4 py-6 text-gray-100">
      <main className="w-full max-w-lg rounded-2xl border border-gray-700 bg-gray-900 p-6 shadow-xl sm:p-8">
        <h1 className="text-2xl font-semibold">Download Everwood</h1>
        <p className="mt-2 text-sm text-gray-400">
          Orders, planner, labels and shared conversations in their own app. The Windows app also has the owner&apos;s inbox. You need an Everwood account, and you see what your account includes.
        </p>
        <ul className="mt-6 space-y-3">
          {PLATFORMS.map(({ id, name, needs, Icon }) => {
            const release = APP_RELEASES[id];
            return (
              <li key={id} className="rounded-xl border border-gray-700 p-4">
                <div className="flex items-center gap-4">
                  <Icon aria-hidden className="h-7 w-7 flex-shrink-0 text-gray-300" />
                  <div className="min-w-0 flex-1">
                    <h2 className="font-medium">{name}</h2>
                    <p className="text-xs text-gray-400">{needs}{release && ` · Version ${release.version}`}</p>
                  </div>
                  {release ? (
                    <a href={downloadHref(id, release)} aria-label={`Download for ${name}`} className="flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-medium text-gray-950 hover:bg-sky-400">
                      <Download aria-hidden className="h-4 w-4" />Download
                    </a>
                  ) : (
                    <span className="text-sm text-gray-400">Not ready yet</span>
                  )}
                </div>
                {id === "windows" && release && !release.signed && (
                  <p className="mt-3 border-t border-gray-800 pt-3 text-xs text-gray-400">
                    Windows may say it doesn&apos;t recognize the app. Choose <b>More info</b>, then <b>Run anyway</b>.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        <a href="/" className="mt-6 inline-block text-sm text-sky-300 hover:underline">Open the website instead</a>
      </main>
    </div>
  );
}
