import assert from "node:assert/strict";
import { test } from "node:test";
import { useOrderStore } from "../stores/useOrderStore";
import { ItemStatus, type Item } from "../typings/types";

const selected: Item = {
  id: "etsy-selected", customerName: "Selected original", createdAt: 1,
  status: ItemStatus.OnDeck, visible: true, deleted: false, index: 0,
  etsyImportReview: true, etsyOrder: { receiptId: "123", transactionId: "456", quantityIndex: 2 },
};
const other: Item = { ...selected, id: "etsy-other", customerName: "Another flagged order" };

test("mark reviewed persists only the chosen flag and preserves newer local fields", async () => {
  const original = useOrderStore.getState();
  const originalFetch = globalThis.fetch;
  try {
    const copies = [selected, other];
    useOrderStore.setState({ items: copies, allItems: copies, scheduledItems: copies, searchResults: copies, doneItems: [] });
    globalThis.fetch = async (input, options) => {
      assert.equal(input, "/api/items/etsy-review");
      assert.equal(options?.method, "POST");
      assert.deepEqual(JSON.parse(String(options?.body)), { orderId: selected.id, action: "review" });
      useOrderStore.setState({ items: [{ ...selected, customerName: "Concurrent rename" }, other] });
      return Response.json({ orderId: selected.id, etsyImportReview: false });
    };
    await useOrderStore.getState().saveEtsyImportReview(selected.id, "review");
    const state = useOrderStore.getState();
    assert.equal(state.items[0]?.customerName, "Concurrent rename");
    for (const list of [state.items, state.allItems, state.scheduledItems, state.searchResults]) {
      assert.equal(list[0]?.etsyImportReview, false);
      assert.deepEqual(list[0]?.etsyOrder, selected.etsyOrder);
      assert.equal(list[1], other);
    }
    assert.equal(state.doneItems.length, 0);
    globalThis.fetch = async (input, options) => {
      assert.equal(input, "/api/items/etsy-review");
      assert.deepEqual(JSON.parse(String(options?.body)), { orderId: selected.id, action: "reopen" });
      return Response.json({ orderId: selected.id, etsyImportReview: true });
    };
    await state.saveEtsyImportReview(selected.id, "reopen");
    const reopened = useOrderStore.getState();
    assert.equal(reopened.items[0]?.customerName, "Concurrent rename");
    for (const list of [reopened.items, reopened.allItems, reopened.scheduledItems, reopened.searchResults]) {
      assert.equal(list[0]?.etsyImportReview, true);
      assert.deepEqual(list[0]?.etsyOrder, selected.etsyOrder);
      assert.equal(list[1], other);
    }
  } finally {
    globalThis.fetch = originalFetch;
    useOrderStore.setState(original);
  }
});

test("a failed or mismatched review response leaves the badge in place", async () => {
  const original = useOrderStore.getState();
  const originalFetch = globalThis.fetch;
  try {
    useOrderStore.setState({ items: [selected, other] });
    for (const response of [
      Response.json({ error: "Unavailable" }, { status: 503 }),
      Response.json({ orderId: other.id, etsyImportReview: false }),
    ]) {
      globalThis.fetch = async () => response;
      await assert.rejects(() => useOrderStore.getState().saveEtsyImportReview(selected.id, "review"));
      assert.deepEqual(useOrderStore.getState().items, [selected, other]);
    }
  } finally {
    globalThis.fetch = originalFetch;
    useOrderStore.setState(original);
  }
});

for (const action of ["review", "reopen"] as const) {
  test(`a stale edit after ${action} never sends the previous flag`, async () => {
    const original = useOrderStore.getState();
    const originalFetch = globalThis.fetch;
    const current = { ...selected, etsyImportReview: action === "reopen" };
    const staleEdit = { ...selected, etsyImportReview: !current.etsyImportReview, notes: "Updated" };
    try {
      useOrderStore.setState({ items: [current] });
      globalThis.fetch = async (input, options) => {
        assert.equal(input, "/api/items");
        const body = JSON.parse(String(options?.body));
        assert.deepEqual(body.updates, { notes: "Updated" });
        assert.deepEqual(body.expected, { notes: null });
        return Response.json({ matchedCount: 1 });
      };
      const result = await useOrderStore.getState().updateItem(staleEdit);
      assert.equal(result.etsyImportReview, current.etsyImportReview);
      assert.deepEqual(result.etsyOrder, selected.etsyOrder);
    } finally {
      globalThis.fetch = originalFetch;
      useOrderStore.setState(original);
    }
  });

  test(`an older save response cannot undo an explicit ${action} action`, async () => {
    const original = useOrderStore.getState();
    const originalFetch = globalThis.fetch;
    const originalOrder = { ...selected, etsyImportReview: action === "review" };
    const edited = { ...originalOrder, notes: "Saved production notes" };
    let finishSave!: (response: Response) => void;
    const saveResponse = new Promise<Response>((resolve) => { finishSave = resolve; });
    try {
      useOrderStore.setState({ items: [originalOrder, other], doneItems: [], scheduledItems: [originalOrder], allItems: [], searchResults: [] });
      globalThis.fetch = async (input, options) => {
        if (input === "/api/items") {
          assert.equal(options?.method, "PATCH");
          return saveResponse;
        }
        assert.equal(input, "/api/items/etsy-review");
        return Response.json({ orderId: selected.id, etsyImportReview: action === "reopen" });
      };

      const save = useOrderStore.getState().updateItem(edited);
      await useOrderStore.getState().saveEtsyImportReview(selected.id, action);
      finishSave(Response.json({ item: edited }));

      assert.equal((await save).etsyImportReview, action === "reopen");
      const state = useOrderStore.getState();
      for (const item of [state.items[0], state.scheduledItems[0]]) {
        assert.equal(item?.etsyImportReview, action === "reopen");
        assert.equal(item?.notes, edited.notes);
        assert.deepEqual(item?.etsyOrder, selected.etsyOrder);
      }
      assert.equal(state.items[1], other);
    } finally {
      finishSave(Response.json({ item: edited }));
      globalThis.fetch = originalFetch;
      useOrderStore.setState(original);
    }
  });
}
