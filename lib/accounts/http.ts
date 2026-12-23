import { NextResponse } from "next/server";
import { isAdmin } from "./access-map";
import { AccountInputError } from "./admin";
import { viewerFromRequest } from "./session";

export const HTTP = { badRequest: 400, forbidden: 403, notFound: 404, tooLarge: 413, unavailable: 503, created: 201 } as const;
export const NO_STORE = { "Cache-Control": "no-store" } as const;

export const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

/** Runs an admin-only action; the middleware has already checked, this checks again. */
export async function asAdmin(request: Request, action: () => Promise<Response>): Promise<Response> {
  try {
    if (!isAdmin(await viewerFromRequest(request))) return fail("Only an admin account can do this.", HTTP.forbidden);
    return await action();
  } catch (error) {
    if (error instanceof AccountInputError) return fail(error.message, HTTP.badRequest);
    if (error instanceof SyntaxError) return fail("Invalid request.", HTTP.badRequest);
    console.error(`Account request failed: ${error instanceof Error ? error.name : "unknown error"}`);
    return fail("Could not save that. Try again in a moment.", HTTP.unavailable);
  }
}
