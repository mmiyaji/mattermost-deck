import { describe, expect, it } from "vitest";
import { FileTypeIcon, getAttachmentIconKind, IconFileImage, IconFileSlides } from "./fileIcons";

describe("attachment card illustrations", () => {
  it.each([
    ["application/zip", ".PPTX", "slides"],
    ["application/vnd.oasis.opendocument.presentation", "", "slides"],
    ["application/vnd.apple.keynote", "key", "slides"],
    ["application/octet-stream", "key", "generic"],
    ["application/zip", "xlsx", "spreadsheet"],
    ["text/tab-separated-values", "", "spreadsheet"],
    ["text/plain", "TSV", "spreadsheet"],
    ["text/plain", "js", "code"],
    ["text/css; charset=UTF-8", "css", "code"],
    ["application/json", "", "code"],
    ["application/x-tar", "", "archive"],
    ["application/octet-stream", "7z", "archive"],
    ["application/vnd.ms-word", "doc", "text"],
    ["text/plain", "readme", "text"],
    ["application/octet-stream", "heic", "image"],
    ["image/png", "PNG", "image"],
    ["video/mp4", "", "video"],
    ["application/octet-stream", "mp3", "audio"],
    ["application/pdf", "", "pdf"],
    ["application/octet-stream", "unknown", "generic"],
  ])("renders the appropriate kind for %s / %s", (mime, ext, kind) => {
    expect(getAttachmentIconKind(mime, ext)).toBe(kind);
  });

  it("renders distinct image and slide icons rather than the generic file icon", () => {
    expect(FileTypeIcon({ mimeType: "image/webp", extension: "webp" }).type).toBe(IconFileImage);
    expect(FileTypeIcon({ mimeType: "application/zip", extension: "pptx" }).type).toBe(IconFileSlides);
  });
});
