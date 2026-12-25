export const DEFAULT_SPLIT_RATIO = 0.5;
export const MIN_SPLIT_RATIO = 0.2;
export const MAX_SPLIT_RATIO = 0.8;
export const STACK_BREAKPOINT_PX = 440;

export function createSplitLayout() {
  return {
    tabItems: [],
    activeView: null,
    nextSplitSeq: 1
  };
}

export function clampSplitRatio(ratio) {
  if (typeof ratio !== "number" || !Number.isFinite(ratio)) return DEFAULT_SPLIT_RATIO;
  return Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, ratio));
}

export function getTabItemKey(item) {
  return item?.id || "";
}

export function findDeviceLocation(layout, deviceId) {
  if (!deviceId) return null;
  for (let i = 0; i < layout.tabItems.length; i++) {
    const item = layout.tabItems[i];
    if (item.type === "single" && item.id === deviceId) {
      return { itemIndex: i, item, slotIndex: -1 };
    }
    if (item.type === "split") {
      if (item.slots[0] === deviceId) return { itemIndex: i, item, slotIndex: 0 };
      if (item.slots[1] === deviceId) return { itemIndex: i, item, slotIndex: 1 };
    }
  }
  return null;
}

export function findSplitById(layout, splitId) {
  if (!splitId) return null;
  for (let i = 0; i < layout.tabItems.length; i++) {
    const item = layout.tabItems[i];
    if (item.type === "split" && item.id === splitId) {
      return { itemIndex: i, item };
    }
  }
  return null;
}

export function getActiveSplit(layout) {
  if (layout.activeView?.type !== "split") return null;
  return findSplitById(layout, layout.activeView.id)?.item || null;
}

export function getVisibleDeviceIds(layout) {
  if (!layout.activeView) return [];
  if (layout.activeView.type === "single") {
    return layout.activeView.id ? [layout.activeView.id] : [];
  }
  const split = getActiveSplit(layout);
  if (!split) return [];
  return split.slots.filter(Boolean);
}

export function getFocusedDeviceId(layout) {
  if (!layout.activeView) return "";
  if (layout.activeView.type === "single") return layout.activeView.id || "";
  const split = getActiveSplit(layout);
  if (!split) return "";
  return split.slots[layout.activeView.focusSlot] || "";
}

export function getPrimaryActiveDeviceId(layout) {
  if (!layout.activeView) return "";
  if (layout.activeView.type === "single") return layout.activeView.id || "";
  const split = getActiveSplit(layout);
  if (!split) return "";
  return split.slots[layout.activeView.focusSlot] || split.slots[1 - layout.activeView.focusSlot] || "";
}

function activateNeighborAt(layout, removedIndex) {
  const neighbor = layout.tabItems[removedIndex] ?? layout.tabItems[removedIndex - 1] ?? null;
  if (!neighbor) {
    layout.activeView = null;
    return null;
  }
  if (neighbor.type === "single") {
    layout.activeView = { type: "single", id: neighbor.id };
  } else {
    const focusSlot = neighbor.slots[0] ? 0 : 1;
    layout.activeView = { type: "split", id: neighbor.id, focusSlot };
  }
  return layout.activeView;
}

export function openTab(layout, deviceId, { activate = true } = {}) {
  if (!deviceId) return null;
  const loc = findDeviceLocation(layout, deviceId);
  if (loc) {
    if (activate) {
      if (loc.item.type === "single") {
        layout.activeView = { type: "single", id: deviceId };
      } else {
        layout.activeView = { type: "split", id: loc.item.id, focusSlot: loc.slotIndex };
      }
    }
    return loc.item;
  }
  const item = { type: "single", id: deviceId };
  layout.tabItems.push(item);
  if (activate) {
    layout.activeView = { type: "single", id: deviceId };
  }
  return item;
}

export function showAllDevices(layout) {
  layout.activeView = null;
}

export function activateSingleTab(layout, deviceId) {
  const loc = findDeviceLocation(layout, deviceId);
  if (!loc) return false;
  if (loc.item.type === "single") {
    layout.activeView = { type: "single", id: deviceId };
  } else {
    layout.activeView = { type: "split", id: loc.item.id, focusSlot: loc.slotIndex };
  }
  return true;
}

export function activateSplitTab(layout, splitId, focusSlot = 0) {
  const found = findSplitById(layout, splitId);
  if (!found) return false;
  const normalizedSlot = focusSlot === 1 ? 1 : 0;
  layout.activeView = { type: "split", id: found.item.id, focusSlot: normalizedSlot };
  return true;
}

export function focusVisibleDevice(layout, deviceId) {
  if (!deviceId || !layout.activeView) return false;
  if (layout.activeView.type === "single") {
    return layout.activeView.id === deviceId;
  }
  const split = getActiveSplit(layout);
  if (!split) return false;
  const slotIndex = split.slots.indexOf(deviceId);
  if (slotIndex < 0) return false;
  layout.activeView = { type: "split", id: split.id, focusSlot: slotIndex };
  return true;
}

export function createSplitWithCurrent(layout, targetDeviceId) {
  const targetLoc = findDeviceLocation(layout, targetDeviceId);
  if (targetLoc?.item.type !== "single") return null;

  const splitId = `split-${layout.nextSplitSeq++}`;
  if (layout.activeView?.type === "single" && layout.activeView.id !== targetDeviceId) {
    const activeId = layout.activeView.id;
    const activeLoc = findDeviceLocation(layout, activeId);
    if (activeLoc && activeLoc.item.type === "single") {
      // Remove target single tab first, then replace active single tab with the joined split.
      layout.tabItems.splice(targetLoc.itemIndex, 1);
      const updatedActiveIndex = layout.tabItems.findIndex((it) => it.type === "single" && it.id === activeId);
      const split = { type: "split", id: splitId, slots: [activeId, targetDeviceId], ratio: DEFAULT_SPLIT_RATIO };
      layout.tabItems.splice(updatedActiveIndex, 1, split);
      layout.activeView = { type: "split", id: splitId, focusSlot: 1 };
      return split;
    }
  }

  // Right-clicking the active tab (or any regular tab while on All devices / another split):
  // open target on the left and an inline "Choose device" picker slot on the right.
  const split = { type: "split", id: splitId, slots: [targetDeviceId, null], ratio: DEFAULT_SPLIT_RATIO };
  layout.tabItems.splice(targetLoc.itemIndex, 1, split);
  layout.activeView = { type: "split", id: splitId, focusSlot: 1 };
  return split;
}

export function createSplitByDrop(layout, draggedDeviceId, side = 1) {
  if (layout.activeView?.type !== "single") return null;
  const activeId = layout.activeView.id;
  if (!activeId || !draggedDeviceId || draggedDeviceId === activeId) return null;

  const draggedLoc = findDeviceLocation(layout, draggedDeviceId);
  const activeLoc = findDeviceLocation(layout, activeId);
  if (draggedLoc?.item.type !== "single") return null;
  if (activeLoc?.item.type !== "single") return null;

  const dropSide = side === 0 ? 0 : 1;
  const splitId = `split-${layout.nextSplitSeq++}`;
  layout.tabItems.splice(draggedLoc.itemIndex, 1);
  const updatedActiveIndex = layout.tabItems.findIndex((it) => it.type === "single" && it.id === activeId);
  const slots = dropSide === 0 ? [draggedDeviceId, activeId] : [activeId, draggedDeviceId];
  const split = { type: "split", id: splitId, slots, ratio: DEFAULT_SPLIT_RATIO };
  layout.tabItems.splice(updatedActiveIndex, 1, split);
  layout.activeView = { type: "split", id: splitId, focusSlot: dropSide };
  return split;
}

export function fillSplitSlot(layout, splitId, slotIndex, deviceId) {
  const normalizedSlot = slotIndex === 1 ? 1 : 0;
  const found = findSplitById(layout, splitId);
  if (!found || !deviceId) return false;
  const split = found.item;
  if (split.slots[1 - normalizedSlot] === deviceId) return false;

  const existing = findDeviceLocation(layout, deviceId);
  if (existing) {
    if (existing.item.type === "single") {
      layout.tabItems.splice(existing.itemIndex, 1);
    } else if (existing.item.id !== splitId) {
      // Detach cleanly from the other split, leaving its surviving partner as a standalone tab.
      const otherSplit = existing.item;
      const survivor = otherSplit.slots[1 - existing.slotIndex];
      if (survivor) {
        layout.tabItems.splice(existing.itemIndex, 1, { type: "single", id: survivor });
      } else {
        layout.tabItems.splice(existing.itemIndex, 1);
      }
    }
  }

  split.slots[normalizedSlot] = deviceId;
  layout.activeView = { type: "split", id: split.id, focusSlot: normalizedSlot };
  return true;
}

export function swapSplit(layout, splitId) {
  const found = findSplitById(layout, splitId);
  if (!found) return false;
  const split = found.item;
  split.slots = [split.slots[1], split.slots[0]];
  if (layout.activeView?.type === "split" && layout.activeView.id === splitId) {
    layout.activeView = { type: "split", id: splitId, focusSlot: 1 - layout.activeView.focusSlot };
  }
  return true;
}

export function separateSplit(layout, splitId) {
  const found = findSplitById(layout, splitId);
  if (!found) return false;
  const { itemIndex, item: split } = found;
  const singles = split.slots.filter(Boolean).map((id) => ({ type: "single", id }));
  const wasActive = layout.activeView?.type === "split" && layout.activeView.id === splitId;
  const focusedBefore = wasActive
    ? split.slots[layout.activeView.focusSlot] || split.slots[1 - layout.activeView.focusSlot]
    : "";
  layout.tabItems.splice(itemIndex, 1, ...singles);
  if (wasActive) {
    if (focusedBefore) {
      layout.activeView = { type: "single", id: focusedBefore };
    } else {
      activateNeighborAt(layout, itemIndex);
    }
  }
  return true;
}

export function setSplitRatio(layout, splitId, ratio) {
  const found = findSplitById(layout, splitId);
  if (!found) return DEFAULT_SPLIT_RATIO;
  found.item.ratio = clampSplitRatio(ratio);
  return found.item.ratio;
}

export function closeSingleTab(layout, deviceId) {
  const loc = findDeviceLocation(layout, deviceId);
  if (loc?.item.type !== "single") {
    return { closedDeviceIds: [], wasActive: false };
  }
  const wasActive = layout.activeView?.type === "single" && layout.activeView.id === deviceId;
  layout.tabItems.splice(loc.itemIndex, 1);
  if (wasActive) {
    activateNeighborAt(layout, loc.itemIndex);
  }
  return { closedDeviceIds: [deviceId], wasActive };
}

export function closeSplitSlot(layout, splitId, slotIndex) {
  const normalizedSlot = slotIndex === 1 ? 1 : 0;
  const found = findSplitById(layout, splitId);
  if (!found) return { closedDeviceIds: [], wasActive: false };
  const { itemIndex, item: split } = found;
  const closedId = split.slots[normalizedSlot];
  const otherId = split.slots[1 - normalizedSlot];
  const wasActive = layout.activeView?.type === "split" && layout.activeView.id === splitId;

  if (otherId) {
    layout.tabItems.splice(itemIndex, 1, { type: "single", id: otherId });
    if (wasActive) {
      layout.activeView = { type: "single", id: otherId };
    }
  } else {
    layout.tabItems.splice(itemIndex, 1);
    if (wasActive) {
      activateNeighborAt(layout, itemIndex);
    }
  }

  return { closedDeviceIds: closedId ? [closedId] : [], wasActive };
}

export function closeSplit(layout, splitId) {
  const found = findSplitById(layout, splitId);
  if (!found) return { closedDeviceIds: [], wasActive: false };
  const { itemIndex, item: split } = found;
  const closedDeviceIds = split.slots.filter(Boolean);
  const wasActive = layout.activeView?.type === "split" && layout.activeView.id === splitId;
  layout.tabItems.splice(itemIndex, 1);
  if (wasActive) {
    activateNeighborAt(layout, itemIndex);
  }
  return { closedDeviceIds, wasActive };
}

export function removeDevice(layout, deviceId) {
  const loc = findDeviceLocation(layout, deviceId);
  if (!loc) return { closedDeviceIds: [], wasActive: false };
  if (loc.item.type === "single") {
    return closeSingleTab(layout, deviceId);
  }
  return closeSplitSlot(layout, loc.item.id, loc.slotIndex);
}

export function moveTabItem(layout, itemKey, insertPos) {
  const from = layout.tabItems.findIndex((item) => getTabItemKey(item) === itemKey);
  if (from < 0) return false;
  const clampedTarget = Math.max(0, Math.min(insertPos, layout.tabItems.length - 1));
  if (from === clampedTarget) return false;
  const [moved] = layout.tabItems.splice(from, 1);
  layout.tabItems.splice(Math.min(insertPos, layout.tabItems.length), 0, moved);
  return true;
}

export function getSingleTabSplitLabel(layout) {
  if (layout.activeView?.type === "single") {
    return "New Split View with Current Tab";
  }
  return "New Split View";
}
