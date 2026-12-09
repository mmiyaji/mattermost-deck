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

  it("uses an ellipsis only if the last visible authored line continues", () => {
    expect(shouldShowPostEllipsis("第一行残り\n次の行", 3)).toBe(true);
    expect(shouldShowPostEllipsis("確認しました。  \n\n次の段落", 8)).toBe(false);
  });
});