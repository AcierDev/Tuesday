import assert from "node:assert/strict";
import test from "node:test";

import { readQueue } from "../app/api/messages/validation";

const checkedAt = "2025-01-01T01:00:00.000Z";
const item = {
  name: "Sam", subject: "Delivery timing", status: "needs",
  receivedAt: checkedAt, url: "https://mail.google.com/mail/u/0/#all/ExampleThread",
};
const parse = (items: unknown[]) => readQueue(new Request("https://example.org/api/messages", {
  method: "PUT", body: JSON.stringify({ checkedAt, items }),
}));

void test("accepts a completed check including a positively empty queue", async () => {
  assert.deepEqual(await parse([]), { checkedAt, items: [] });
  assert.deepEqual(await parse([item]), { checkedAt, items: [item] });
});

void test("rejects unexpected fields, contacts, invalid links and duplicate rows", async () => {
  for (const change of [
    { draft: "private" }, { name: "sam@example.org" }, { subject: "555-555-5555" },
    { url: "https://mail.google.com.example.org/mail/u/0/#all/Thread" },
    { receivedAt: "2025-01-02T00:00:00Z" }, { status: "sent" },
  ]) assert.equal(await parse([{ ...item, ...change }]), null);
  assert.equal(await parse([item, item]), null);
  assert.equal(await parse([item, { ...item, url: item.url.replace("#all", "#inbox") }]), null);
  assert.equal(await parse(Array.from({ length: 101 }, (_, i) => ({ ...item, url: item.url + String(i) }))), null);
});
