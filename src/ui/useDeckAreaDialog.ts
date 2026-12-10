import { useLayoutEffect, useRef, type RefObject } from "react";

/** A native dialog sits in the top layer; use the visible Deck bounds rather than centering it in the viewport. */
export function useDeckAreaDialog(active: boolean, dialogRef: RefObject<HTMLDialogElement | null>, onDeckCollapsed: () => void) {
  const collapseRef = useRef(onDeckCollapsed);
  collapseRef.current = onDeckCollapsed;
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const shell = dialog?.closest<HTMLElement>(".deck-shell");
    const win = dialog?.ownerDocument.defaultView;
    if (!active || !dialog || !shell || !win) return;
    const viewport = win.visualViewport;
    const documentElement = dialog.ownerDocument.documentElement;
    let frame: number | null = null;

    const position = () => {
      if (shell.classList.contains("deck-shell--collapsed")) {
        if (!dialog.open) return;
        dialog.close();
        collapseRef.current();
        win.requestAnimationFrame(() => shell.querySelector<HTMLButtonElement>(".deck-drawer-toggle")?.focus({ preventScroll: true }));
        return;
      }
      const bounds = shell.getBoundingClientRect();
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportRight = viewportLeft + (viewport?.width ?? documentElement.clientWidth);
      const viewportBottom = viewportTop + (viewport?.height ?? documentElement.clientHeight);
      const left = Math.max(bounds.left, viewportLeft);
      const top = Math.max(bounds.top, viewportTop);
      const right = Math.min(bounds.right, viewportRight);
      const bottom = Math.min(bounds.bottom, viewportBottom);
      if (right <= left || bottom <= top) return;
      const gutter = 12;
      const { style } = dialog;
      style.setProperty("--deck-dialog-x", (left + right) / 2 + "px");
      style.setProperty("--deck-dialog-y", (top + bottom) / 2 + "px");
      style.setProperty("--deck-dialog-width", Math.max(0, right - left - gutter * 2) + "px");
      style.setProperty("--deck-dialog-height", Math.max(0, bottom - top - gutter * 2) + "px");
      style.setProperty("--deck-dialog-mask", "inset(" + top + "px " + Math.max(0, documentElement.clientWidth - right) + "px " +
        Math.max(0, documentElement.clientHeight - bottom) + "px " + left + "px)");
    };
    const schedule = () => {
      if (frame !== null) return;
      frame = win.requestAnimationFrame(() => { frame = null; position(); });
    };
    position();
    const observer = new ResizeObserver(schedule);
    observer.observe(shell);
    win.addEventListener("resize", schedule);
    win.addEventListener("scroll", schedule, true);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    return () => {
      observer.disconnect();
      win.removeEventListener("resize", schedule);
      win.removeEventListener("scroll", schedule, true);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      if (frame !== null) win.cancelAnimationFrame(frame);
    };
  }, [active, dialogRef]);
}
