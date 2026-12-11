import { describe, expect, it } from "vitest";
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildPostMentionNames } from "./postMentionNames";
import { formatReadablePost } from "./postDisclosureText";
import { renderPostSnippet } from "./postHelpers";

const users = {
  a: { id: "a", username: "aki-header", first_name: "Aki", last_name: "Sato", nickname: "AkiQA" },
  m: { id: "m", username: "mika-header", first_name: "Mika", last_name: "Tanaka" },
};

describe("inline Mattermost mention names", () => {
  it("resolves the same display choice as post authors, keeping @ and punctuation", () => {
    const raw = "Hi @aki-header. @mika-header!";
    expect(formatReadablePost(raw, [], buildPostMentionNames(users, "full_name")).text).toBe("Hi @Aki Sato. @Mika Tanaka!");
    expect(formatReadablePost(raw, [], buildPostMentionNames(users, "nickname_full_name")).text).toBe("Hi @AkiQA. @Mika Tanaka!");
    expect(formatReadablePost(raw, [], buildPostMentionNames(users, "username")).text).toBe(raw);
  });

  it("reuses the original token for highlighting without touching codes, URLs, addresses or broadcasts", () => {
    const code = String.fromCharCode(96) + "@aki-header" + String.fromCharCode(96);
    const raw = "Bold **@aki-header**, " + code + " https://example.test/@aki-header mail@aki-header @aki-header.extra @channel";
    const formatted = formatReadablePost(raw, ["@aki-header", "@channel"], buildPostMentionNames(users, "full_name"));
    expect(formatted.text).toBe("Bold @Aki Sato, @aki-header https://example.test/@aki-header mail@aki-header @aki-header.extra @channel");
    expect(formatted.parts.filter(p => p.highlighted).map(p => p.value)).toEqual(["@Aki Sato", "@channel"]);
    expect(formatted.parts.filter(p => p.code).map(p => p.value)).toEqual(["@aki-header"]);
    expect(formatted.parts.filter(p => p.href).map(p => p.value)).toEqual(["https://example.test/@aki-header"]);
    expect(formatted.parts.every(p => formatted.text.slice(p.start, p.start + p.value.length) === p.value)).toBe(true);
  });

  it("shows the label in compact/search snippets without enabling disabled highlighting", () => {
    const html = renderToStaticMarkup(createElement(Fragment, null,
      renderPostSnippet("@aki-header · @unresolved", [], "unresolved", buildPostMentionNames(users, "full_name"))));
    expect(html).toContain("@Aki Sato · @unresolved");
    expect(html).not.toContain("<mark");
  });
});
