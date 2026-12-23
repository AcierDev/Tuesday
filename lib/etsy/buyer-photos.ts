import type { Db, Document } from "mongodb";

import { ETSY_BUYER_PHOTOS, ETSY_CONFIG } from "@/config/etsy";
import { etsyRequest, readEtsyConnection, type EtsyConnectionDocument } from "./connection-server";
import { EtsyApiError } from "./oauth";

// Profile pictures of the shop's own buyers, looked up through Etsy's API by
// receipt. Only the picture's address is kept: no buyer ID, name or email.

type PhotoDocument = { _id: string; photo: string | null; checkedAt: number };

const HTTP_NOT_FOUND = 404;

const photosCollection = (db: Db) => db.collection<PhotoDocument>(`${ETSY_BUYER_PHOTOS.collection}-${process.env.NEXT_PUBLIC_MODE}`);
const itemsCollection = (db: Db) => db.collection<Document>(`items-${process.env.NEXT_PUBLIC_MODE}`);

/** A real picture on Etsy's image host. Etsy's stock avatar counts as none. */
export function buyerPhotoUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    const onEtsy = ETSY_BUYER_PHOTOS.hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
    return url.protocol === "https:" && !url.port && !url.username && onEtsy && !ETSY_BUYER_PHOTOS.stockPicture.test(url.pathname)
      ? url.href : null;
  } catch {
    return null;
  }
}

/** Connections made before photos were added lack the permission Etsy asks for. */
export const canReadBuyerPhotos = (doc: EtsyConnectionDocument | null) =>
  !!doc?.tokens && !!doc.shopId && !!doc.scopes?.includes(ETSY_BUYER_PHOTOS.scope);

async function boardReceipts(db: Db): Promise<string[]> {
  const orders = await itemsCollection(db)
    .find({ deleted: { $ne: true }, "etsyOrder.receiptId": { $exists: true } }, { projection: { _id: 0, "etsyOrder.receiptId": 1 } })
    .sort({ createdAt: -1 }).limit(ETSY_BUYER_PHOTOS.maxOrders).toArray();
  const ids = orders.map((order) => order.etsyOrder?.receiptId as unknown);
  return [...new Set(ids.filter((id): id is string => typeof id === "string" && /^\d+$/.test(id)))];
}

const orMissing = async <T>(request: Promise<T>): Promise<T | null> => {
  try {
    return await request;
  } catch (error) {
    if (error instanceof EtsyApiError && error.status === HTTP_NOT_FOUND) return null;
    throw error;
  }
};

async function lookUp(db: Db, shopId: string, receiptIds: string[]) {
  for (const receiptId of receiptIds) {
    const receipt = await orMissing(etsyRequest<{ buyer_user_id?: number }>(`/shops/${shopId}/receipts/${receiptId}`, {}, db));
    const buyer = receipt?.buyer_user_id
      ? await orMissing(etsyRequest<{ image_url_75x75?: string | null }>(`/users/${receipt.buyer_user_id}`, {}, db)) : null;
    await photosCollection(db).updateOne(
      { _id: receiptId },
      { $set: { photo: buyerPhotoUrl(buyer?.image_url_75x75), checkedAt: Date.now() } },
      { upsert: true }
    );
  }
}

// One batch at a time per process. After a failure, wait before asking Etsy again.
let running: Promise<void> | null = null;
let retryAt = 0;

/** For tests: resolves when the current batch is finished. */
export const buyerPhotoLookup = () => running;

export type BuyerPhotos = { photos: Record<string, string>; pending: boolean; needsReconnect: boolean };

/** Known photos by receipt for orders on the board. Missing ones are looked up in the background. */
export async function readBuyerPhotos(db: Db): Promise<BuyerPhotos> {
  const receiptIds = await boardReceipts(db);
  const known = new Map((await photosCollection(db).find({ _id: { $in: receiptIds } }).toArray()).map((doc) => [doc._id, doc]));
  const photos: Record<string, string> = {};
  for (const [receiptId, doc] of known) if (doc.photo) photos[receiptId] = doc.photo;

  const connection = await readEtsyConnection(db);
  if (!canReadBuyerPhotos(connection)) return { photos, pending: false, needsReconnect: !!connection?.tokens };
  const staleBefore = Date.now() - ETSY_BUYER_PHOTOS.refreshAfterMs;
  const wanted = receiptIds.filter((id) => (known.get(id)?.checkedAt ?? 0) < staleBefore);
  if (wanted.length && !running && Date.now() >= retryAt) {
    running = lookUp(db, connection!.shopId!, wanted.slice(0, ETSY_BUYER_PHOTOS.batchSize))
      .catch((error) => {
        retryAt = Date.now() + ETSY_BUYER_PHOTOS.retryAfterMs;
        console.error("Etsy buyer photos failed", error instanceof EtsyApiError ? error.message : error instanceof Error ? error.name : "unknown error");
      })
      .finally(() => { running = null; });
  }
  return { photos, pending: wanted.length > 0 && Date.now() >= retryAt, needsReconnect: false };
}
