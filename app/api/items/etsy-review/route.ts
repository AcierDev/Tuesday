import { NextResponse } from "next/server";

import { getDb } from "@/app/api/db/connect";
import { isPlainRecord } from "@/lib/order-shipping-patch";
import type { Item } from "@/typings/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!isPlainRecord(body) || typeof body.orderId !== "string" || !body.orderId.trim()) {
    return NextResponse.json({ error: "An order ID is required." }, { status: 400 });
  }
  if (body.action !== "review" && body.action !== "reopen") {
    return NextResponse.json({ error: "Choose review or reopen." }, { status: 400 });
  }

  const orderId = body.orderId;
  const etsyImportReview = body.action === "reopen";
  try {
    const collection = (await getDb()).collection<Item>(`items-${process.env.NEXT_PUBLIC_MODE}`);
    // Set the requested state explicitly. A repeated click or retry cannot
    // toggle it back or start review for a manually entered order.
    const result = await collection.updateOne(
      { id: orderId, deleted: { $ne: true }, $or: [{ etsyImportReview: true }, { etsyImportReview: false }] },
      { $set: { etsyImportReview } },
    );
    if (result.matchedCount === 0) {
      return NextResponse.json({ error: "Order review not found." }, { status: 404 });
    }
    return NextResponse.json({ orderId, etsyImportReview });
  } catch (error) {
    console.error("Failed to save Etsy order review:", error);
    return NextResponse.json({ error: "Could not save the Etsy order review." }, { status: 500 });
  }
}
