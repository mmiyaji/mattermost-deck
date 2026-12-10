import { normaliseTimeZone } from "../mattermost/clockPreferences";
import type { MattermostThemeStyle } from "./mattermostTheme";
import { normaliseServerUrl } from "./settings";

export const APPEARANCE_PREVIEW_MESSAGE = "mattermost-deck:read-appearance-preview-v1";

export interface AppearancePreviewScope {
  serverUrl: string;
  profileId: string;
}

export interface LiveAppearancePreview {
  hour12: boolean;
  timeZone?: string;
  theme?: MattermostThemeStyle;
}

const PREVIEW_COLOR_TOKENS = [
  "--deck-bg", "--deck-panel", "--deck-card", "--deck-border", "--deck-border-strong",
  "--deck-text", "--deck-text-soft", "--deck-text-faint", "--deck-accent",
] as const;

function readPreviewTheme(value: unknown): MattermostThemeStyle | undefined {
  if (!value || typeof value !== "object") return;
  const source = value as Record<string, unknown>;
  const colors: MattermostThemeStyle = {};
  for (const key of PREVIEW_COLOR_TOKENS) {
    const color = source[key];
    // Never pass arbitrary style keys, external resources or references to
    // Options-page variables from the host page into the extension document.
    if (typeof color !== "string" || color.length > 160 ||
      !/^(?:#[0-9a-f]+|[a-z]+|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([0-9a-z.,%+/\s-]+\))$/i.test(color) ||
      /^(?:inherit|initial|unset|revert|currentcolor)$/i.test(color) || !CSS.supports("color", color)) continue;
    colors[key] = color;
  }
  return colors["--deck-bg"] && colors["--deck-panel"] && colors["--deck-text"] ? colors : undefined;
}

export function readLiveAppearancePreviewReply(value: unknown, scope: AppearancePreviewScope): LiveAppearancePreview | undefined {
  if (!value || typeof value !== "object") return;
  const reply = value as Record<string, unknown>;
  if (reply.serverUrl !== scope.serverUrl || reply.profileId !== scope.profileId || typeof reply.hour12 !== "boolean") return;
  return { hour12: reply.hour12, timeZone: normaliseTimeZone(reply.timeZone), theme: readPreviewTheme(reply.theme) };
}

export function listenForAppearancePreview(scope: AppearancePreviewScope, getPreview: () => LiveAppearancePreview): () => void {
  if (!scope.serverUrl || !scope.profileId || !chrome.runtime?.onMessage) return () => {};
  const optionsUrl = new URL(chrome.runtime.getURL("options.html"));
  const listen = (message: unknown, sender: chrome.runtime.MessageSender, reply: (response?: unknown) => void) => {
    if (!message || typeof message !== "object" || sender.id !== chrome.runtime.id ||
        (sender.frameId !== undefined && sender.frameId !== 0)) return;
    const request = message as Record<string, unknown>;
    if (request.type !== APPEARANCE_PREVIEW_MESSAGE || request.serverUrl !== scope.serverUrl || request.profileId !== scope.profileId) return;
    try {
      const source = new URL(sender.url ?? "");
      if (source.protocol !== optionsUrl.protocol || source.host !== optionsUrl.host || source.pathname !== optionsUrl.pathname) return;
    } catch {
      return;
    }
    const preview = getPreview();
    reply({ ...scope, hour12: preview.hour12, timeZone: preview.timeZone, theme: readPreviewTheme(preview.theme) });
  };
  chrome.runtime.onMessage.addListener(listen);
  return () => chrome.runtime.onMessage.removeListener(listen);
}

export function previewScope(draftServerUrl: string, savedServerUrl: string, profileId: string): AppearancePreviewScope | null {
  const serverUrl = normaliseServerUrl(savedServerUrl);
  return serverUrl && profileId && normaliseServerUrl(draftServerUrl) === serverUrl ? { serverUrl, profileId } : null;
}
