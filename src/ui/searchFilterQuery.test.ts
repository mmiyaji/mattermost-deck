import { describe, expect, it } from "vitest";
import { addSearchFilter, normalizeSearchFilterValue, readSearchFilters, removeSearchFilter, type SearchFilterKind } from "./searchFilterQuery";

describe("Mattermost search filter query", () => {
  it("recognizes the native flags, alias, optional spaces, prefixes and casing", () => {
    const query = '調査\tFRoM: @Aki.Header channel:~Off-Topic after: 2024-2-9 before:2024-03-01';
    expect(readSearchFilters(query).map(({ kind, value, raw }) => ({ kind, value, raw }))).toEqual([
      { kind: "from", value: "aki.header", raw: "FRoM: @Aki.Header" },
      { kind: "in", value: "off-topic", raw: "channel:~Off-Topic" },
      { kind: "after", value: "2024-02-09", raw: "after: 2024-2-9" },
      { kind: "before", value: "2024-03-01", raw: "before:2024-03-01" },
    ]);
  });

  it("keeps quotes, exclusions, unknown flags, URLs and partial input in the raw query", () => {
    const source = [
      '"from:mika in:fake"',
      '-"after:2024-01-01 before:2024-01-02"',
      '-in:private -from: bob',
      'prefixfrom:foo https://example.test/in:news',
      'on:2024-08-01 ext:pdf',
      'in:"Project Archive"',
      "from:actual",
      "in:",
    ].join(" ");
    expect(readSearchFilters(source).map(({ raw }) => raw)).toEqual(["from:actual"]);
    expect(addSearchFilter(source, "in", "#news")).toBe("in:news " + source);
  });

  it("reads a single explicitly quoted identifier but never a quoted loose word", () => {
    const query = '"from:bob" from: "alice" "in:project" in:"off-topic"';
    const result = readSearchFilters(query);
    expect(result.map(({ kind, value }) => [kind, value])).toEqual([["from", "alice"], ["in", "off-topic"]]);
    expect(removeSearchFilter(query, result[0])).toBe('"from:bob" "in:project" in:"off-topic"');
  });

  it("does not turn an unfinished or escaped quotation into a filter", () => {
    const query = String.raw`release "literal escaped \" from:alice" in:docs "from:other`;
    expect(readSearchFilters(query).map(({ raw }) => raw)).toEqual(["in:docs"]);
    expect(addSearchFilter(query, "from", "aki")).toBe("from:aki " + query);
  });

  it("does not treat another flag's argument as a standalone chip", () => {
    const source = "release -on: from:foo ext: in:baz from:valid";
    expect(readSearchFilters(source).map(({ raw }) => raw)).toEqual(["from:valid"]);
  });

  it("appends just the selected identifier and keeps other positive values", () => {
    const source = ' release  "from:mika" -in:news from:bob ';
    const next = addSearchFilter(source, "from", "@Aki.Header");
    expect(next).toBe(source + "from:aki.header");
    expect(addSearchFilter(next, "from", "AKI.HEADER")).toBe(next);
    expect(addSearchFilter(next, "in", "#Town-Square")).toBe(next + " in:town-square");
    expect(addSearchFilter("", "in", "off-topic")).toBe("in:off-topic");
  });

  it("uses the last positive date bound and leaves manual clauses around it intact", () => {
    const query = '"before:2024-01-01" before:2024-05-01 -after:2024-02-01 before: 2024-08-01 in:news';
    const newBound = '"before:2024-01-01" before:2024-05-01 -after:2024-02-01 before:2024-07-31 in:news';
    expect(addSearchFilter(query, "before", "2024-7-31")).toBe(newBound);
    expect(addSearchFilter(newBound, "before", "2024-07-31")).toBe(newBound);
    expect(addSearchFilter(newBound, "after", "2024-02-01")).toBe(newBound + " after:2024-02-01");
  });

  it("removes exactly the selected occurrence without reserializing terms", () => {
    const query = '  exact  "a from:fake"\tfrom:alice  in:channel from: bob   on:2024-03-05  ';
    const [alice, channel, bob] = readSearchFilters(query);
    expect(removeSearchFilter(query, alice)).toBe('  exact  "a from:fake"\tin:channel from: bob   on:2024-03-05  ');
    expect(removeSearchFilter(query, channel)).toBe('  exact  "a from:fake"\tfrom:alice  from: bob   on:2024-03-05  ');
    expect(removeSearchFilter(query, bob)).toBe('  exact  "a from:fake"\tfrom:alice  in:channel on:2024-03-05  ');
    expect(removeSearchFilter(query, { ...alice, start: 0, end: alice.end - alice.start })).toBe(query);
    const exact = "from:alice";
    expect(removeSearchFilter(exact, readSearchFilters(exact)[0])).toBe("");
    expect(removeSearchFilter(" " + exact + " ", readSearchFilters(exact)[0])).toBe(" " + exact + " ");
  });

  it("guards an input changed after the chip was rendered, even at the same span", () => {
    const original = "q from:alice q";
    const quoted = '" from:alice "';
    expect(removeSearchFilter(quoted, readSearchFilters(original)[0])).toBe(quoted);
  });

  it.each<[SearchFilterKind, string, string | null]>([
    ["from", "@Aki.Sato", "aki.sato"],
    ["from", "remote_user:abc", "remote_user:abc"],
    ["from", "name in:injected", null],
    ["from", "display name", null],
    ["in", "~channel-123", "channel-123"],
    ["in", "not/a/slug", null],
    ["in", "private\nfrom:alice", null],
    ["in", 'channel"escaped"', null],
    ["after", "2024-2-29", "2024-02-29"],
    ["after", "2000-02-29", "2000-02-29"],
    ["before", "1900-02-29", null],
    ["before", "2025-02-29", null],
    ["before", "2025-04-31", null],
    ["before", "2025-13-01", null],
    ["before", "2025-04-00", null],
    ["before", "0000-01-02", null],
    ["before", "today", null],
    ["before", "2026/01/02", null],
  ])("normalizes only safe %s values: %s", (kind, input, expected) => {
    expect(normalizeSearchFilterValue(kind, input)).toBe(expected);
    if (expected === null) expect(addSearchFilter("unchanged", kind, input)).toBe("unchanged");
  });
});
