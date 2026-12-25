import assert from "node:assert/strict";
import test from "node:test";
import {
  activateSingleTab,
  activateSplitTab,
  clampSplitRatio,
  closeSingleTab,
  closeSplit,
  closeSplitSlot,
  createSplitByDrop,
  createSplitLayout,
  createSplitWithCurrent,
  DEFAULT_SPLIT_RATIO,
  fillSplitSlot,
  findDeviceLocation,
  focusVisibleDevice,
  getActiveSplit,
  getFocusedDeviceId,
  getPrimaryActiveDeviceId,
  getSingleTabSplitLabel,
  getVisibleDeviceIds,
  MAX_SPLIT_RATIO,
  MIN_SPLIT_RATIO,
  moveTabItem,
  openTab,
  removeDevice,
  separateSplit,
  setSplitRatio,
  showAllDevices,
  swapSplit
} from "../src/ui/modules/split-model.mjs";

test("openTab opens single tabs and reuses existing single or split tabs", () => {
  const layout = createSplitLayout();
  openTab(layout, "ios:1");
  openTab(layout, "android:1");

  assert.deepEqual(
    layout.tabItems.map((t) => t.id),
    ["ios:1", "android:1"]
  );
  assert.deepEqual(layout.activeView, { type: "single", id: "android:1" });

  // Re-opening an already-open tab activates it without duplicating
  openTab(layout, "ios:1");
  assert.equal(layout.tabItems.length, 2);
  assert.deepEqual(layout.activeView, { type: "single", id: "ios:1" });

  // Opening in background preserves active view
  openTab(layout, "ios:2", { activate: false });
  assert.equal(layout.tabItems.length, 3);
  assert.deepEqual(layout.activeView, { type: "single", id: "ios:1" });
});

test("createSplitWithCurrent pairs inactive tab with active single tab (current left, target right)", () => {
  const layout = createSplitLayout();
  openTab(layout, "ios:1");
  openTab(layout, "android:1");
  openTab(layout, "ios:2");
  activateSingleTab(layout, "ios:1");

  const split = createSplitWithCurrent(layout, "ios:2");
  assert.ok(split);
  assert.deepEqual(split.slots, ["ios:1", "ios:2"]);
  assert.equal(split.ratio, DEFAULT_SPLIT_RATIO);
  assert.equal(layout.tabItems.length, 2);
  assert.equal(layout.tabItems[0].type, "split");
  assert.equal(layout.tabItems[1].id, "android:1");
  assert.deepEqual(layout.activeView, { type: "split", id: split.id, focusSlot: 1 });
  assert.deepEqual(getVisibleDeviceIds(layout), ["ios:1", "ios:2"]);
  assert.equal(getFocusedDeviceId(layout), "ios:2");
});

test("createSplitWithCurrent on active tab creates pending right-side inline picker slot", () => {
  const layout = createSplitLayout();
  openTab(layout, "ios:1");

  const split = createSplitWithCurrent(layout, "ios:1");
  assert.ok(split);
  assert.deepEqual(split.slots, ["ios:1", null]);
  assert.deepEqual(layout.activeView, { type: "split", id: split.id, focusSlot: 1 });
  assert.deepEqual(getVisibleDeviceIds(layout), ["ios:1"]);
  assert.equal(getFocusedDeviceId(layout), "");
  assert.equal(getPrimaryActiveDeviceId(layout), "ios:1");

  // Pending split persists when navigating to All devices and back
  showAllDevices(layout);
  assert.equal(layout.activeView, null);
  assert.equal(layout.tabItems[0].type, "split");
  assert.deepEqual(layout.tabItems[0].slots, ["ios:1", null]);
});

test("createSplitWithCurrent from All devices or while viewing another split opens clicked tab + pending picker", () => {
  const layout = createSplitLayout();
  openTab(layout, "ios:1");
  openTab(layout, "android:1");
  openTab(layout, "ios:2");

  // From All devices
  showAllDevices(layout);
  assert.equal(getSingleTabSplitLabel(layout), "New Split View");
  const split1 = createSplitWithCurrent(layout, "ios:1");
  assert.deepEqual(split1.slots, ["ios:1", null]);

  // While viewing split1, right-clicking regular tab ios:2 creates a second independent split
  assert.equal(getSingleTabSplitLabel(layout), "New Split View");
  const split2 = createSplitWithCurrent(layout, "ios:2");
  assert.ok(split2);
  assert.notEqual(split1.id, split2.id);
  assert.deepEqual(split2.slots, ["ios:2", null]);
  assert.equal(layout.tabItems.length, 3);
  assert.equal(layout.tabItems[0].type, "split");
  assert.equal(layout.tabItems[2].type, "split");
});

test("createSplitByDrop snaps dragged tab to left (0) or right (1) of active single tab", () => {
  const layout = createSplitLayout();
  openTab(layout, "ios:1");
  openTab(layout, "android:1");
  activateSingleTab(layout, "ios:1");

  const split = createSplitByDrop(layout, "android:1", 0);
  assert.ok(split);
  assert.deepEqual(split.slots, ["android:1", "ios:1"]);
  assert.deepEqual(layout.activeView, { type: "split", id: split.id, focusSlot: 0 });

  // Cannot drop onto an already-active split
  openTab(layout, "ios:2", { activate: false });
  assert.equal(createSplitByDrop(layout, "ios:2", 1), null);
});

test("fillSplitSlot pulls an existing open tab or detaches cleanly from another split", () => {
  const layout = createSplitLayout();
  openTab(layout, "ios:1");
  openTab(layout, "android:1");
  openTab(layout, "ios:2");

  // Create [ios:1 | null]
  activateSingleTab(layout, "ios:1");
  const splitA = createSplitWithCurrent(layout, "ios:1");
  // Cannot fill with its own partner
  assert.equal(fillSplitSlot(layout, splitA.id, 1, "ios:1"), false);
  // Pull standalone android:1 into slot 1
  assert.equal(fillSplitSlot(layout, splitA.id, 1, "android:1"), true);
  assert.deepEqual(splitA.slots, ["ios:1", "android:1"]);
  assert.equal(layout.tabItems.length, 2); // splitA + ios:2

  // Create second split [ios:2 | null], then pull android:1 from splitA into splitB
  const splitB = createSplitWithCurrent(layout, "ios:2");
  assert.equal(fillSplitSlot(layout, splitB.id, 1, "android:1"), true);
  assert.deepEqual(splitB.slots, ["ios:2", "android:1"]);
  // splitA should have dissolved cleanly into single ios:1
  assert.equal(layout.tabItems.length, 2);
  assert.deepEqual(layout.tabItems[0], { type: "single", id: "ios:1" });
  assert.equal(layout.tabItems[1].id, splitB.id);
});

test("swapSplit swaps slots and tracks active focus", () => {
  const layout = createSplitLayout();
  openTab(layout, "ios:1");
  openTab(layout, "android:1");
  activateSingleTab(layout, "ios:1");
  const split = createSplitWithCurrent(layout, "android:1");
  assert.equal(layout.activeView.focusSlot, 1);
  assert.equal(getFocusedDeviceId(layout), "android:1");

  assert.equal(swapSplit(layout, split.id), true);
  assert.deepEqual(split.slots, ["android:1", "ios:1"]);
  assert.equal(layout.activeView.focusSlot, 0);
  assert.equal(getFocusedDeviceId(layout), "android:1");
});

test("separateSplit restores two adjacent standalone tabs and preserves focused device", () => {
  const layout = createSplitLayout();
  openTab(layout, "ios:1");
  openTab(layout, "android:1");
  openTab(layout, "ios:2");
  activateSingleTab(layout, "ios:1");
  const split = createSplitWithCurrent(layout, "android:1");
  activateSplitTab(layout, split.id, 0);

  assert.equal(separateSplit(layout, split.id), true);
  assert.deepEqual(
    layout.tabItems.map((it) => ({ type: it.type, id: it.id })),
    [
      { type: "single", id: "ios:1" },
      { type: "single", id: "android:1" },
      { type: "single", id: "ios:2" }
    ]
  );
  assert.deepEqual(layout.activeView, { type: "single", id: "ios:1" });
});

test("closeSplitSlot dissolves split leaving partner full-width, or removes empty split", () => {
  const layout = createSplitLayout();
  openTab(layout, "ios:1");
  openTab(layout, "android:1");
  activateSingleTab(layout, "ios:1");
  const split = createSplitWithCurrent(layout, "android:1");

  // Close right half (android:1) -> ios:1 becomes single active tab
  const res1 = closeSplitSlot(layout, split.id, 1);
  assert.deepEqual(res1, { closedDeviceIds: ["android:1"], wasActive: true });
  assert.deepEqual(layout.tabItems, [{ type: "single", id: "ios:1" }]);
  assert.deepEqual(layout.activeView, { type: "single", id: "ios:1" });

  // Pending split [ios:1 | null]: closing the left device removes the entire split
  const split2 = createSplitWithCurrent(layout, "ios:1");
  const res2 = closeSplitSlot(layout, split2.id, 0);
  assert.deepEqual(res2, { closedDeviceIds: ["ios:1"], wasActive: true });
  assert.equal(layout.tabItems.length, 0);
  assert.equal(layout.activeView, null);
});

test("closeSplit closes both devices and activates neighbor", () => {
  const layout = createSplitLayout();
  openTab(layout, "ios:1");
  openTab(layout, "android:1");
  openTab(layout, "ios:2");
  activateSingleTab(layout, "ios:1");
  const split = createSplitWithCurrent(layout, "android:1");

  const res = closeSplit(layout, split.id);
  assert.deepEqual(res, { closedDeviceIds: ["ios:1", "android:1"], wasActive: true });
  assert.deepEqual(layout.tabItems, [{ type: "single", id: "ios:2" }]);
  assert.deepEqual(layout.activeView, { type: "single", id: "ios:2" });
});

test("removeDevice dissolves split when one device stops externally", () => {
  const layout = createSplitLayout();
  openTab(layout, "ios:1");
  openTab(layout, "android:1");
  activateSingleTab(layout, "ios:1");
  createSplitWithCurrent(layout, "android:1");

  const res = removeDevice(layout, "ios:1");
  assert.deepEqual(res, { closedDeviceIds: ["ios:1"], wasActive: true });
  assert.deepEqual(layout.tabItems, [{ type: "single", id: "android:1" }]);
  assert.deepEqual(layout.activeView, { type: "single", id: "android:1" });
});

test("moveTabItem reorders split tabs as a single unit alongside single tabs", () => {
  const layout = createSplitLayout();
  openTab(layout, "ios:1");
  openTab(layout, "android:1");
  openTab(layout, "ios:2");
  activateSingleTab(layout, "ios:1");
  const split = createSplitWithCurrent(layout, "android:1");
  // Order is [split, ios:2]
  assert.equal(moveTabItem(layout, split.id, 1), true);
  assert.deepEqual(
    layout.tabItems.map((it) => it.id),
    ["ios:2", split.id]
  );
  // Moving back to 0
  assert.equal(moveTabItem(layout, split.id, 0), true);
  assert.deepEqual(
    layout.tabItems.map((it) => it.id),
    [split.id, "ios:2"]
  );
});

test("focusVisibleDevice shifts focus within active split without leaving split", () => {
  const layout = createSplitLayout();
  openTab(layout, "ios:1");
  openTab(layout, "android:1");
  activateSingleTab(layout, "ios:1");
  const split = createSplitWithCurrent(layout, "android:1");
  assert.equal(focusVisibleDevice(layout, "ios:1"), true);
  assert.deepEqual(layout.activeView, { type: "split", id: split.id, focusSlot: 0 });
  assert.equal(focusVisibleDevice(layout, "ios:999"), false);
  assert.ok(getActiveSplit(layout));
  assert.equal(findDeviceLocation(layout, "ios:1").slotIndex, 0);
});

test("setSplitRatio clamps ratio safely", () => {
  const layout = createSplitLayout();
  openTab(layout, "ios:1");
  const split = createSplitWithCurrent(layout, "ios:1");
  assert.equal(clampSplitRatio(NaN), DEFAULT_SPLIT_RATIO);
  assert.equal(setSplitRatio(layout, split.id, 0.05), MIN_SPLIT_RATIO);
  assert.equal(setSplitRatio(layout, split.id, 0.99), MAX_SPLIT_RATIO);
  assert.equal(setSplitRatio(layout, split.id, 0.62), 0.62);
  assert.equal(split.ratio, 0.62);
});

test("closeSingleTab activates neighbor split tab when closing adjacent single tab", () => {
  const layout = createSplitLayout();
  openTab(layout, "ios:1");
  openTab(layout, "android:1");
  openTab(layout, "ios:2");
  activateSingleTab(layout, "ios:1");
  const split = createSplitWithCurrent(layout, "android:1");
  activateSingleTab(layout, "ios:2");

  const res = closeSingleTab(layout, "ios:2");
  assert.deepEqual(res, { closedDeviceIds: ["ios:2"], wasActive: true });
  assert.deepEqual(layout.activeView, { type: "split", id: split.id, focusSlot: 0 });
});
