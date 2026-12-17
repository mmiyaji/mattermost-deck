import React, { createContext, useContext, useId, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import i18n from "./i18n";
import { usePointerTooltip } from "./usePointerTooltip";
import { useDeckAreaDialog } from "./useDeckAreaDialog";
import { MAX_PANE_TITLE_LENGTH, normalisePaneTitle } from "./paneTitleValue";
import { usePaneArrivalMute } from "./paneArrivalMute";
import { usePostClock } from "./postClock";

export type PaneFullHeightOption = { selected: boolean; replacing: boolean; onToggle: () => void };

export const PaneTitleContext = createContext<{
  paneId?: string; customTitle?: string; fullHeight?: boolean; fullHeightOption?: PaneFullHeightOption;
  onRename: (title: string | undefined) => void;
  unlockAutoWidth?: () => void;
}>({ onRename: () => {} });

type TitleDisclosure = {
  ref: React.RefObject<HTMLButtonElement | null>;
  expanded: boolean;
  controlsId: string;
  onToggle: () => void;
  chevron: React.ReactNode;
};

/** Keep title dragging intact; editing lives in the top layer, outside pane clipping. */
export function PaneTitle({ children, title, disclosure, renameAction, beforeRename, focusAfterMentionApply, headingContext, paused = false }: {
  children: React.ReactNode;
  title?: string;
  disclosure: TitleDisclosure;
  focusAfterMentionApply?: boolean;
  headingContext?: string;
  paused?: boolean;
  renameAction?: React.Ref<() => void>;
  beforeRename?: () => void;
}): React.JSX.Element {
  const { paneId, customTitle, onRename, fullHeight } = useContext(PaneTitleContext);
  const { until: mutedUntil } = usePaneArrivalMute(paneId);
  const { clock, today } = usePostClock();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const tooltip = usePointerTooltip();
  const renameHint = i18n.t("deck.paneSettings");
  const pauseLabel = paused ? i18n.t("deck.panePeriodicRefreshPaused") : undefined;
  const muteLabel = mutedUntil === null ? undefined
    : i18n.t("deck.paneArrivalMutedUntil", { time: clock.relative(mutedUntil, today) });
  const titleHint = [renameHint, pauseLabel, muteLabel].filter(Boolean).join(" · ");
  const open = () => { beforeRename?.(); tooltip.dismiss(); setDraft(customTitle ?? ""); setEditing(true); };
  useImperativeHandle(renameAction, () => open);
  const close = () => {
    setEditing(false);
    queueMicrotask(() => disclosure.ref.current?.focus({ preventScroll: true }));
  };
  useDeckAreaDialog(editing, dialog, () => setEditing(false));
  useLayoutEffect(() => {
    if (!editing) return;
    dialog.current?.showModal();
    input.current?.focus();
    input.current?.select();
  }, [editing]);
  // Preserve the pane type badge when showing an alias.
  const content = customTitle && React.isValidElement<{ children: React.ReactNode }>(children)
    ? React.cloneElement(children, {}, React.Children.toArray(children.props.children)[0], <span>{customTitle}</span>)
    : children;
  const clippedTitle = (anchor: HTMLElement) => {
    const label = anchor.querySelector<HTMLElement>(".deck-title-with-icon > span:last-child:not(:first-child)") ?? anchor;
    return label.scrollWidth - label.clientWidth > 1 ? customTitle ?? title ?? (label.textContent?.trim() || undefined) : undefined;
  };
  return <>
    <h2
      onPointerEnter={event => {
        if (editing) return;
        const anchor = event.currentTarget;
        tooltip.show(event, anchor.closest<HTMLElement>(".deck-column-header") ?? anchor, titleHint, clippedTitle(anchor));
      }}
      onPointerLeave={tooltip.dismiss}
      onFocus={event => {
        if (editing || disclosure.expanded) return;
        const anchor = event.currentTarget;
        const full = clippedTitle(anchor);
        if (full) tooltip.showForFocus(anchor.closest<HTMLElement>(".deck-column-header") ?? anchor, titleHint, event.target, full);
      }}
      onBlur={tooltip.dismiss}
      onContextMenu={event => { event.preventDefault(); event.stopPropagation(); open(); }}
      onKeyDown={event => {
        if (event.key === "F2") { event.preventDefault(); event.stopPropagation(); open(); return; }
        if ((event.key === " " || event.key === "Enter") &&
            !event.nativeEvent.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
          // Mattermost's host shortcuts may cancel native button activation from
          // the shadow tree. Own the keyboard gesture and prevent a second click.
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) { tooltip.dismiss(); disclosure.onToggle(); }
        }
      }}>
        <button type="button" className="deck-pane-title-trigger" ref={disclosure.ref}
          data-deck-mention-apply-focus={focusAfterMentionApply ? "true" : undefined}
          data-pane-settings-toggle="" data-pane-reorder-trigger=""
          aria-haspopup="dialog" aria-expanded={disclosure.expanded}
          aria-controls={disclosure.expanded ? disclosure.controlsId : undefined}
          aria-description={[headingContext, titleHint, fullHeight && i18n.t("deck.paneFullHeight")].filter(Boolean).join(" · ")}
          onClick={() => { tooltip.dismiss(); disclosure.onToggle(); }}>
          {content}{paused && <svg className="deck-pane-refresh-paused" data-pane-refresh-paused="" aria-hidden="true"
            viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M6 4v8m4-8v8" />
          </svg>}{mutedUntil !== null && <svg className="deck-pane-arrival-muted" data-pane-arrival-muted="" aria-hidden="true"
            viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 3l10 10m-3-2H3.5A8 8 0 0 0 5 7V6m2-3.8c2.7-.7 4 .8 4 3V7c0 .8.2 1.5.5 2.1M7 13a1.15 1.15 0 0 0 2 0" />
          </svg>}{disclosure.chevron}
        </button>
    </h2>
    {tooltip.node}
    {editing && <dialog ref={dialog} className="deck-rename-dialog deck-area-dialog" aria-labelledby={id}
      onCancel={event => { event.preventDefault(); close(); }}
      onPointerDown={event => event.stopPropagation()}
      onClick={event => event.stopPropagation()}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape" && !event.nativeEvent.isComposing) { event.preventDefault(); close(); }
        if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault();
      }} onKeyUp={event => event.stopPropagation()} onKeyPress={event => event.stopPropagation()}>
      <form onSubmit={event => { event.preventDefault(); onRename(normalisePaneTitle(draft)); close(); }}>
        <label id={id} htmlFor={id + "-input"}>{i18n.t("deck.renamePane")}</label>
        <input ref={input} id={id + "-input"} value={draft} maxLength={MAX_PANE_TITLE_LENGTH}
          aria-describedby={id + "-help"} onChange={event => setDraft(event.target.value)} />
        <p id={id + "-help"}>{i18n.t("deck.renamePaneHelp")}</p>
        <div><button type="button" onClick={close}>{i18n.t("deck.renamePaneCancel")}</button>
          <button type="submit">{i18n.t("deck.renamePaneSave")}</button></div>
      </form>
    </dialog>}
  </>;
}
