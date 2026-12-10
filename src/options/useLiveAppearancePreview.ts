import { useEffect, useState } from "react";
import { APPEARANCE_PREVIEW_MESSAGE, previewScope, readLiveAppearancePreviewReply, type LiveAppearancePreview } from "../ui/appearancePreviewBridge";

export function useLiveAppearancePreview(draftServerUrl: string, savedServerUrl: string, profileId: string, enabled: boolean) {
  const scope = enabled ? previewScope(draftServerUrl, savedServerUrl, profileId) : null;
  const serverUrl = scope?.serverUrl ?? "";
  const [sample, setSample] = useState<{ serverUrl: string; profileId: string; preview: LiveAppearancePreview | undefined }>();
  useEffect(() => {
    if (!serverUrl || !chrome.tabs?.query || !chrome.tabs?.sendMessage) return;
    const server = new URL(serverUrl);
    const basePath = server.pathname === "/" ? "" : server.pathname;
    let disposed = false;
    let sequence = 0;
    let timer: number | undefined;
    const refresh = async (retry = 0) => {
      if (timer !== undefined) window.clearTimeout(timer);
      const request = ++sequence;
      let preview: LiveAppearancePreview | undefined;
      try {
        // Pattern does not constrain ports. Verify the whole origin and the
        // deployment path before asking any tab for already-loaded metadata.
        const tabs = await chrome.tabs.query({ url: server.protocol + "//" + server.hostname + "/*" });
        const matching = tabs.flatMap(tab => {
          if (tab.id === undefined || tab.discarded || !tab.url) return [];
          try {
            const url = new URL(tab.url);
            if (url.origin !== server.origin || (basePath && url.pathname !== basePath && !url.pathname.startsWith(basePath + "/"))) return [];
            return [{ id: tab.id, active: tab.active, lastAccessed: tab.lastAccessed ?? 0 }];
          } catch { return []; }
        }).sort((a, b) => Number(b.active) - Number(a.active) || b.lastAccessed - a.lastAccessed);
        for (const tab of matching.slice(0, 8)) {
          if (disposed || request !== sequence) return;
          try {
            const reply = await chrome.tabs.sendMessage(tab.id, { type: APPEARANCE_PREVIEW_MESSAGE, serverUrl, profileId }, { frameId: 0 });
            preview = readLiveAppearancePreviewReply(reply, { serverUrl, profileId });
            if (preview) break;
          } catch { /* No ready Deck on this page. */ }
        }
        if (!disposed && request === sequence && !preview && matching.length > 0 && retry < 2) {
          timer = window.setTimeout(() => { void refresh(retry + 1); }, retry === 0 ? 250 : 750);
        }
      } catch { /* Use the standard preview fallback without a matching tab. */ }
      if (!disposed && request === sequence) setSample({ serverUrl, profileId, preview });
    };
    const onFocus = () => { if (!document.hidden) void refresh(); };
    void refresh();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      disposed = true;
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [serverUrl, profileId]);
  return serverUrl && sample?.serverUrl === serverUrl && sample.profileId === profileId ? sample.preview : undefined;
}
