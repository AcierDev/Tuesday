import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createRequire, Module } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as Tooltip from "@radix-ui/react-tooltip";
import TestRenderer, { act, type ReactTestRenderer } from "react-test-renderer";
import { create } from "zustand";
import { PopoverContent } from "../components/ui/popover";
import { ItemStatus, type Item } from "../typings/types";

const require = createRequire(import.meta.url);
const ORDER: Item = {
  id: "name-order", customerName: "Jane Doe", createdAt: 1, status: ItemStatus.New,
  visible: true, deleted: false, index: 0, dueDate: "2099-01-01",
};
let touch = false;
let NameCell: typeof import("../components/cells/NameCell").NameCell;
let OrderCard: typeof import("../components/orders/mobile/OrderCard").OrderCard;
const originalWindow = (globalThis as { window?: unknown }).window;
const originalDocument = (globalThis as { document?: unknown }).document;

before(async () => {
  function replaceModule(path: string, exports: unknown) {
    const resolved = require.resolve(path);
    const replacement = new Module(resolved);
    replacement.loaded = true;
    replacement.exports = exports;
    require.cache[resolved] = replacement;
  }
  // Real zustand stores with only the slices the cell reads.
  replaceModule("../stores/useOrderStore", {
    useOrderStore: create(() => ({ items: [ORDER], updateItem: async (item: Item) => item })),
  });
  replaceModule("../stores/useWeeklyScheduleStore", {
    useWeeklyScheduleStore: create(() => ({ schedules: [] })),
  });
  const passthrough = ({ children }: React.PropsWithChildren) => <>{children}</>;
  replaceModule("../components/ui/tooltip", {
    Tooltip: passthrough, TooltipTrigger: passthrough, TooltipContent: passthrough,
  });
  (globalThis as { React?: typeof React }).React = React;
  ({ OrderCard } = await import("../components/orders/mobile/OrderCard"));
  (globalThis as { window?: unknown }).window = {
    setTimeout, clearTimeout,
    matchMedia: () => ({ matches: touch, addEventListener() {}, removeEventListener() {} }),
  };
  (globalThis as { document?: unknown }).document = new EventTarget();
  ({ NameCell } = await import("../components/cells/NameCell"));
});

after(() => {
  (globalThis as { window?: unknown }).window = originalWindow;
  (globalThis as { document?: unknown }).document = originalDocument;
});

async function render(item = ORDER) {
  let renderer: ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(
      <Tooltip.Provider>
        <NameCell item={item} columnValue={{ text: item.customerName!, columnName: "Customer Name" }} />
      </Tooltip.Provider>
    );
  });
  return renderer!;
}

async function renderMobile(item: Item) {
  let renderer: ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<OrderCard item={item} onSelect={() => undefined} />);
  });
  return renderer!;
}

function nameTarget(renderer: ReactTestRenderer) {
  return renderer.root.findAll((node) => node.type === "div" && "onClick" in node.props && node.props.className?.includes("flex-1"))[0];
}

test("clicking a name edits it with a mouse", async () => {
  touch = false;
  const renderer = await render();
  const target = nameTarget(renderer);
  assert.ok(target?.props.onClick, "name is editable by click");
  await act(async () => target!.props.onClick());
  assert.equal(renderer.root.findAllByType("input").length, 1);
  act(() => renderer.unmount());
});

test("tapping a name on a touch screen doesn't open the keyboard", async () => {
  touch = true;
  const renderer = await render();
  assert.equal(nameTarget(renderer)?.props.onClick, undefined);
  assert.equal(renderer.root.findAllByType("input").length, 0);
  act(() => renderer.unmount());
});

test("preview shows the complete description and multiline notes without triggering row actions", async () => {
  const order = {
    ...ORDER, design: "Coastal Dream", size: "14 x 7",
    customerName: "Jane Doe " + "long description ".repeat(12) + "(vertical)",
    notes: "Use the darker blue\nWrap separately",
  };
  for (const isTouch of [false, true]) {
    touch = isTouch;
    const renderer = await render(order);
    try {
      const trigger = renderer.root.find((node) =>
        node.type === (touch ? "button" : "span") && node.props.className?.includes("line-clamp-2")
      );
      assert.equal(trigger.props.title, undefined);
      assert.equal(trigger.props["data-state"], "closed");
      let stopped = 0;
      await act(async () => touch
        ? trigger.props.onClick({ stopPropagation: () => stopped++ })
        : trigger.props.onFocus({}));
      assert.equal(stopped, touch ? 1 : 0);
      assert.match(trigger.props["data-state"], /open/);
      assert.equal(renderer.root.findAllByType("input").length, 0);
      const props = touch
        ? renderer.root.findByProps({ "aria-label": "Full order text" }).props
        : renderer.root.findByType(Tooltip.Portal).props.children.props;
      const html = renderToStaticMarkup(props.children);
      assert.ok(html.includes(order.customerName));
      assert.ok(html.includes(order.notes));
      assert.ok(html.includes("Coastal Dream · 14 x 7"));
      for (const action of ["onClick", "onMouseDown", "onPointerDown", "onTouchStart"]) {
        props[action]({ stopPropagation: () => stopped++ });
      }
      assert.equal(stopped, touch ? 5 : 4);
    } finally {
      act(() => renderer.unmount());
    }
  }
});


test("corrected Etsy imports show the saved orientation before and after review", async () => {
  for (const etsyImportReview of [true, false]) {
    for (const isVertical of [true, false]) {
      const renderer = await render({
        ...ORDER, customerName: isVertical ? "Jane Doe" : "Jane Doe (vertical)",
        tags: { isVertical }, etsyImportReview,
      });
      try {
        const row = JSON.stringify(renderer.toJSON());
        assert.equal(row.includes('"Vertical"'), isVertical);
        assert.equal(row.includes("Etsy import - check messages"), etsyImportReview);
      } finally {
        act(() => renderer.unmount());
      }
    }
  }
});

test("shows the destination state abbreviation as a tag alongside the name badges", async () => {
  const renderer = await render({
    ...ORDER,
    etsyImportReview: true,
    shippingDetails: { state: "Nevada" } as Item["shippingDetails"],
  });
  try {
    const abbreviation = renderer.root.findAllByType("span").find((node) =>
      node.children.length === 1 && node.children[0] === "NV"
    );
    assert.ok(abbreviation, "state names should render as postal abbreviations");
    assert.match(abbreviation.props.className, /\bring-inset\b/);
    assert.match(JSON.stringify(renderer.toJSON()), /Etsy import - check messages/);
    assert.doesNotMatch(JSON.stringify(renderer.toJSON()), /ship to/i);
  } finally {
    act(() => renderer.unmount());
  }
});

test("desktop and mobile mark touch-up kits from dedicated notes or legacy customer names", async () => {
  const kits = [
    { ...ORDER, notes: "Touch-up kit\nInclude paint and brushes." },
    { ...ORDER, customerName: "Jane Doe touch up (colors 7 and 8)" },
    { ...ORDER, customerName: "Jane Doe Touch-up paint" },
    { ...ORDER, customerName: "Jane Doe touch ups #7 #8", size: "1x1" },
  ];
  for (const kit of kits) {
    const desktop = await render(kit);
    const mobile = await renderMobile(kit);
    try {
      assert.match(JSON.stringify(desktop.toJSON()), /data-touch-up-kit/);
      assert.match(JSON.stringify(mobile.toJSON()), /data-touch-up-kit/);
    } finally {
      act(() => { desktop.unmount(); mobile.unmount(); });
    }
  }
});

test("hardware and ordinary artwork touch-up instructions do not confer kit status", async () => {
  const orders = [
    { ...ORDER, size: "1×1", design: "Custom", notes: "Hardware only. A touch-up kit was sent separately.\nhttps://www.etsy.com/messages/12345" },
    { ...ORDER, customerName: "Jane Doe 1x1 hardware (touch up screw heads)", size: "1x1" },
    { ...ORDER, customerName: "Jane Doe touch up before packing", size: "18x24" },
  ];
  for (const order of orders) {
    const desktop = await render(order);
    const mobile = await renderMobile(order);
    try {
      assert.doesNotMatch(JSON.stringify(desktop.toJSON()), /data-touch-up-kit/);
      assert.doesNotMatch(JSON.stringify(mobile.toJSON()), /data-touch-up-kit|Etsy help thread/);
    } finally {
      act(() => { desktop.unmount(); mobile.unmount(); });
    }
  }
});

test("a kit links its exact Etsy help thread and keeps link activation separate from the row", async () => {
  const thread = "https://www.etsy.com/messages/12345";
  const details = "Paint and brush\nReplacement glue\nOriginal receipt 42";
  const kit = { ...ORDER, customerName: "Jane Doe touch up kit", notes: `${details}\nEtsy help thread:\n${thread}` };
  const desktop = await render(kit);
  const mobile = await renderMobile(kit);
  try {
    for (const renderer of [desktop, mobile]) {
      const anchor = renderer.root.findAllByType("a").find((node) => node.props.href === thread);
      assert.ok(anchor);
      assert.deepEqual(anchor.children, ["Etsy help thread"]);
      assert.equal(anchor.props.target, "_blank");
      assert.equal(anchor.props.rel, "noopener noreferrer");
      let stopped = 0;
      for (const handler of ["onClick", "onPointerDown", "onKeyDown"]) {
        anchor.props[handler]({ stopPropagation: () => { stopped += 1; } });
      }
      assert.equal(stopped, 3);
      const popover = renderer.root.findAllByType(PopoverContent).find((node) => node.props["aria-label"] === "Touch-up kit details");
      assert.deepEqual(popover?.props.children.map((child: React.ReactElement) => child.props.children ?? child.props.href), [details, thread]);
    }
  } finally {
    act(() => { desktop.unmount(); mobile.unmount(); });
  }
});

test("kit notes do not link unrelated domains, paths, or nested URLs", async () => {
  const kit = { ...ORDER, customerName: "Jane Doe touch up kit" };
  for (const notes of [
    "http://www.etsy.com/messages/12", "https://etsy.com.evil.example/messages/12",
    "https://www.etsy.com/listing/12", "https://www.etsy.com/messages/12/more",
    "https://www.etsy.com/messages/12?example=true", "https://other.example/?url=https://www.etsy.com/messages/12",
  ]) {
    const mobile = await renderMobile({ ...kit, notes });
    try {
      assert.doesNotMatch(JSON.stringify(mobile.toJSON()), /Etsy help thread/);
    } finally {
      act(() => mobile.unmount());
    }
  }
});
