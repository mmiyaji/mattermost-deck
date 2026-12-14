import { deflateSync } from "node:zlib";

// Tiny lossless encodings of the same synthetic 16x16 split swatch.
// The streams are a TIFF Group 4 strip and a raw JPEG 2000 codestream.
const fax = "Mxf////wAQAQ";
const jp2 = "/0//UQApAAAAAAAQAAAAEAAAAAAAAAAAAAAAEAAAABAAAAAAAAAAAAABBwEB/1IADAAAAAEABAQEAAH/XAAQQEBISFBISFBISFBISFD/ZAAlAAFDcmVhdGVkIGJ5IE9wZW5KUEVHIHZlcnNpb24gMi41LjT/kAAKAAAAAAA0AAH/k8+0CAcfz8AIAGnPwBQI8UtdJc/AJBcsqIk6JhZXrcfaCAAhbgf6/9k=";

// Baseline JPEG, made from the same synthetic split swatch (RGB).
const jpeg = "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8qq/qor+Vev6qKAP/2Q==";
export const MIXED_PREVIEW_PAGE_COUNT = 9;

/** A small valid PDF, including a photo-sized 1-bit scan above the 12MP cap.
 * All stream lengths and offsets are byte counts, including compressed data. */
export function mixedPreviewPdf(overLimit = true): Blob {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", ""];
  const ref = (source: string) => objects.push(source) + " 0 R";
  const stream = (data: string, options = "") =>
    ref("<< " + options + " /Length " + data.length + " >>\nstream\n" + data + "\nendstream");
  const image = (data: Buffer, options: string) => stream(data.toString("latin1"),
    "/Type /XObject /Subtype /Image /ColorSpace /DeviceGray " + options);
  const font = ref("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const ccitt = image(Buffer.from(fax, "base64"), "/Width 16 /Height 16 /BitsPerComponent 1 " +
    "/Filter /CCITTFaxDecode /DecodeParms << /K -1 /Columns 16 /Rows 16 /BlackIs1 true >>");
  const jpx = image(Buffer.from(jp2, "base64"), "/Width 16 /Height 16 /BitsPerComponent 8 /Filter /JPXDecode");
  const dct = stream(Buffer.from(jpeg, "base64").toString("latin1"),
    "/Type /XObject /Subtype /Image /ColorSpace /DeviceRGB /Width 16 /Height 16 /BitsPerComponent 8 /Filter /DCTDecode");
  // A 7.1 MP grayscale source must render even when the worker downsamples it.
  const stripeRow = Buffer.alloc(2304, 255); stripeRow.fill(0, 0, stripeRow.length / 2);
  const stripes = Buffer.alloc(2304 * 3072); stripes.fill(stripeRow);
  const largeScan = image(deflateSync(stripes), "/Width 2304 /Height 3072 /BitsPerComponent 8 /Filter /FlateDecode");
  const scan = overLimit
    ? image(deflateSync(Buffer.alloc(4032 * 3024 / 8, 0x55)), "/Width 4032 /Height 3024 /BitsPerComponent 1 /Filter /FlateDecode")
    : jpx;
  const page = (content: string, source?: string) => ref("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 320 160] " +
    "/Resources << /Font << /F1 " + font + " >> " + (source ? "/XObject << /Scan " + source + " >>" : "") +
    " >> /Contents " + stream(content) + " >>");
  const draw = "q 320 0 0 120 0 20 cm /Scan Do Q";
  const pages = [
    page("0 0 1 rg 10 20 300 120 re f BT /F1 12 Tf 20 145 Td (First) Tj ET"),
    page(draw, ccitt),
    page(draw, jpx),
    page(draw + " BT /F1 12 Tf 20 145 Td (Caption must not appear alone) Tj ET", scan),
    page(""),
    page(draw, scan),
    page("1 0 0 rg 10 20 300 120 re f BT /F1 12 Tf 20 145 Td (Red) Tj ET"),
    page(draw, dct),
    page(draw, largeScan),
  ];
  objects[1] = "<< /Type /Pages /Kids [" + pages.join(" ") + "] /Count " + pages.length + " >>";
  return previewPdf(objects);
}

/** Zoom on one small corner of a 9.4 MP scan. Each original stripe is
 * exactly 6 output pixels at the 1560px render cap (CropBox width 260). */
export function croppedFineScanPdf(): Blob {
  const dimension = 3072;
  const rows = Buffer.alloc(dimension * dimension);
  const stripeRow = Buffer.alloc(dimension);
  for (let x = 1; x < dimension; x += 2) stripeRow[x] = 255;
  rows.fill(stripeRow);
  const raster = deflateSync(rows).toString("latin1");
  const content = "q 3072 0 0 3072 0 0 cm /FineScan Do Q";
  const stream = (data: string, dictionary = "") =>
    "<< " + dictionary + " /Length " + data.length + " >>\nstream\n" + data + "\nendstream";
  return previewPdf([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 3072 3072] /CropBox [1024 1024 1284 1284] " +
      "/Resources << /XObject << /FineScan 5 0 R >> >> /Contents 4 0 R >>",
    stream(content),
    stream(raster, "/Type /XObject /Subtype /Image /Width 3072 /Height 3072 /ColorSpace /DeviceGray " +
      "/BitsPerComponent 8 /Interpolate false /Filter /FlateDecode"),
  ]);
}

function previewPdf(objects: string[]): Blob {
  let body = "%PDF-1.5\n";
  const offsets = objects.map((value, index) => {
    const offset = body.length;
    body += (index + 1) + " 0 obj\n" + value + "\nendobj\n";
    return String(offset).padStart(10, "0") + " 00000 n \n";
  });
  const xref = body.length;
  body += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n" + offsets.join("");
  body += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return new Blob([Buffer.from(body, "latin1")], { type: "application/pdf" });
}
