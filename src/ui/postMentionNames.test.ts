import { describe, expect, it } from "vitest";
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildPostMentionNames } from "./postMentionNames";
import { formatReadablePost, unresolvedPostMentionUsernames } from "./postDisclosureText";
import { renderCompactPostPreview, renderPostSnippet, resolvePostHighlights } from "./postHelpers";
import { renderReadablePostParts } from "./postDisclosureRendering";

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
    expect(html).toContain('class="deck-inline-mention">@Aki Sato</span>');
    expect(html).toContain("</span> · @unresolved");
    expect(html).not.toContain("<mark");
  });
});

describe("native-style mention accents", () => {
  const names = buildPostMentionNames(users, "username", users.a);
  const html = (children: React.ReactNode) => renderToStaticMarkup(createElement(Fragment, null, children));

  it("uses color-only spans for known other users in standard, compact and search", () => {
    const post = "For @mika-header. @aki-header @channel @unknown @mika-header.extra";
    const terms = resolvePostHighlights("", users.a.username);
    const { parts, text } = formatReadablePost(post, terms, names);
    for (const rendered of [html(renderReadablePostParts(parts, text.length)),
      html(renderCompactPostPreview(post, terms, names)), html(renderPostSnippet(post, terms, "For", names))]) {
      expect(rendered).toContain('<span class="deck-inline-mention">@mika-header</span>.');
      expect(rendered.match(/class="deck-inline-mention"/g)).toHaveLength(1);
      expect(rendered).toContain('search-highlight--mention">@aki-header</mark>');
      expect(rendered).toContain('search-highlight--mention">@channel</mark>');
      expect(rendered).toContain('@unknown @mika-header.extra');
    }
  });

  it("keeps disabled self/broadcast highlights off, and lets a search hit win", () => {
    const terms = resolvePostHighlights("", users.a.username, {highlightOwnMentions: false, highlightBroadcastMentions: false});
    const raw = "@aki-header @all @mika-header";
    expect(html(renderCompactPostPreview(raw, terms, names))).toContain('@aki-header @all <span class="deck-inline-mention">');
    expect(html(renderPostSnippet(raw, ["mika"], "mika", names))).toContain('<mark class="search-highlight">mika</mark>');
  });

  it("looks up only unknown handles that render as prose, with a bounded result", () => {
    const code = String.fromCharCode(96) + "@code-only" + String.fromCharCode(96);
    const name = "**@resolve-me**";
    const raw = [name, " @AKI-HEADER @next. @next.", code, "https://example.test/@url", "mail@address",
      "[@label](https://example.test/@named)", "@all @channel @here"].join(" ");
    const shouldLookup = (username: string) => !names?.has(username);
    expect(unresolvedPostMentionUsernames(raw, shouldLookup, 20)).toEqual(["resolve-me", "next.", "next"]);
    expect(unresolvedPostMentionUsernames(raw, shouldLookup, 1)).toEqual(["resolve-me"]);
  });

  it("uses rendered Markdown boundaries for unknown users", () => {
    const raw = [
      "_@italic_ and __@strong__.",
      "A prefix stays whole: x_@not-a-token_.",
      "Markup splitting a handle is not a mention: @split**handle**.",
      "[@link-label](https://example.test/) and `@code-name`.",
    ].join("\n\n");
    expect(unresolvedPostMentionUsernames(raw, () => true, 32)).toEqual(["italic", "strong"]);
  });

  it("does not let a code block exhaust the search budget before visible mentions", () => {
    const code = "```text\n" + Array.from({length: 70}, (_, index) => "@code" + index).join(" ") + "\n```";
    expect(unresolvedPostMentionUsernames(code + "\n\n__@actual__", () => true, 1)).toEqual(["actual"]);
  });
});
