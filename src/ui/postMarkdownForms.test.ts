import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { renderReadablePostParts } from "./postDisclosureRendering";
import { formatReadablePost, getCollapsedTableEnd } from "./postDisclosureText";
import { mayHavePostMarkdownBlock } from "./postMarkdown";

function render(message: string, inline = false, showTables = true): string {
  const formatted = formatReadablePost(message, []);
  const end = showTables ? formatted.text.length : getCollapsedTableEnd(formatted) ?? formatted.text.length;
  return renderToStaticMarkup(createElement(Fragment, null, ...renderReadablePostParts(formatted.parts, end, inline, 0, false, showTables)));
}

describe("expanded Markdown forms", () => {
  it("recognizes both styles of headings and nests a numbered list inside a quotation", () => {
    const html = render("# Release **status**\n\nHeading\n-------\n\n> ~~Superseded~~\n>\n> 3. New plan\n>    > Clarification");
    expect(html).toContain('<h1 class="deck-markdown-heading">Release <strong>status</strong></h1>');
    expect(html).toContain('<h2 class="deck-markdown-heading">Heading</h2>');
    expect(html).toContain('<blockquote class="deck-markdown-quote"><p class="deck-markdown-paragraph"><s>Superseded</s></p>');
    expect(html).toContain('<ol class="deck-markdown-list" start="3"><li>New plan');
    expect(html).toContain('Clarification</p></blockquote></li></ol></blockquote>');
  });

  it("shows ordered, nested and unchecked task states without interpreting escaped markers or code", () => {
    const code = String.fromCharCode(96).repeat(3);
    const message = "3. [x] Fixed\n   - [ ] Review\n4. \\[X] Written literally\n\n" + code + "\n- [x] code\n" + code;
    const html = render(message);
    expect(html.match(/<input/g)).toHaveLength(2);
    expect(html).toMatch(/<input[^>]*disabled=""[^>]*aria-label="Fixed"[^>]*checked=""/);
    expect(html).toMatch(/<input[^>]*disabled=""[^>]*aria-label="Review"[^>]*>/);
    expect(html).toMatch(/<li>\[X\] Written literally<\/li>/);
    expect(html).toContain("- [x] code");
    const compact = render(message, true);
    expect(compact).toContain("\u2611 Fixed");
    expect(compact).toContain("\u2610 Review");
    expect(compact).not.toMatch(/<input|<table|<ul|<ol|<pre/);
  });

  it("creates a header-only flattened preview, then keeps semantic cells, alignment and safe links when opened", () => {
    const message = "| System | Owner | State |\n| --- | :---: | ---: |\n| A \\| B | | [Open](https://example.invalid/run) |\n\nTail";
    expect(mayHavePostMarkdownBlock(message)).toBe(true);
    const formatted = formatReadablePost(message, []);
    expect(getCollapsedTableEnd(formatted)).toBe("System | Owner | State".length);
    const preview = render(message, false, false);
    expect(preview).toBe("System | Owner | State");
    const html = render(message);
    expect(html).toContain('<thead><tr><th scope="col">System</th><th style="text-align:center" scope="col">Owner</th>');
    expect(html).toContain('<td>A | B</td><td style="text-align:center"></td>');
    expect(html).toContain('href="https://example.invalid/run"');
    expect(html).toContain('</table></div>');
    expect(html.endsWith("Tail")).toBe(true);
  });

  it("keeps header-only tables expandable, retains content outside the table, and supports rows without outside pipes", () => {
    const headerOnly = formatReadablePost("Left   |   Right\n:----- | -----:", []);
    expect(getCollapsedTableEnd(headerOnly)).toBe("Left | Right".length);
    const message = "## Status\n\nLeft | Right\n---- | ----\nA | B\n\n> final";
    const html = render(message);
    const preview = render(message, false, false);
    expect(html).toContain("<td>A</td><td>B</td>");
    expect(html).toContain('final</p></blockquote>');
    expect(preview).toContain('Left | Right');
    expect(preview).not.toContain("<table");
    expect(preview).not.toContain("final");
  });

  it("keeps images, raw HTML and unsafe reference text inert anywhere in a table or quote", () => {
    const html = render("| Document | Detail |\n| --- | --- |\n| ![Preview](https://example.invalid/image) | <b>example</b> |\n\n> ~~[mail](mailto:example@example.invalid)~~");
    expect(html).not.toMatch(/<img|<b>|href="mailto/);
    expect(html).toContain("&lt;b&gt;example&lt;/b&gt;");
    expect(html).toContain("[mail]");
  });
});
