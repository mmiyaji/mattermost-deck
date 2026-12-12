import { describe, expect, it } from "vitest";
import { codeLanguage, highlightPostCode } from "./postCodeHighlight";
import { formatReadablePost } from "./postDisclosureText";

describe("code fence highlighting", () => {
  it.each([
    ["const reply = 42;\nconsole.log(reply);", "javascript"],
    ["interface Pane {\n  width: number;\n}", "typescript"],
    ["def greet(name):\n    print(name)", "python"],
    ['{"info":"sample","rows":2}', "json"],
    ["SELECT name FROM users WHERE id = 10;", "sql"],
    ["Get-ChildItem -LiteralPath 'demo'", "powershell"],
    ["git diff --stat", "bash"],
    ["$ npm run check", "shell"],
    ["service:\n  enabled: true\n  port: 443", "yaml"],
    ["<button disabled>sample</button>", "xml"],
    ["--- a/x\n+++ b/x\n-no\n+yes", "diff"],
  ] as const)("identifies %s conservatively", (source, language) => {
    expect(codeLanguage(source)).toBe(language);
    const segments = highlightPostCode(source);
    expect(segments?.some(segment => segment.tone)).toBe(true);
    expect(segments?.map(segment => segment.text).join("")).toBe(source);
  });

  it("prioritizes a supported fence tag, and leaves explicit plain or unknown tags unchanged", () => {
    const code = "SELECT name FROM users";
    expect(codeLanguage(code, "ts")).toBe("typescript");
    for (const hint of ["text", "txt", "plaintext", "unsupported", "__proto__", "constructor"]) {
      expect(highlightPostCode(code, hint)).toBeNull();
    }
    expect(highlightPostCode("A plain note:\n  Deploy later")).toBeNull();
    expect(highlightPostCode("2026-12-12T12:00:00 [INFO] Loaded file")).toBeNull();
  });

  it("does not alter a single character or interpret code as post HTML", () => {
    const text = " \tconst literal = '<img src=\"x\" onerror=\"bad()\"> @all :smile:';  \n\n";
    const segments = highlightPostCode(text, "js");
    expect(segments?.map(segment => segment.text).join("")).toBe(text);
    expect(segments?.find(segment => segment.text.includes("<img"))?.tone).toBe("string");
  });

  it("limits long code and dense fences", () => {
    expect(highlightPostCode("const foo = 1;\n".repeat(600), "js")).toBeNull();
    expect(highlightPostCode("const foo = 1;\n".repeat(150))).toBeNull();
    expect(highlightPostCode("const foo = 1;\n".repeat(200), "js")).toBeNull();
  });

  it("preserves the fence language through nested Markdown and disclosure parts only", () => {
    const marks = String.fromCharCode(96).repeat(3);
    const message = [
      marks + "TS meta", "const a = 1;", marks, "",
      "> " + marks + "py", "> print(42)", "> " + marks, "",
      marks, "git diff --stat", marks, "",
      "Inline: " + String.fromCharCode(96) + "token" + String.fromCharCode(96),
    ].join("\n");
    const { parts } = formatReadablePost(message, []);
    expect(parts.filter(part => part.code).map(part => [part.code, part.codeLanguage, part.value])).toEqual([
      ["block", "ts", "const a = 1;"], ["block", "py", "print(42)"],
      ["block", undefined, "git diff --stat"], ["inline", undefined, "token"],
    ]);
  });
});
