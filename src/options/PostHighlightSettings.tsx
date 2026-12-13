import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BROADCAST_MENTION_TERMS, renderHighlightedTextFromTerms, resolvePostHighlights, uniqueTerms } from "../ui/postHelpers";
import { extractHighlightKeywords } from "../ui/postText";
import type { DeckSettings } from "../ui/settings";
import { SettingsSwitch } from "./SettingsControls";

type HighlightSettings = Pick<DeckSettings, "highlightKeywords" | "highlightOwnMentions" | "highlightBroadcastMentions">;
const PREVIEW_USERNAME = "you";
const keywordsFrom = (value: string) => uniqueTerms(extractHighlightKeywords(value));

export function PostHighlightSettings({ settings, onChange }: {
  settings: HighlightSettings;
  onChange: (patch: Partial<HighlightSettings>) => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState<{ base: string; draft: string; emitted: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const value = settings.highlightKeywords;
  const edit = editing?.emitted === value ? editing : null;
  const base = edit?.base ?? value;
  const draft = edit?.draft ?? "";
  const chips = keywordsFrom(base);
  const previewKeyword = keywordsFrom(value)[0] ?? t("options.postHighlightExampleKeyword");
  const preview = t("options.postHighlightExample", { keyword: previewKeyword });
  const previewTerms = resolvePostHighlights(value, PREVIEW_USERNAME, settings);

  function updateDraft(nextBase: string, nextDraft: string) {
    // The parent owns the full value so a Save also includes unsubmitted text.
    const emitted = [nextBase, nextDraft].filter(Boolean).join(", ");
    setEditing({ base: nextBase, draft: nextDraft, emitted });
    onChange({ highlightKeywords: emitted });
  }
  function add(draftValue: string) {
    const next = keywordsFrom([base, draftValue].join(", ")).join(", ");
    setEditing(null);
    onChange({ highlightKeywords: next });
  }

  return <section className="options-field options-post-highlight" aria-labelledby="post-highlight-title">
    <h3 id="post-highlight-title" className="settings-section-heading">{t("options.postHighlightTitle")}</h3>
    <div className="options-post-highlight-controls">
      <label className="options-highlight-switch">
        <span>{t("options.highlightOwnMentions")}</span>
        <SettingsSwitch checked={settings.highlightOwnMentions} onCheckedChange={highlightOwnMentions => onChange({ highlightOwnMentions })} />
      </label>
      <label className="options-highlight-switch">
        <span>{t("options.highlightBroadcastMentions")} <small>{BROADCAST_MENTION_TERMS.join(" ")}</small></span>
        <SettingsSwitch checked={settings.highlightBroadcastMentions} onCheckedChange={highlightBroadcastMentions => onChange({ highlightBroadcastMentions })} />
      </label>
      <div className="options-highlight-keywords"
        onBlur={event => {
          if (draft && !event.currentTarget.contains(event.relatedTarget)) add(draft);
        }}>
        <label htmlFor="highlight-keywords-entry" className="options-highlight-keyword-label">{t("options.highlightKeywordsLabel")}</label>
        {chips.length ? <ul className="options-highlight-chips" aria-label={t("options.highlightKeywordsLabel")}>
          {chips.map(keyword => <li key={keyword}>
            <span>{keyword}</span>
            <button type="button" aria-label={t("options.highlightKeywordRemove", { keyword })}
              onClick={() => {
                const nextBase = chips.filter(term => term !== keyword).join(", ");
                updateDraft(nextBase, draft);
                input.current?.focus({ preventScroll: true });
              }}><span aria-hidden="true">×</span></button>
          </li>)}
        </ul> : null}
        <div className="options-highlight-entry">
          <input ref={input} id="highlight-keywords-entry" type="text" className="options-input" value={draft}
            autoComplete="off" spellCheck={false} aria-describedby="highlight-keywords-hint"
            onChange={event => updateDraft(base, event.target.value)}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                event.preventDefault();
                if (draft) add(draft);
              }
            }}
            onPaste={event => {
              const pasted = event.clipboardData.getData("text");
              if (!/[\r\n]/.test(pasted)) return;
              event.preventDefault();
              const { selectionStart, selectionEnd } = event.currentTarget;
              const result = draft.slice(0, selectionStart ?? 0) + pasted.replace(/[\r\n]+/g, ", ") + draft.slice(selectionEnd ?? 0);
              updateDraft(base, result);
            }} />
          <button type="button" className="options-button options-button--secondary" disabled={!keywordsFrom(draft).length}
            onClick={() => { add(draft); input.current?.focus({ preventScroll: true }); }}>
            {t("options.highlightKeywordAdd")}
          </button>
        </div>
        <span id="highlight-keywords-hint" className="options-hint">{t("options.highlightKeywordsHint")}</span>
      </div>
      <div className="options-highlight-preview">
        <span>{t("options.postHighlightPreviewLabel")}</span>
        <p>{renderHighlightedTextFromTerms(preview, previewTerms)}</p>
      </div>
    </div>
  </section>;
}
