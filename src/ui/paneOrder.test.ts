import { expect, it } from "vitest";
import { movePaneRelative, movePaneByKey, initialisePaneRows, balancePaneRows, compactExtraPaneRows } from "./paneOrder";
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
