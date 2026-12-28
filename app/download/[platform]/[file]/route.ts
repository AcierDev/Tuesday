import { NextResponse } from "next/server";
import { releaseFileUrl } from "@/lib/app-downloads";

const HTTP_FOUND = 302;
const HTTP_NOT_FOUND = 404;

// Public (see middleware.ts). Also the update address of the installed apps.
export async function GET(_request: Request, { params }: { params: Promise<{ platform: string; file: string }> }) {
  const { platform, file } = await params;
  const url = releaseFileUrl(platform, file);
  const headers = { "Cache-Control": "no-store" };
  return url
    ? NextResponse.redirect(url, { status: HTTP_FOUND, headers })
    : NextResponse.json({ error: "That download doesn't exist." }, { status: HTTP_NOT_FOUND, headers });
}
