import { NextResponse } from "next/server";
import { isAdmin, type Viewer } from "./access-map";
import { AccountInputError } from "./admin";
import { viewerFromRequest } from "./session";

export const HTTP = { badRequest: 400, forbidden: 403, notFound: 404, tooLarge: 413, unavailable: 503, created: 201 } as const;
export const NO_STORE = { "Cache-Control": "no-store" } as const;

export const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

type Person = Extract<Viewer, { kind: "account" }>;

/** Runs an admin-only action; the middleware has already checked, this checks again. */
export const asAdmin = (request: Request, action: () => Promise<Response>) =>
  asPerson(request, action, isAdmin, "Only an admin account can do this.");

/** Runs an action that needs a named person, never the shared site password. */
export async function asPerson(request: Request, action: (viewer: Person) => Promise<Response>,
  allowed: (viewer: Viewer) => boolean = () => true, refusal = "Sign in with your own username first."): Promise<Response> {
  try {
    const viewer = await viewerFromRequest(request);
    if (viewer?.kind !== "account" || !allowed(viewer)) return fail(refusal, HTTP.forbidden);
    return await action(viewer);
  } catch (error) {
    if (error instanceof AccountInputError) return fail(error.message, HTTP.badRequest);
    if (error instanceof SyntaxError) return fail("Invalid request.", HTTP.badRequest);
    console.error(`Account request failed: ${error instanceof Error ? error.name : "unknown error"}`);
    return fail("Could not save that. Try again in a moment.", HTTP.unavailable);
  }
}
