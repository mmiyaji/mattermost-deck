import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { renderHighlightedTextFromTerms, renderPostSnippet, resolveHighlightTerms, resolvePostHighlights } from "./postHelpers";

import { withSearchHighlights } from "./postHighlights";
import { formatReadablePost } from "./postDisclosureText";
import { renderReadablePostParts } from "./postDisclosureRendering";

describe("post highlight weight", () => {
  const toHtml = (node: React.ReactNode) => renderToStaticMarkup(React.createElement(React.Fragment, null, node));
  const mark = 'class="search-highlight search-highlight--mention"';

  it("uses normal weight for automatic mentions but leaves search and custom keywords bold", () => {
    const base = resolvePostHighlights("handoff", "Alice");
    const text = "@ALICE @here handoff";
    expect(toHtml(renderPostSnippet(text, base))).toContain('<mark ' + mark + '>@ALICE</mark>');
    expect(toHtml(renderPostSnippet(text, base))).toContain('<mark class="search-highlight">handoff</mark>');
    const searched = toHtml(renderPostSnippet(text, withSearchHighlights(base, ["@ALICE"]), "@ALICE"));
    expect(searched).toContain('<mark class="search-highlight">@ALICE</mark>');
    expect(searched).toContain('<mark ' + mark + '>@here</mark>');
    const explicit = toHtml(renderPostSnippet(text, resolvePostHighlights("@alice", "alice")));
    expect(explicit).toContain('<mark class="search-highlight">@ALICE</mark>');
  });

  it("preserves authored Markdown bold, display names and split formatting in readable posts", () => {
    const base = resolvePostHighlights("handoff", "alice");
    const message = "**@alice** @a**lice** handoff";
    const part = formatReadablePost(message, base, new Map([["alice", {label: "@Alice Example", otherUser: false}]]));
    const rendered = toHtml(renderReadablePostParts(part.parts, part.text.length));
    expect(rendered).toContain('<strong><mark ' + mark + '>@Alice Example</mark></strong>');
    expect(rendered).toContain('<mark ' + mark + '>@a</mark><strong><mark ' + mark + '>lice</mark></strong>');
    expect(rendered).toContain('<mark class="search-highlight">handoff</mark>');
    expect(part.parts.map(item => item.value).join("")).toBe(part.text);
  });
});

describe("resolveHighlightTerms", () => {
  it("keeps default mentions with or without additional keywords", () => {
    expect(resolveHighlightTerms("", "alice")).toEqual(["@alice", "@all", "@here", "@channel"]);
    expect(resolveHighlightTerms("deploy、error，incident", "alice"))
      .toEqual(["@alice", "@all", "@here", "@channel", "deploy", "error", "incident"]);
  });

  it("still resolves broadcast mentions when the username is not known", () => {
    expect(resolveHighlightTerms("deploy", null)).toEqual(["@all", "@here", "@channel", "deploy"]);
  });

  it("does not couple either mention switch to the other switch or keywords", () => {
    expect(resolveHighlightTerms("deploy", "alice", { highlightOwnMentions: false }))
      .toEqual(["@all", "@here", "@channel", "deploy"]);
    expect(resolveHighlightTerms("deploy", "alice", { highlightBroadcastMentions: false }))
      .toEqual(["@alice", "deploy"]);
    expect(resolveHighlightTerms("deploy", "alice", { highlightOwnMentions: false, highlightBroadcastMentions: false }))
      .toEqual(["deploy"]);
  });

  it("does not mistake a longer user name for a broadcast mention", () => {
    const text = "@allister @all-hands @all.hands ops@all @all. (@here) @channel deploy";
    const terms = resolveHighlightTerms("deploy", "allister", { highlightOwnMentions: false });
    const html = renderToStaticMarkup(React.createElement(React.Fragment, null, renderHighlightedTextFromTerms(text, terms)));
    expect([...html.matchAll(/<mark[^>]*>([^<]+)<\/mark>/g)].map(match => match[1]))
      .toEqual(["@all", "@here", "@channel", "deploy"]);
  });

  it("deduplicates without dropping any explicitly added keyword", () => {
    expect(resolveHighlightTerms("deploy,DEPLOY,@ALL", "alice"))
      .toEqual(["@alice", "@all", "@here", "@channel", "deploy"]);
    expect(resolveHighlightTerms("@all", "alice", { highlightBroadcastMentions: false }))
      .toEqual(["@alice", "@all"]);
  });
});
