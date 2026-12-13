export const PDF_PORT = "mattermost-deck:pdf-viewer:v1";
export const PDF_TARGET = "mattermost-deck:offscreen-pdf";
export const MAX_PDF_BYTES = 12 * 1024 * 1024;
export const MAX_PAGE_WIDTH = 1560;
export const MAX_PAGE_PIXELS = 2_500_000;
export const MAX_PDF_BASE64 = Math.ceil(MAX_PDF_BYTES / 3) * 4;

export type PdfCommand =
  | { action: "open"; data: string }
  | { action: "render"; page: number; width: number };
export type PdfResult =
  | { ok: true; pages: number }
  | { ok: true; image: string }
  | { ok: false; failure: "incomplete"; page: number }
  | { ok: false; failure: "unavailable" | "password" };

export function isPdfCommand(value: unknown): value is PdfCommand {
  if (!value || typeof value !== "object") return false;
  const command = value as Record<string, unknown>;
  return command.action === "open"
    ? typeof command.data === "string" && command.data.length > 0 && command.data.length <= MAX_PDF_BASE64
    : command.action === "render" && typeof command.page === "number" && Number.isInteger(command.page) && command.page >= 1 &&
      typeof command.width === "number" && Number.isInteger(command.width) && command.width >= 32 && command.width <= MAX_PAGE_WIDTH;
}
