import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { renderHighlightedTextFromTerms, resolveHighlightTerms } from "./postHelpers";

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
