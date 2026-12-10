import React, { createContext, useContext, useId, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import i18n from "./i18n";
import { usePointerTooltip } from "./usePointerTooltip";
import { useDeckAreaDialog } from "./useDeckAreaDialog";
import { MAX_PANE_TITLE_LENGTH, normalisePaneTitle } from "./paneTitleValue";

export const PaneTitleContext = createContext<{ customTitle?: string; onRename: (title: string | undefined) => void }>({ onRename: () => {} });

type TitleDisclosure = {
  ref: React.RefObject<HTMLButtonElement | null>;
  expanded: boolean;
  controlsId: string;
  onToggle: () => void;
  chevron: React.ReactNode;
};

/** Keep title dragging intact; editing lives in the top layer, outside pane clipping. */
export function PaneTitle({ children, title, disclosure, renameAction, beforeRename, focusAfterMentionApply, paused = false }: {
  children: React.ReactNode;
  title?: string;
  disclosure: TitleDisclosure;
  focusAfterMentionApply?: boolean;
  paused?: boolean;
  renameAction?: React.Ref<() => void>;
  beforeRename?: () => void;
}): React.JSX.Element {
  const { customTitle, onRename } = useContext(PaneTitleContext);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const tooltip = usePointerTooltip();
  const renameHint = i18n.t("deck.paneSettings");
  const pauseLabel = paused ? i18n.t("deck.panePeriodicRefreshPaused") : undefined;
  const titleHint = pauseLabel ? renameHint + " · " + pauseLabel : renameHint;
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
  return <>
    <h2
      onPointerEnter={event => {
        if (editing) return;
        const anchor = event.currentTarget;
        const label = anchor.querySelector<HTMLElement>(".deck-title-with-icon > span:last-child:not(:first-child)");
        const clipped = (label ? label.scrollWidth - label.clientWidth : anchor.scrollWidth - anchor.clientWidth) > 1;
        tooltip.show(event, anchor.closest<HTMLElement>(".deck-column-header") ?? anchor, titleHint,
          clipped ? customTitle ?? title ?? (anchor.textContent?.trim() || undefined) : undefined);
      }}
      onPointerLeave={tooltip.dismiss}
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
          aria-description={titleHint}
          onClick={() => { tooltip.dismiss(); disclosure.onToggle(); }}>
          {content}{paused && <svg className="deck-pane-refresh-paused" data-pane-refresh-paused="" aria-hidden="true"
            viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M6 4v8m4-8v8" />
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
