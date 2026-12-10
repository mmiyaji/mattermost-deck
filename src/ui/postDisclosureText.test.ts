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

  it("uses an ellipsis only if the last visible authored line continues", () => {
    expect(shouldShowPostEllipsis("第一行残り\n次の行", 3)).toBe(true);
    expect(shouldShowPostEllipsis("確認しました。  \n\n次の段落", 8)).toBe(false);
  });
});
