interface QueueItem {
  status: "ready" | "needs" | "etsy";
  name: string;
  subject: string;
  url: string;
  receivedAt: string;
}

export interface MessageQueue { checkedAt: string; items: QueueItem[] }

const MAX_BYTES = 65_536;
const MAX_ITEMS = 100;
const THREAD_URL = /^https:\/\/mail\.google\.com\/mail\/u\/\d{1,3}\/#(?:inbox|all|drafts|sent|starred|important)\/[A-Za-z0-9_-]{1,160}$/;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function utc(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const normalized = date.toISOString();
  return normalized.slice(0, 19) === value.slice(0, 19) ? normalized : null;
}

function label(value: unknown, limit: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= limit &&
    value.trim() === value && !/[@\p{Cc}\p{Zl}\p{Zp}]|:\/\/|(?:\d[ ().+-]*){7}/u.test(value);
}

function parseQueue(value: unknown): MessageQueue | null {
  if (!record(value) || Object.keys(value).length !== 2 ||
      !Array.isArray(value.items) || value.items.length > MAX_ITEMS) return null;
  const checkedAt = utc(value.checkedAt);
  if (!checkedAt || Date.parse(checkedAt) > Date.now() + 300_000) return null;

  const items: QueueItem[] = [];
  const threads = new Set<string>();
  for (const item of value.items) {
    if (!record(item) || Object.keys(item).length !== 5) return null;
    const { status, name, subject, url } = item;
    const receivedAt = utc(item.receivedAt);
    if (status !== "ready" && status !== "needs" && status !== "etsy") return null;
    if (!label(name, 48) || !label(subject, 96) || !receivedAt || receivedAt > checkedAt) return null;
    if (typeof url !== "string" || !THREAD_URL.test(url)) return null;
    // The same thread can appear under several Gmail folders.
    const thread = url.replace(/#(?:inbox|drafts|sent|starred|important)\//, "#all/");
    if (threads.has(thread)) return null;
    threads.add(thread);
    items.push({ status, name, subject, url, receivedAt });
  }
  return { checkedAt, items };
}

export async function readQueue(request: Request): Promise<MessageQueue | null> {
  if (!request.body || Number(request.headers.get("content-length")) > MAX_BYTES) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return parseQueue(JSON.parse(text + decoder.decode()));
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}
