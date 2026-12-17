import { expect, it } from "vitest";
import { movePaneRelative, movePaneByKey, initialisePaneRows, balancePaneRows, compactExtraPaneRows, toggleFullHeightPane, dropFullHeightPane, orderWithoutFullHeightPane, swapPaneIntoFullHeight, swapPaneSlots } from "./paneOrder";
import type { DeckColumn } from "./layout";

const panes: DeckColumn[] = [
  { id: "a", type: "channelWatch", channelId: "channel", width: 360 },
  { id: "b", type: "favorites" },
  { id: "c", type: "search", query: "release" },
];
it("moves in both directions without changing pane settings or duplicating entries", () => {
  const next = movePaneRelative(panes, "a", "c", true);
  expect(next.map(p => p.id)).toEqual(["b", "c", "a"]);
  expect(next[2]).toBe(panes[0]);
  expect(movePaneRelative(next, "a", "b", false)).toEqual(panes);
});
it("ignores stale targets, self-drops, and unchanged adjacent drops", () => {
  expect(movePaneRelative(panes, "a", "missing", false)).toBe(panes);
  expect(movePaneRelative(panes, "missing", "a", false)).toBe(panes);
  expect(movePaneRelative(panes, "a", "a", true)).toBe(panes);
  expect(movePaneRelative(panes, "a", "b", false)).toBe(panes);
});

it("trades exact occupied slots instead of shifting intervening panes", () => {
  const traded = swapPaneSlots(panes, "a", "c", false);
  expect(traded).toEqual([panes[2], panes[1], panes[0]]);
  expect(traded[1]).toBe(panes[1]);
  expect(swapPaneSlots(panes, "a", "missing", false)).toBe(panes);
  expect(swapPaneSlots(panes, "a", "a", false)).toBe(panes);
});

it("carries row and spanning position with the slot, not pane settings", () => {
  const initial: DeckColumn[] = [{ ...panes[0], row: 0, autoWidthLock: 270 }, panes[1],
    { ...panes[2], row: 2, fullHeight: true, width: 420, customTitle: "Queries" }];
  const next = swapPaneSlots(initial, "a", "c", true);
  expect(next[0]).toEqual({ ...initial[2], row: 0, fullHeight: undefined });
  expect(next[1]).toBe(panes[1]);
  expect(next[2]).toEqual({ ...initial[0], row: 2, fullHeight: true });
  expect(initial[2].fullHeight).toBe(true);
});

it("initialises legacy rows once and retains uneven assignments", () => {
  const initial = initialisePaneRows(panes);
  expect(initial.map(p => p.row)).toEqual([0,0,1]);
  const moved = movePaneRelative(initial, 'a', 'c', true, 1);
  expect(moved.map(p => [p.id,p.row])).toEqual([['b',0],['c',1],['a',1]]);
  expect(moved[0]).toBe(initial[1]);
  expect(moved[1]).toBe(initial[2]);
  expect(initialisePaneRows(moved)).toEqual(moved);
  expect(balancePaneRows(moved).map(p => p.row)).toEqual([0,0,1]);
});
it("moves into an empty row and preserves row assignments in single-row reorders", () => {
  const initial = panes.map(p => ({...p, row: 1 as const}));
  const moved = movePaneRelative(initial, 'c', null, true, 0);
  expect(moved.map(p => [p.id,p.row])).toEqual([['c',0],['a',1],['b',1]]);
  const single = movePaneRelative(moved, 'c', 'b', true);
  expect(single.map(p => [p.id,p.row])).toEqual([['a',1],['b',1],['c',0]]);
});

it("balances four rows and closes holes without dropping pane settings", () => {
  const rows: DeckColumn[] = [...panes.map((pane, index) => ({ ...pane, row: index as 0 | 1 | 2 })), { id: "d", type: "saved", row: 3 }];
  expect(balancePaneRows(rows).map(pane => pane.row)).toEqual([0, 1, 2, 3]);
  expect(compactExtraPaneRows(rows.filter(pane => pane.id !== "b")).map(({ id, row }) => [id, row])).toEqual([["a", 0], ["c", 1], ["d", 2]]);
  const moved = movePaneRelative(rows, "b", "d", true, 3);
  expect(moved.map(({ id, row }) => [id, row])).toEqual([["a", 0], ["c", 1], ["d", 2], ["b", 2]]);
  expect(moved[0]).toBe(rows[0]);
});

it("uses the nearest slot for arrow moves and keeps panel data intact", () => {
  const initial = initialisePaneRows(panes);
  expect(movePaneByKey(initial, "b", "ArrowDown", true).map(p => [p.id, p.row]))
    .toEqual([["a",0], ["c",1], ["b",1]]);
  expect(movePaneByKey(initial, "a", "ArrowRight", true)[1]).toBe(initial[0]);
  expect(movePaneByKey(initial, "c", "ArrowRight", true)).toBe(initial);
  expect(movePaneByKey(panes, "a", "ArrowDown", false)).toBe(panes);
  expect(movePaneByKey(panes, "missing", "ArrowLeft", false)).toBe(panes);
});


it("assigns one full-height pane and keeps both panes' original rows and widths", () => {
  const layout: DeckColumn[] = [
    { id: "a", type: "channelWatch", row: 2, width: 351 },
    { id: "b", type: "mentions", row: 0, width: 235 },
    { id: "c", type: "search", row: 1, width: 303 },
  ];
  const selected = toggleFullHeightPane(layout, "a");
  expect(selected[0]).toEqual({ ...layout[0], fullHeight: true });
  expect(selected[1]).toBe(layout[1]);
  const swap = toggleFullHeightPane(selected, "b");
  expect(swap).toEqual([layout[0], { ...layout[1], fullHeight: true }, layout[2]]);
  expect(toggleFullHeightPane(swap, "b")).toEqual(layout);
  expect(toggleFullHeightPane(swap, "unknown")).toBe(swap);
  const moved = orderWithoutFullHeightPane(selected, "a", ordinary => movePaneByKey(ordinary, "b", "ArrowDown", true));
  expect(moved.find(c => c.id === "a")).toBe(selected[0]);
  expect(moved.find(c => c.id === "b")?.row).toBe(1);
});


it("swaps a normal pane into the tall slot and puts the old tall pane in the exact vacancy", () => {
  const layout: DeckColumn[] = [
    { id: "tall", type: "channelWatch", channelId: "c", row: 0, fullHeight: true, width: 380 },
    { id: "top", type: "mentions", row: 0 },
    { id: "before", type: "favorites", row: 2 },
    { id: "drag", type: "search", query: "release", row: 2, width: 242 },
    { id: "after", type: "saved", row: 2 },
  ];
  const swapped = swapPaneIntoFullHeight(layout, "drag", "tall");
  expect(swapped).toEqual([layout[1], layout[2], { ...layout[3], fullHeight: true },
    { id: "tall", type: "channelWatch", channelId: "c", row: 2, width: 380 }, layout[4]]);
  expect(swapped[0]).toBe(layout[1]);
  expect(swapped[1]).toBe(layout[2]);
  expect(swapped[4]).toBe(layout[4]);
  expect(layout[0].fullHeight).toBe(true);
  expect(swapPaneIntoFullHeight(layout, "drag", "top")).toBe(layout);
  expect(swapPaneIntoFullHeight(layout, "tall", "tall")).toBe(layout);
  expect(swapPaneIntoFullHeight(layout, "missing", "tall")).toBe(layout);
});

it("uses effective legacy rows without moving untouched panes across the row boundary", () => {
  const layout = [{ ...panes[0], fullHeight: true as const }, ...panes.slice(1)];
  const swapped = swapPaneIntoFullHeight(layout, "c", "a");
  expect(swapped.map(p => [p.id, p.row, !!p.fullHeight])).toEqual([["b", 0, false], ["c", 1, true], ["a", 1, false]]);
});

it("clears full height only on a valid row drop and keeps manual width and pane data", () => {
  const layout: DeckColumn[] = [
    { id: "a", type: "channelWatch", channelId: "c", fullHeight: true, row: 0, width: 345 },
    { id: "b", type: "mentions", row: 0, width: 220 },
    { id: "c", type: "search", query: "release", row: 1, width: 280 },
  ];
  expect(dropFullHeightPane(layout, "a", "c", false)).toBe(layout);
  expect(dropFullHeightPane(layout, "a", "missing", false, 1)).toBe(layout);
  expect(dropFullHeightPane(layout, "b", "c", false, 1)).toBe(layout);
  const moved = dropFullHeightPane(layout, "a", "c", false, 1);
  expect(moved).toEqual([layout[1], { id: "a", type: "channelWatch", channelId: "c", row: 1, width: 345 }, layout[2]]);
  expect(layout[0]).toHaveProperty("fullHeight", true);
});


it("keeps the tall-only middle row and untouched third row when reordering horizontally", () => {
  const layout: DeckColumn[] = [
    { ...panes[0], row: 0 }, { ...panes[1], row: 0 },
    { id: "tall", type: "saved", row: 1, fullHeight: true, width: 320 },
    { ...panes[2], row: 2 },
  ];
  const pointer = orderWithoutFullHeightPane(layout, "tall", (ordinary, options) =>
    movePaneRelative(ordinary, "b", "a", false, 0, options));
  const keyboard = orderWithoutFullHeightPane(layout, "tall", (ordinary, options) =>
    movePaneByKey(ordinary, "b", "ArrowLeft", true, options));
  expect(pointer).toEqual([layout[1], layout[0], layout[2], layout[3]]);
  expect(keyboard).toEqual(pointer);
  expect(pointer[3]).toBe(layout[3]);
  expect(toggleFullHeightPane(pointer, "tall").map(p => [p.id, p.row]))
    .toEqual([["b", 0], ["a", 0], ["tall", 1], ["c", 2]]);
});

it("reaches an empty trailing row occupied only by the parked tall pane via ArrowDown", () => {
  const layout: DeckColumn[] = [
    { ...panes[0], row: 0 }, { ...panes[1], row: 1 }, { ...panes[2], row: 1 },
    { id: "tall", type: "saved", row: 2, fullHeight: true },
  ];
  const moved = orderWithoutFullHeightPane(layout, "tall", (ordinary, options) =>
    movePaneByKey(ordinary, "b", "ArrowDown", true, options));
  expect(moved.map(p => [p.id, p.row])).toEqual([["a", 0], ["c", 1], ["b", 2], ["tall", 2]]);
  expect(moved[3]).toBe(layout[3]);
});


it("compacts a row that was really emptied but not the row occupied by the parked pane", () => {
  const layout: DeckColumn[] = [
    { ...panes[0], row: 0 }, { id: "tall", type: "saved", row: 0, fullHeight: true },
    { ...panes[1], row: 1 }, { ...panes[2], row: 2 },
  ];
  const drag = orderWithoutFullHeightPane(layout, "tall", (ordinary, options) =>
    movePaneRelative(ordinary, "b", "a", false, 0, options));
  const key = orderWithoutFullHeightPane(layout, "tall", (ordinary, options) =>
    movePaneByKey(ordinary, "b", "ArrowUp", true, options));
  expect(drag.map(p => [p.id,p.row])).toEqual([["b", 0], ["tall", 0], ["a", 0], ["c", 1]]);
  expect(key).toEqual(drag);
  expect(drag[1]).toBe(layout[1]);

  const parkedInMiddle: DeckColumn[] = [layout[0], { ...layout[1], row: 1 },
    { ...layout[2], row: 2 }, { ...layout[3], row: 3 }];
  const preservingParked = orderWithoutFullHeightPane(parkedInMiddle, "tall", (ordinary, options) =>
    movePaneRelative(ordinary, "b", "a", true, 0, options));
  expect(preservingParked.map(p => [p.id,p.row])).toEqual([["a", 0], ["tall", 1], ["b", 0], ["c", 2]]);
  expect(preservingParked[1]).toBe(parkedInMiddle[1]);
});

it("does not compact previously empty rows or pull a pane past its empty-row drop target", () => {
  const layout: DeckColumn[] = [
    { ...panes[0], row: 0, fullHeight: true },
    { ...panes[1], row: 0 },
    { ...panes[2], row: 3 },
  ];
  const pointer = orderWithoutFullHeightPane(layout, "a", (ordinary, options) =>
    movePaneRelative(ordinary, "c", null, true, 2, options));
  const keyboard = orderWithoutFullHeightPane(layout, "a", (ordinary, options) =>
    movePaneByKey(ordinary, "c", "ArrowUp", true, options));
  expect(pointer.map(p => [p.id, p.row])).toEqual([["a", 0], ["b", 0], ["c", 2]]);
  expect(keyboard).toEqual(pointer);
  expect(pointer[0]).toBe(layout[0]);

  // The same rule applies when the vacated ordinary row was above, not below.
  const fromAbove = [layout[0], { ...layout[1], row: 1 as const }, layout[2]];
  const down = orderWithoutFullHeightPane(fromAbove, "a", (ordinary, options) =>
    movePaneByKey(ordinary, "b", "ArrowDown", true, options));
  expect(down.map(p => [p.id, p.row])).toEqual([["a", 0], ["b", 2], ["c", 3]]);
});
