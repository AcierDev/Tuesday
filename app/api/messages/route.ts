import { MongoServerError } from "mongodb";

import { getDb } from "@/app/api/db/connect";

import { type MessageQueue, readQueue } from "./validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function collection() {
  const db = await getDb();
  return db.collection<MessageQueue & { _id: string }>(`message-queue-${process.env.NEXT_PUBLIC_MODE ?? "default"}`);
}

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET() {
  try {
    const queue = await (await collection()).findOne({ _id: "current" });
    return reply({ checkedAt: queue?.checkedAt ?? null, items: queue?.items ?? [] });
  } catch {
    return reply({ error: "Could not load the message queue." }, 503);
  }
}

export async function PUT(request: Request) {
  // Next may construct the request URL with an internal server address behind TLS termination.
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const protocol = request.headers.get("x-forwarded-proto") ?? url.protocol.slice(0, -1);
  const site = request.headers.get("sec-fetch-site");
  if ((site !== null && site !== "same-origin") || request.headers.get("origin") !== `${protocol}://${host}`) {
    return reply({ error: "Same-origin request required." }, 403);
  }
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    return reply({ error: "Expected JSON." }, 415);
  }

  const queue = await readQueue(request);
  if (!queue) return reply({ error: "Invalid message queue." }, 400);

  try {
    // The unique _id makes an upsert with an older or equal timestamp fail atomically.
    await (await collection()).replaceOne(
      { _id: "current", checkedAt: { $lt: queue.checkedAt } },
      { ...queue },
      { upsert: true }
    );
    return reply(queue);
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      return reply({ error: "A check at this time or later is already saved." }, 409);
    }
    return reply({ error: "Could not save the message queue." }, 503);
  }
}
