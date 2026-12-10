import { afterEach, describe, expect, it, vi } from "vitest";
import { APPEARANCE_PREVIEW_MESSAGE, listenForAppearancePreview, previewScope, readLiveAppearancePreviewReply } from "./appearancePreviewBridge";

const serverUrl = "https://mm.example.test/workspace";
const scope = { serverUrl, profileId: "my-profile" };
const validTheme = { "--deck-bg": "#162545", "--deck-panel": "#ffffff", "--deck-text": "#3f4350" };

afterEach(() => vi.unstubAllGlobals());

describe("read-only Options appearance bridge", () => {
  it("requires an exact saved deployment and a selected profile", () => {
    expect(previewScope(serverUrl + "/", serverUrl, scope.profileId)).toEqual(scope);
    expect(previewScope("https://mm.example.test/other", serverUrl, scope.profileId)).toBeNull();
    expect(previewScope(serverUrl, serverUrl, "")).toBeNull();
  });

  it("accepts only the selected profile and an allowlist of literal colors", () => {
    vi.stubGlobal("CSS", { supports: () => true });
    const reply = { ...scope, hour12: true, theme: { ...validTheme, "--deck-card": "url(https://other.test/pixel)",
      "--deck-accent": "var(--options-accent)", "--deck-text-soft": "inherit", "--other": "#000" } };
    expect(readLiveAppearancePreviewReply(reply, scope)).toEqual({ hour12: true, timeZone: undefined, theme: validTheme });
    expect(readLiveAppearancePreviewReply({ ...reply, profileId: "different" }, scope)).toBeUndefined();
    expect(readLiveAppearancePreviewReply({ ...reply, serverUrl: "https://mm.example.test/other" }, scope)).toBeUndefined();
  });

  it("answers only its own Options page in the top frame, with no extra fields", () => {
    const options = "chrome-extension://fixture/options.html";
    const addListener = vi.fn();
    const removeListener = vi.fn();
    vi.stubGlobal("CSS", { supports: () => true });
    vi.stubGlobal("chrome", { runtime: { id: "fixture", getURL: () => options, onMessage: { addListener, removeListener } } });
    const getPreview = vi.fn(() => ({ hour12: false, timeZone: "Asia/Tokyo", theme: validTheme, privateValue: "not exported" }));
    const unmount = listenForAppearancePreview(scope, getPreview);
    const message = { type: APPEARANCE_PREVIEW_MESSAGE, ...scope };
    const sender = { id: "fixture", url: options, frameId: 0 };
    const send = addListener.mock.calls[0][0];
    const reply = vi.fn();

    send(message, { ...sender, id: "another-extension" }, reply);
    send(message, { ...sender, url: serverUrl }, reply);
    send(message, { ...sender, frameId: 1 }, reply);
    send({ ...message, serverUrl: "https://mm.example.test/other" }, sender, reply);
    send({ ...message, profileId: "different" }, sender, reply);
    expect(getPreview).not.toHaveBeenCalled();
    expect(reply).not.toHaveBeenCalled();

    send(message, sender, reply);
    expect(reply).toHaveBeenCalledExactlyOnceWith({ ...scope, hour12: false, timeZone: "Asia/Tokyo", theme: validTheme });
    unmount();
    expect(removeListener).toHaveBeenCalledExactlyOnceWith(send);
  });
});
