import { useCallback, useRef, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { useCodeHighlight } from "./useCodeHighlight";
import { showDeckTooltipFeedback } from "./DeckTooltipLayer";

type CopyState = { kind: "idle" | "pending" | "copied" } | { kind: "manual"; text: string };

/** A complete, disclosed Markdown fence. The preview probe never mounts this UI. */
export function PostCodeBlock({ text, language }: { text: string; language?: string }) {
  const { t } = useTranslation();
  const [state, setState] = useState<CopyState>({ kind: "idle" });
  const segments = useCodeHighlight(text, language);
  const copyLabel = t("deck.codeBlockCopy");
  const button = useRef<HTMLButtonElement>(null);
  const fallback = useRef<HTMLTextAreaElement>(null);
  const inFlight = useRef(false);

  const bindFallback = useCallback((element: HTMLTextAreaElement | null) => {
    fallback.current = element;
    if (element && (element.getRootNode() as Document | ShadowRoot).activeElement === button.current) {
      element.focus({ preventScroll: true });
      element.select();
    }
  }, []);

  const copy = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (state.kind === "manual") {
      fallback.current?.focus({ preventScroll: true });
      fallback.current?.select();
      return;
    }
    if (!text || inFlight.current) return;
    const trigger = event.currentTarget;
    inFlight.current = true;
    setState({ kind: "pending" });
    try {
      // Copy the original text, never highlighting markup, controls, or Markdown fences.
      const clipboard = trigger.ownerDocument.defaultView?.navigator.clipboard;
      if (!clipboard) throw new Error("clipboard_unavailable");
      await clipboard.writeText(text);
      if (trigger.isConnected) {
        setState({ kind: "copied" });
        showDeckTooltipFeedback(trigger, t("deck.codeBlockCopied"));
      }
    } catch {
      if (trigger.isConnected) setState({ kind: "manual", text });
    } finally {
      inFlight.current = false;
    }
  };

  return <div className="deck-post-code-block">
    <button ref={button} type="button" className="deck-post-code-copy" data-deck-code-copy=""
      data-deck-code-copied={state.kind === "copied" || undefined}
      data-deck-tooltip={copyLabel}
      data-deck-tooltip-align="end" data-deck-tooltip-escape-first=""
      aria-label={copyLabel} aria-disabled={state.kind === "pending" || undefined}
      onClick={event => void copy(event)}
      onPointerDown={event => event.stopPropagation()}
      onKeyDown={event => { if (event.key === "Enter" || event.key === " ") event.stopPropagation(); }}>
      <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4">
        {state.kind === "copied" ? <path d="m3.5 8 3 3 6-6" strokeLinecap="round" strokeLinejoin="round" /> : <>
          <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" /><path d="M10.5 4v-.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1H4" />
        </>}
      </svg>
    </button>
    <span className="deck-sr-only" role="status">
      {state.kind === "copied" ? t("deck.codeBlockCopied") : state.kind === "manual" ? t("deck.codeBlockManualCopy") : ""}
    </span>
    <pre className="deck-markdown-pre"><code className="deck-markdown-code">
      {segments ? segments.map((segment, index) => segment.tone
        ? <span key={index} className={"deck-code-" + segment.tone}>{segment.text}</span>
        : segment.text) : text}
    </code></pre>
    {state.kind === "manual" && <label className="deck-post-code-fallback"
      onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
      <span>{t("deck.codeBlockManualCopy")}</span>
      <textarea ref={bindFallback} readOnly rows={3} value={state.text} data-deck-code-copy-fallback=""
        onKeyDown={event => {
          event.stopPropagation();
          if (event.key !== "Escape") return;
          event.preventDefault();
          setState({ kind: "idle" });
          button.current?.focus({ preventScroll: true });
        }} />
    </label>}
  </div>;
}
