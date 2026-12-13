import React, { createContext, useCallback, useContext, useId, useLayoutEffect, useRef, useState } from "react";
import type { DeckColumn, DeckColumnType } from "./layout";
import { useTranslation } from "react-i18next";
import { PaneTitleContext } from "./PaneTitle";
import { PaneFullHeightIcon, ViewMenuIcon } from "./icons";
import { PaneArrivalMuteControls } from "./PaneArrivalMuteControls";
import { useDeckAreaDialog } from "./useDeckAreaDialog";

type OpenPane = React.Dispatch<React.SetStateAction<string | null>>;
export const PaneSettingsContext = createContext<{ id: string | null; setId: OpenPane } | null>(null);

export function usePaneSettingsState(id: string) {
  const state = useContext(PaneSettingsContext);
  if (!state) throw new Error("Pane settings provider is missing");
  const { id: openId, setId } = state;
  const setOpen = useCallback((next: React.SetStateAction<boolean>) => {
    setId(current => {
      const open = current === id;
      const nextOpen = typeof next === "function" ? next(open) : next;
      return nextOpen ? id : open ? null : current;
    });
  }, [id, setId]);
  return [openId === id, setOpen] as const;
}

export function needsPaneSetup(type: DeckColumnType, target?: Pick<DeckColumn, "teamId" | "channelId" | "channelIds" | "query">): boolean {
  if (type === "mergedWatch") return !target?.teamId || !target.channelIds?.length;
  if (type === "channelWatch") return !target?.teamId || !target?.channelId;
  if (type === "dmWatch") return !target?.channelId;
  if (type === "search" || type === "keywordWatch") return !target?.teamId || !target?.query?.trim();
  return false;
}

export function paneSettingsDomId(id: string): string {
  return `mattermost-deck-pane-settings-${id}`;
}

export function PaneSettingsGroup({ section, title, children }: React.PropsWithChildren<{
  section: string; title: string;
}>): React.JSX.Element {
  const headingId = useId();
  return <div role="group" aria-labelledby={headingId} className="deck-pane-settings-group" data-pane-settings-section={section}>
    <h3 id={headingId} className="deck-pane-settings-group-title">{title}</h3>
    {children}
  </div>;
}

function PaneRemoveGlyph() {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M6.25 3H3.5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h2.75M5.5 8h8l-2.75-2.75M13.5 8l-2.75 2.75" />
  </svg>;
}

export function PaneSettingsPopover({ id, label, paneName, onClose, onRemove, onRename, management, quickActions, kind = "settings", maxWidth = 290, children }: React.PropsWithChildren<{
  id: string; label: string; paneName?: string; onClose: () => void; onRemove?: () => void;
  onRename?: () => void; management?: React.ReactNode; quickActions?: React.ReactNode; kind?: "settings" | "members"; maxWidth?: number;
}>): React.JSX.Element {
  const { t } = useTranslation();
  const { customTitle, fullHeightOption, unlockAutoWidth } = useContext(PaneTitleContext);
  const confirmId = useId();
  const fullHeightHintId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const removeLauncherRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [confirmName, setConfirmName] = useState<string | null>(null);
  const removingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const maxWidthRef = useRef(maxWidth);
  const scheduleRef = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    maxWidthRef.current = maxWidth;
    scheduleRef.current?.();
  }, [maxWidth]);

  useDeckAreaDialog(confirmName !== null, confirmRef, () => setConfirmName(null));
  useLayoutEffect(() => {
    if (confirmName === null) return;
    const dialog = confirmRef.current;
    if (!dialog) return;
    dialog.showModal();
    cancelRef.current?.focus({ preventScroll: true });
  }, [confirmName]);

  const removeLabel = t("deck.paneRemoveFromDeck");
  const canRemove = kind === "settings" && Boolean(onRemove);

  function requestRemove(launcher: HTMLButtonElement) {
    if (confirmRef.current?.open) return;
    removeLauncherRef.current = launcher;
    setConfirmName(customTitle || paneName || t("deck.paneRemoveUnnamed"));
  }

  const removeTriggerProps = {
    "aria-haspopup": "dialog",
    onClick: (event: React.MouseEvent<HTMLButtonElement>) => requestRemove(event.currentTarget),
    onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if ((event.key !== "Enter" && event.key !== " ") || event.nativeEvent.isComposing ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) requestRemove(event.currentTarget);
    },
  } as const;

  function cancelRemove() {
    confirmRef.current?.close();
    resetRemoveConfirmation();
  }

  function resetRemoveConfirmation() {
    if (removingRef.current) return;
    setConfirmName(null);
    const launcher = removeLauncherRef.current;
    removeLauncherRef.current = null;
    if (launcher?.isConnected) launcher.focus({ preventScroll: true });
  }

  function confirmRemove() {
    if (!confirmRef.current?.open || removingRef.current) return;
    removingRef.current = true;
    const shell = ref.current?.closest(".deck-shell");
    confirmRef.current.close();
    setConfirmName(null);
    onClose();
    onRemove?.();
    requestAnimationFrame(() => shell?.querySelector<HTMLButtonElement>(".deck-actions-button")?.focus({ preventScroll: true }));
  }

  useLayoutEffect(() => {
    const panel = ref.current;
    const pane = panel?.closest(".deck-column");
    const shell = pane?.closest(".deck-shell");
    if (!panel || !pane || !shell) return;
    const getTrigger = () => {
      if (kind === "members") {
        const memberTrigger = pane.querySelector<HTMLButtonElement>("[data-pane-members-toggle]");
        // Narrow panes open the roster from the title's actions. Use the visible title
        // as the positioning and focus fallback, including after a pane resize.
        if (memberTrigger?.getClientRects().length) return memberTrigger;
      }
      return pane.querySelector<HTMLButtonElement>("[data-pane-settings-toggle]");
    };
    const row = pane.closest(".deck-row-scroll, .deck-columns--row");
    const doc = panel.ownerDocument;
    const win = doc.defaultView ?? window;
    const root = panel.getRootNode() as ShadowRoot;
    const margin = 8;
    const gap = 6;
    let frame: number | undefined;
    let initiallyPositioned = false;
    let pinnedSettings: { top: number; headerBottom: number; viewportBottom: number; width: number } | undefined;
    let restoreFocus = true;
    let closing = false;
    let focusedCompactAction: HTMLElement | null = null;
    const initialFocus = root.activeElement ?? doc.activeElement;

    const closeWithoutRestoring = () => {
      if (closing) return;
      closing = true;
      restoreFocus = false;
      onCloseRef.current();
    };
    function hideUnanchored() {
      if (!panel || confirmRef.current?.open) return;
      panel.style.visibility = "hidden";
      // A newly added pane can be scrolled into view on the next frame.
      // Once open, don't leave an invisible settings panel editing in place.
      if (initiallyPositioned) closeWithoutRestoring();
    }

    function position() {
      if (!panel || !shell || closing) return;
      const trigger = getTrigger();
      if (!trigger) { hideUnanchored(); return; }
      const shellRect = shell.getBoundingClientRect();
      const clip = row?.getBoundingClientRect() ?? shellRect;
      const anchor = trigger.getBoundingClientRect();
      // A popover is in the top layer, regardless of the resize handle's
      // z-index. Keep its hit area clear even when the pane is scrolled left.
      const resizeHandle = shell.querySelector(".deck-resizer:not(:disabled)")?.getBoundingClientRect();
      const left = Math.max(margin, shellRect.left + margin, (resizeHandle?.right ?? 0) + 4);
      const right = Math.min(doc.documentElement.clientWidth - margin, shellRect.right - margin);
      const bottom = doc.documentElement.clientHeight - margin;
      const visible = right > left && anchor.right > Math.max(left, clip.left) &&
        anchor.left < Math.min(right, clip.right) && anchor.bottom > Math.max(margin, clip.top) &&
        anchor.top < Math.min(bottom, clip.bottom);
      if (!visible) {
        hideUnanchored();
        return;
      }
      const width = Math.min(maxWidthRef.current, right - left);
      panel.style.width = `${width}px`;
      const bottomEdge = trigger.closest(".deck-column-header")?.getBoundingClientRect().bottom ?? anchor.bottom;
      // In-flow dropdowns and status text may change panel height. Keep the
      // settings top edge pinned until the actual anchor or available room moves.
      const geometryUnchanged = pinnedSettings &&
        Math.abs(pinnedSettings.top - anchor.top) < 0.5 &&
        Math.abs(pinnedSettings.headerBottom - bottomEdge) < 0.5 &&
        pinnedSettings.viewportBottom === bottom && Math.abs(pinnedSettings.width - width) < 0.5;
      if (kind === "members" || !geometryUnchanged) {
        const below = Math.max(0, bottom - bottomEdge - gap);
        const above = Math.max(0, anchor.top - gap - margin);
        const desired = panel.scrollHeight + 2;
        const flip = desired > below && above > below;
        const maxHeight = flip ? above : below;
        if (maxHeight < 48) {
          hideUnanchored();
          return;
        }
        panel.style.maxHeight = `${maxHeight}px`;
        const panelTop = flip ? Math.max(margin, anchor.top - gap - panel.offsetHeight) : bottomEdge + gap;
        panel.style.top = `${panelTop}px`;
        if (kind === "settings") {
          // Above the title, grow only within the already allocated space so a
          // newly opened menu can't cover its own pane-header button.
          if (flip) panel.style.maxHeight = `${anchor.top - gap - panelTop}px`;
          pinnedSettings = { top: anchor.top, headerBottom: bottomEdge, viewportBottom: bottom, width };
        }
      }
      panel.style.left = `${Math.max(left, Math.min(right - width, anchor.left))}px`;
      panel.style.visibility = "visible";
      if (!initiallyPositioned) {
        initiallyPositioned = true;
        const active = root.activeElement ?? doc.activeElement;
        if (active === initialFocus || active === trigger) panel.focus({ preventScroll: true });
      } else if (focusedCompactAction && !confirmRef.current?.open && doc.hasFocus()) {
        const active = root.activeElement;
        const fellBackToPage = !active && (doc.activeElement === doc.body || doc.activeElement === doc.documentElement);
        // When the container query hides the keyboard-focused action, Chrome may
        // drop focus to the document. Keep Escape and Tab in the open settings.
        if ((active === focusedCompactAction || fellBackToPage) &&
            panel.contains(focusedCompactAction) && !focusedCompactAction.getClientRects().length) {
          focusedCompactAction = null;
          panel.focus({ preventScroll: true });
        }
      }
    }

    const schedule = () => {
      if (frame !== undefined) return;
      frame = win.requestAnimationFrame(() => {
        frame = undefined;
        position();
      });
    };
    scheduleRef.current = schedule;
    panel.style.visibility = "hidden";
    panel.showPopover();
    position();
    const observer = new ResizeObserver(schedule);
    for (const element of [shell, pane]) observer.observe(element);
    if (kind === "members") observer.observe(panel);
    // Only scrolling an ancestor can move the title. Local option-list and
    // settings scrolling do not need to reposition the popup.
    const onAncestorScroll = (event: Event) => {
      if (event.target instanceof Element && !event.target.contains(pane)) return;
      schedule();
    };
    root.addEventListener("scroll", onAncestorScroll, true);
    win.addEventListener("scroll", onAncestorScroll, true);
    win.addEventListener("resize", schedule);
    const outside = (event: PointerEvent) => {
      const path = event.composedPath();
      if (confirmRef.current?.open) return;
      const trigger = getTrigger();
      if (path.includes(panel) || (trigger && path.includes(trigger))) return;
      closeWithoutRestoring();
    };
    const focusOutside = (event: FocusEvent) => {
      if (!initiallyPositioned || confirmRef.current) return;
      const path = event.composedPath();
      const focused = path[0];
      const inPanel = path.includes(panel);
      if (kind === "settings") {
        focusedCompactAction = inPanel && focused instanceof HTMLElement &&
          focused.matches("[data-pane-quick-action], [data-pane-members-menu]") ? focused : null;
      }
      const trigger = getTrigger();
      if (!inPanel && !(trigger && path.includes(trigger))) closeWithoutRestoring();
    };
    const forgetFocusOnLeaving = (event: FocusEvent) => {
      if (!focusedCompactAction || !event.composedPath().includes(focusedCompactAction)) return;
      const next = event.relatedTarget;
      // Forget an ordinary tab/click/blur, not the browser's automatic blur
      // when display:none removes the focused action at the breakpoint.
      if ((next && next !== doc.body && next !== doc.documentElement) || focusedCompactAction.getClientRects().length) {
        focusedCompactAction = null;
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented || confirmRef.current?.open) return;
      const path = event.composedPath();
      const trigger = getTrigger();
      if (!path.includes(panel) && !(trigger && path.includes(trigger))) return;
      if (path.some(node => node instanceof Element && node.matches(".mm-custom-select--open, .deck-search-filter-editor"))) return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    const outsideDeck = (event: PointerEvent) => {
      if (!event.composedPath().includes(root.host)) outside(event);
    };
    const focusOutsideDeck = (event: FocusEvent) => {
      if (!event.composedPath().includes(root.host)) focusOutside(event);
    };
    doc.addEventListener("pointerdown", outsideDeck, true);
    doc.addEventListener("focusin", focusOutsideDeck, true);
    root.addEventListener("focusin", focusOutside as EventListener, true);
    if (kind === "settings") root.addEventListener("focusout", forgetFocusOnLeaving as EventListener, true);
    root.addEventListener("pointerdown", outside as EventListener, true);
    root.addEventListener("keydown", escape as EventListener, true);
    return () => {
      scheduleRef.current = null;
      observer.disconnect();
      doc.removeEventListener("focusin", focusOutsideDeck, true);
      root.removeEventListener("focusin", focusOutside as EventListener, true);
      if (kind === "settings") root.removeEventListener("focusout", forgetFocusOnLeaving as EventListener, true);
      root.removeEventListener("scroll", onAncestorScroll, true);
      win.removeEventListener("scroll", onAncestorScroll, true);
      win.removeEventListener("resize", schedule);
      doc.removeEventListener("pointerdown", outsideDeck, true);
      root.removeEventListener("pointerdown", outside as EventListener, true);
      root.removeEventListener("keydown", escape as EventListener, true);
      if (frame !== undefined) win.cancelAnimationFrame(frame);
      const returnFocus = !removingRef.current && restoreFocus && panel.contains(root.activeElement);
      if (panel.matches(":popover-open")) panel.hidePopover();
      if (returnFocus) getTrigger()?.focus({ preventScroll: true });
    };
  }, [id, kind]);

  return <>
    <div ref={ref} id={paneSettingsDomId(id)} popover="manual" role="dialog" aria-label={label}
      tabIndex={-1} className={"deck-stack deck-stack--controls deck-pane-settings" + (kind === "members" ? " deck-pane-members" : "")}>
      <div className="deck-pane-settings-header">
        <strong className="deck-pane-settings-title">{label}</strong>
        {canRemove && <>
          <button type="button" className="deck-pane-remove-shortcut" data-pane-remove-shortcut=""
            aria-label={removeLabel} {...removeTriggerProps}><PaneRemoveGlyph /></button>
          <span className="deck-tooltip-surface deck-pane-remove-shortcut-hint" aria-hidden="true">{removeLabel}</span>
        </>}
        {kind === "members" && <button type="button" className="deck-pane-members-close" onClick={onClose} aria-label={t("deck.close")}>
          <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d="m4 4 8 8m0-8-8 8" />
          </svg>
        </button>}
      </div>
      {kind === "settings" && quickActions}
      {children}
      {kind === "settings" && <PaneArrivalMuteControls paneId={id} />}
      {kind === "settings" && (onRename || management != null || fullHeightOption || unlockAutoWidth) &&
        <PaneSettingsGroup section="management" title={t("deck.paneSettingsManagement")}>
          {fullHeightOption && <div className="deck-pane-full-height-option">
            <button type="button" role="switch" aria-checked={fullHeightOption.selected} aria-describedby={fullHeightHintId}
              className="deck-channel-details-action deck-pane-full-height-toggle" data-pane-full-height-toggle=""
              onClick={fullHeightOption.onToggle}>
              <PaneFullHeightIcon /><span>{t("deck.paneFullHeight")}</span>
              <span className="deck-pane-full-height-switch-track" aria-hidden="true" />
            </button>
            <span id={fullHeightHintId} className="deck-pane-full-height-hint">
              {t(fullHeightOption.replacing ? "deck.paneFullHeightReplaceHint" : "deck.paneFullHeightHint")}
            </span>
          </div>}
          {unlockAutoWidth && <button type="button" className="deck-channel-details-action" data-pane-control="unlock-width"
            onClick={() => { onClose(); unlockAutoWidth(); }}>
            <ViewMenuIcon kind="width" /><span>{t("deck.unlockPaneWidth")}</span>
          </button>}
          {onRename && <button type="button" className="deck-channel-details-action deck-pane-rename-action" onClick={onRename}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <path d="m10 3 3 3M3 13l3.35-.72 6.12-6.12a2.12 2.12 0 0 0-3-3l-6.1 6.12L3 13Z" />
            </svg>
            <span>{t("deck.renamePane")}</span>
          </button>}
          {management}
        </PaneSettingsGroup>}
      {canRemove && <footer className="deck-pane-settings-footer">
        <button type="button" className="deck-pane-remove" {...removeTriggerProps}>
          <PaneRemoveGlyph /><span>{removeLabel}</span>
        </button>
      </footer>}
    </div>
    {confirmName !== null && <dialog ref={confirmRef} className="deck-rename-dialog deck-area-dialog deck-pane-remove-dialog"
      aria-labelledby={confirmId} aria-describedby={confirmId + "-description"}
      onCancel={event => { event.preventDefault(); cancelRemove(); }}
      onClose={event => { if (!event.currentTarget.open) resetRemoveConfirmation(); }}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape" && !event.nativeEvent.isComposing) { event.preventDefault(); cancelRemove(); }
      }}>
      <form onSubmit={event => event.preventDefault()}>
        <strong id={confirmId}>{removeLabel}</strong>
        <p id={confirmId + "-description"}>{t("deck.paneRemoveDescription", { name: confirmName })}</p>
        <div>
          <button ref={cancelRef} type="button" onClick={cancelRemove}>{t("deck.cancel")}</button>
          <button className="deck-pane-remove-confirm" type="button" onClick={confirmRemove}>{removeLabel}</button>
        </div>
      </form>
    </dialog>}
  </>;
}
