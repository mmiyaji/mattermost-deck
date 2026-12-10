import React, { createContext, useContext, useEffect, useId, useImperativeHandle, useRef, useState } from "react";
import i18n from "./i18n";
import { usePointerTooltip } from "./usePointerTooltip";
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
export function PaneTitle({ children, title, disclosure, renameAction, beforeRename, ...props }: React.HTMLAttributes<HTMLHeadingElement> & {
  disclosure?: TitleDisclosure;
  renameAction?: React.Ref<() => void>;
  beforeRename?: () => void;
}): React.JSX.Element {
  const { customTitle, onRename } = useContext(PaneTitleContext);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const tooltip = usePointerTooltip();
  const renameHint = i18n.t(disclosure ? "deck.paneSettings" : "deck.renamePaneHint");
  const open = () => { beforeRename?.(); tooltip.dismiss(); setDraft(customTitle ?? ""); setEditing(true); };
  useImperativeHandle(renameAction, () => open);
  const close = () => {
    setEditing(false);
    queueMicrotask(() => (disclosure?.ref.current ?? heading.current)?.focus({ preventScroll: true }));
  };
  useEffect(() => {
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
    <h2 {...props} ref={heading} tabIndex={disclosure ? undefined : 0}
      aria-description={disclosure ? undefined : renameHint}
      onPointerEnter={event => {
        if (editing) return;
        const anchor = event.currentTarget;
        const label = anchor.querySelector<HTMLElement>(".deck-title-with-icon > span:last-child:not(:first-child)");
        const clipped = (label ? label.scrollWidth - label.clientWidth : anchor.scrollWidth - anchor.clientWidth) > 1;
        tooltip.show(event, anchor.closest<HTMLElement>(".deck-column-header") ?? anchor, renameHint,
          clipped ? customTitle ?? title ?? (anchor.textContent?.trim() || undefined) : undefined);
      }}
      onPointerLeave={tooltip.dismiss}
      onPointerDown={event => { event.currentTarget.dataset.pointerFocus = "true"; }}
      onBlur={event => { delete event.currentTarget.dataset.pointerFocus; props.onBlur?.(event); }}
      onDoubleClick={disclosure ? undefined : event => { event.preventDefault(); event.stopPropagation(); open(); }}
      onContextMenu={event => { event.preventDefault(); event.stopPropagation(); open(); }}
      onKeyDown={event => {
        delete event.currentTarget.dataset.pointerFocus;
        if (event.key === "F2") { event.preventDefault(); event.stopPropagation(); open(); return; }
        if (disclosure && (event.key === " " || event.key === "Enter") &&
            !event.nativeEvent.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
          // Mattermost's host shortcuts may cancel native button activation from
          // the shadow tree. Own the keyboard gesture and prevent a second click.
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) { tooltip.dismiss(); disclosure.onToggle(); }
        }
      }}>{disclosure ? (
        <button type="button" className="deck-channel-title-trigger" ref={disclosure.ref}
          data-pane-settings-toggle="" data-pane-reorder-trigger=""
          aria-haspopup="dialog" aria-expanded={disclosure.expanded}
          aria-controls={disclosure.expanded ? disclosure.controlsId : undefined}
          aria-description={renameHint}
          onClick={() => { tooltip.dismiss(); disclosure.onToggle(); }}>
          {content}{disclosure.chevron}
        </button>
      ) : content}</h2>
    {tooltip.node}
    {editing && <dialog ref={dialog} className="deck-rename-dialog" aria-labelledby={id}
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
