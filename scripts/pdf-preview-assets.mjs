import { createHash } from "node:crypto";
import { transform } from "esbuild";

export const pdfDecoders = ["jbig2_nowasm_fallback.js", "openjpeg_nowasm_fallback.js"];
export const pdfDecoderLicenses = ["LICENSE_JBIG2", "LICENSE_OPENJPEG", "LICENSE_PDFJS_JBIG2", "LICENSE_PDFJS_OPENJPEG"];

// The public render promise can resolve even when the evaluator omitted an
// image (including with stopAtErrors). Signal the omission *before* it sends
// the final operator list / null image, on that document's own Worker port.
// Work from readable upstream source; fail closed on any dependency drift.
export async function buildPreviewWorker(source) {
  const hash = createHash("sha256").update(source).digest("hex");
  if (hash !== "8336aabf764cb08c818555a2fd2545e4fed10837146de927564875c93b3c4f83") {
    throw new Error("Review the PDF.js 6.5.438 image omission guards before updating the renderer");
  }
  const notify = "globalThis.postMessage({ deckPdfImageOmitted: this.pageIndex });";
  function insertBefore(anchor, statement = notify) {
    if (source.split(anchor).length !== 2) throw new Error("Unexpected PDF.js image guard: " + anchor);
    source = source.replace(anchor, statement + "\n" + anchor);
  }
  insertBefore('warn("Image dimensions are missing, or not numbers.");');
  insertBefore('const msg = "Image exceeded maximum allowed size and was removed.";');
  insertBefore('const msg = `Unable to decode inline image: "${reason}".`;');
  insertBefore("const transfers = imgData ? [imgData.bitmap || imgData.data.buffer] : null;",
    "if (!imgData) " + notify);
  // A Deck page is read back to PNG, not presented on these worker canvases.
  // Keep the pixel upload/readback stages in software but retain PDF.js's
  // transferable bitmap and native image decoder paths.
  function preferSoftwareCanvas(anchor) {
    if (source.split(anchor).length !== 2) throw new Error("Unexpected PDF.js scan canvas: " + anchor);
    source = source.replace(anchor, anchor.replace('getContext("2d")', 'getContext("2d", { willReadFrequently: true })'));
  }
  preferSoftwareCanvas('const ctx = canvas.getContext("2d");\n      const imgData = ctx.createImageData(width, height);');
  preferSoftwareCanvas('ctx = canvas.getContext("2d");\n      canvasImgData = ctx.createImageData(drawWidth, drawHeight);');
  preferSoftwareCanvas('const ctx = canvas.getContext("2d");\n    let imgData;');
  preferSoftwareCanvas('const ctx = canvas.getContext("2d");\n      ctx.drawImage(bitmap, 0, 0, prevWidth, prevHeight, 0, 0, newWidth, newHeight);');
  const { code } = await transform(source, { format: "esm", target: "chrome120", minify: true, legalComments: "inline" });
  // esbuild does not treat Mozilla's @licstart notice as a legal comment.
  const notice = source.slice(0, source.indexOf("*/") + 2);
  return notice + "\n/*! Mattermost Deck modifies PDF.js 6.5.438 to signal omitted page images. */\n" + code;
}
