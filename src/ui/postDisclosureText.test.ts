import { describe, expect, it } from "vitest";
import { formatReadablePost, shouldShowPostEllipsis } from "./postDisclosureText";

describe("readable post text", () => {
  it("retains paragraphs, indentation, composed emoji and literal markup", () => {
    const message = "一行目👩🏽‍💻ぴ".normalize("NFD") + "\r\n\r\n  次の行 :slightly_smiling_face: <b>text</b>";
    const expected = message.replaceAll("\r\n", "\n").replace(":slightly_smiling_face:", "🙂");
    const formatted = formatReadablePost(message, ["次の行", "🙂"]);
    expect(formatted.text).toBe(expected);
    expect(formatted.parts.filter(part => part.highlighted).map(part => part.value)).toEqual(["次の行", "🙂"]);
    for (const part of formatted.parts) {
      expect(expected.slice(part.start, part.start + part.value.length)).toBe(part.value);
    }
  });

  it("keeps the complete display text and destination of safe HTTP links", () => {
    const url = "https://example.invalid/releases/" + "a".repeat(150);
    const formatted = formatReadablePost("First: " + url + "。\nNext: javascript:alert(1)", []);
    expect(formatted.text).toBe("First: " + url + "。\nNext: javascript:alert(1)");
    expect(formatted.parts.filter(part => part.href)).toEqual([{ value: url, start: 7, href: url }]);
  });

  it("highlights only complete mentions, including across inline formatting boundaries", () => {
    const text = "@allison @all-hands @here.example ops@here.example @all**ison**. **@HERE**, @all. **release**!";
    const result = formatReadablePost(text, ["@all", "@here", "release"]);
    expect(result.text).toBe("@allison @all-hands @here.example ops@here.example @allison. @HERE, @all. release!");
    expect(result.parts.filter(part => part.highlighted).map(({ value, tags }) => [value, tags])).toEqual([
      ["@HERE", ["strong"]], ["@all", undefined], ["release", ["strong"]],
    ]);
    expect(result.parts.map(part => part.value).join("")).toBe(result.text);
  });

  it("renders supported formatting while keeping all code verbatim", () => {
    const fence = "`".repeat(3);
    const message = "A **bold and _nested_** line, with `@all :smile: https://example.invalid`.\n" +
      fence + "js\n  **literal**\n  <img src=x>\n" + fence + "\nAfter";
    const rendered = formatReadablePost(message, ["bold", "@all"]);
    expect(rendered.text).toBe("A bold and nested line, with @all :smile: https://example.invalid.\n  **literal**\n  <img src=x>\nAfter");
    expect(rendered.parts.filter(part => part.code).map(part => ({ value: part.value, code: part.code }))).toEqual([
      { value: "@all :smile: https://example.invalid", code: "inline" },
      { value: "  **literal**\n  <img src=x>", code: "block" },
    ]);
    expect(rendered.parts.find(part => part.value === "nested")?.tags).toEqual(["strong", "em"]);
    expect(rendered.parts.filter(part => part.highlighted).map(part => part.value)).toEqual(["bold"]);
    expect(rendered.parts.filter(part => part.href)).toHaveLength(0);
  });

  it("treats unsupported links, images and HTML as text", () => {
    const message = "[label](javascript:alert(1)) ![picture](data:text/html,demo) <img src=x> \\*escaped*";
    const rendered = formatReadablePost(message, []);
    expect(rendered.text).toBe(message.replace("\\*", "*"));
    expect(rendered.parts.some(part => part.href || part.tags || part.code)).toBe(false);
    const giant = "**" + "x".repeat(33000) + "**";
    expect(formatReadablePost(giant, []).text).toBe(giant);
  });


  it("preserves nested list structure, ordered starts and inline formatting", () => {
    const result = formatReadablePost("Intro\n\n- **First**\n  - Nested\n- Second\n\n3. Third\n4. Fourth\n\nOutro", ["first"]);
    expect(result.text).toContain("Intro\n\n• First\n• Nested\n• Second\n3. Third\n4. Fourth");
    expect(result.text.endsWith("Outro")).toBe(true);
    const item = (value: string) => result.parts.find(part => part.value.trim() === value);
    expect(item("First")).toMatchObject({ tags: ["strong"], highlighted: true, list: [{ item: 0 }] });
    expect(item("Nested")?.list).toHaveLength(2);
    expect(item("Second")).toMatchObject({ list: [{ item: 1 }] });
    expect(item("Third")).toMatchObject({ list: [{ start: 3, item: 0 }] });
    expect(item("Fourth")).toMatchObject({ list: [{ start: 3, item: 1 }] });
    expect(result.parts.map(part => part.value).join("")).toBe(result.text);
    for (const part of result.parts) expect(result.text.slice(part.start, part.start + part.value.length)).toBe(part.value);
  });

  it("keeps a formatted link label and one absolute destination without activating other schemes", () => {
    const result = formatReadablePost("[**Release** notes](https://example.invalid/notes(v2)) [mail](mailto:test@example.invalid) [local](/relative)", ["Release"]);
    expect(result.text).toBe("Release notes [mail](mailto:test@example.invalid) [local](/relative)");
    const links = result.parts.filter(part => part.href);
    expect(links.map(part => part.value)).toEqual(["Release", " notes"]);
    expect(links[0]).toMatchObject({ tags: ["strong"], href: "https://example.invalid/notes(v2)" });
    expect(links[1].linkId).toBe(links[0].linkId);
    expect(result.parts.some(part => part.highlighted)).toBe(false);
  });

  it("does not parse list or link syntax in fences or make Markdown images active", () => {
    const fence = String.fromCharCode(96).repeat(3);
    const message = fence + "\n  - [example](https://example.invalid)\n" + fence + "\n\n![alt](https://example.invalid/a.png)";
    const result = formatReadablePost(message, []);
    expect(result.parts.find(part => part.code === "block")?.value).toBe("  - [example](https://example.invalid)");
    expect(result.parts.some(part => part.list || part.linkId !== undefined)).toBe(false);
    expect(result.text).toContain("![alt](https://example.invalid/a.png)");
  });

  it("uses an ellipsis only if the last visible authored line continues", () => {
    expect(shouldShowPostEllipsis("第一行残り\n次の行", 3)).toBe(true);
    expect(shouldShowPostEllipsis("確認しました。  \n\n次の段落", 8)).toBe(false);
  });
});
