import React from "react";
import deckStoreIcon from "../assets/icons/icon-128.png";

const DECK_BRAND_CSS_SIZE = 28;
let brandBitmap: Promise<ImageBitmap> | undefined;

/** Draw the store PNG at display resolution, without a host-page image request. */
export function DeckBrandIcon(): React.JSX.Element {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let mounted = true;
    let resolution: MediaQueryList | undefined;
    let redraw: (() => void) | undefined;
    brandBitmap ??= createImageBitmap(new Blob([deckStoreIcon], { type: "image/png" }));
    void brandBitmap.then(image => {
      if (!mounted) return;
      const drawAtCurrentScale = () => {
        const scale = window.devicePixelRatio || 1;
        const size = Math.max(1, Math.min(image.width, Math.round(DECK_BRAND_CSS_SIZE * scale)));
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d");
        if (context) {
          // Reduce the original here instead of letting CSS/compositing shrink a 128px canvas.
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = "high";
          context.drawImage(image, 0, 0, size, size);
        }
        // Browser zoom and monitor moves can change DPR while the rail remains closed.
        resolution?.removeEventListener("change", drawAtCurrentScale);
        resolution = window.matchMedia(`(resolution: ${scale}dppx)`);
        resolution.addEventListener("change", drawAtCurrentScale);
      };
      redraw = drawAtCurrentScale;
      drawAtCurrentScale();
    }).catch(() => { /* The wordmark and open affordance remain visible. */ });
    return () => {
      mounted = false;
      if (redraw) resolution?.removeEventListener("change", redraw);
    };
  }, []);
  return <canvas ref={canvasRef} className="deck-drawer-brand" data-deck-brand-icon=""
    width={DECK_BRAND_CSS_SIZE} height={DECK_BRAND_CSS_SIZE} aria-hidden="true" />;
}

export function FavoriteStarIcon({ filled }: { filled: boolean }): React.JSX.Element {
  return <svg className="deck-favorite-star" viewBox="0 0 16 16" aria-hidden="true" focusable="false"
    fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round">
    <path d="M8 1.65 10.02 5.67 14.46 6.35 11.27 9.52 12.02 13.98 8 11.88 3.98 13.98 4.73 9.52 1.54 6.35 5.98 5.67Z" />
  </svg>;
}

/** Google Material Symbols Rounded: splitscreen_add (Apache-2.0). */
export function AddDeckRowIcon(): React.JSX.Element {
  return <svg className="deck-add-row-icon" aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 -960 960 960" fill="currentColor">
    <path d="M200-200v-160 4-4 160Zm0 80q-33 0-56.5-23.5T120-200v-160q0-33 23.5-56.5T200-440h560q33 0 56.5 23.5T840-360H200v160h360q17 0 28.5 11.5T600-160q0 17-11.5 28.5T560-120H200Zm0-400q-33 0-56.5-23.5T120-600v-160q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v160q0 33-23.5 56.5T760-520H200Zm0-80h560v-160H200v160Zm0 0v-160 160Zm560 480h-40q-17 0-28.5-11.5T680-160q0-17 11.5-28.5T720-200h40v-40q0-17 11.5-28.5T800-280q17 0 28.5 11.5T840-240v40h40q17 0 28.5 11.5T920-160q0 17-11.5 28.5T880-120h-40v40q0 17-11.5 28.5T800-40q-17 0-28.5-11.5T760-80v-40Z" />
  </svg>;
}

export function PaneReorderGripIcon(): React.JSX.Element {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">
    <path d="M5 3a1 1 0 1 0 0 2 1 1 0 0 0 0-2m6 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2M5 7a1 1 0 1 0 0 2 1 1 0 0 0 0-2m6 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2m-6 4a1 1 0 1 0 0 2 1 1 0 0 0 0-2m6 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2" />
  </svg>;
}

export function ChevronIcon({ expanded }: { expanded: boolean }): React.JSX.Element {
  return (
    <svg
      className={`deck-chevron${expanded ? " deck-chevron--expanded" : ""}`}
      viewBox="0 0 12 12"
      aria-hidden="true"
    >
      <path d="M4 2.5L7.5 6L4 9.5" />
    </svg>
  );
}

export function CloseIcon(): React.JSX.Element {
  return (
    <svg className="deck-close-icon" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M3 3L9 9" />
      <path d="M9 3L3 9" />
    </svg>
  );
}

export function ArrowIcon({ direction }: { direction: "left" | "right" }): React.JSX.Element {
  return (
    <svg className={`deck-arrow-icon deck-arrow-icon--${direction}`} viewBox="0 0 12 12" aria-hidden="true">
      <path d="M4 2.5L7.5 6L4 9.5" />
    </svg>
  );
}

export function FocusIcon({ active }: { active: boolean }): React.JSX.Element {
  return active ? (
    <svg className="deck-focus-icon" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M1.8 4.5h2.7V1.8M7.5 1.8v2.7h2.7M4.5 10.2V7.5H1.8m8.4 0H7.5v2.7" />
    </svg>
  ) : (
    <svg className="deck-focus-icon" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M4.5 1.8H1.8V4.5" />
      <path d="M7.5 1.8h2.7V4.5" />
      <path d="M10.2 7.5v2.7H7.5" />
      <path d="M4.5 10.2H1.8V7.5" />
    </svg>
  );
}

export function DrawerToggleIcon({ open }: { open: boolean }): React.JSX.Element {
  return (
    <svg className={`deck-drawer-icon${open ? " deck-drawer-icon--open" : ""}`} viewBox="0 0 12 12" aria-hidden="true">
      <path d="M4 2.5L7.5 6L4 9.5" />
    </svg>
  );
}

export function SettingsIcon(): React.JSX.Element {
  return (
    <svg className="deck-settings-icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6.9 1.6h2.2l.4 1.6c.4.1.8.3 1.2.5l1.5-.8 1.5 1.5-.8 1.5c.2.4.4.8.5 1.2l1.6.4v2.2l-1.6.4c-.1.4-.3.8-.5 1.2l.8 1.5-1.5 1.5-1.5-.8c-.4.2-.8.4-1.2.5l-.4 1.6H6.9l-.4-1.6c-.4-.1-.8-.3-1.2-.5l-1.5.8-1.5-1.5.8-1.5c-.2-.4-.4-.8-.5-1.2L.9 9.1V6.9l1.6-.4c.1-.4.3-.8.5-1.2l-.8-1.5 1.5-1.5 1.5.8c.4-.2.8-.4 1.2-.5l.4-1.6Z" />
      <circle cx="8" cy="8" r="2.3" />
    </svg>
  );
}

export function PlusIcon(): React.JSX.Element {
  return (
    <svg className="deck-plus-icon" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M6 2v8" />
      <path d="M2 6h8" />
    </svg>
  );
}

export function ViewsIcon(): React.JSX.Element {
  return (
    <svg className="deck-views-icon" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2.2" y="2.2" width="4.2" height="4.2" rx="1" />
      <rect x="9.6" y="2.2" width="4.2" height="4.2" rx="1" />
      <rect x="2.2" y="9.6" width="4.2" height="4.2" rx="1" />
      <rect x="9.6" y="9.6" width="4.2" height="4.2" rx="1" />
    </svg>
  );
}

export function HamburgerIcon(): React.JSX.Element {
  return (
    <svg className="deck-hamburger-icon" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 4h10" />
      <path d="M3 8h10" />
      <path d="M3 12h10" />
    </svg>
  );
}

export function RefreshIcon({ spinning = false }: { spinning?: boolean }): React.JSX.Element {
  return (
    <svg className={`deck-refresh-icon${spinning ? " deck-refresh-icon--spinning" : ""}`} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M12.5 6.5A4.8 4.8 0 0 0 4.3 4.9" />
      <path d="M4.3 4.9V2.8" />
      <path d="M4.3 4.9H6.5" />
      <path d="M3.5 9.5a4.8 4.8 0 0 0 8.2 1.6" />
      <path d="M11.7 11.1v2.1" />
      <path d="M11.7 11.1H9.5" />
    </svg>
  );
}

export function PauseIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <rect x="4" y="3" width="3" height="10" rx="1" fill="currentColor" stroke="none" />
      <rect x="9" y="3" width="3" height="10" rx="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function PlayIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="5,3 13,8 5,13" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function JumpToLatestIcon({ reversed = false }: { reversed?: boolean }): React.JSX.Element {
  return (
    <svg className={`deck-jump-latest-icon${reversed ? " deck-jump-latest-icon--reversed" : ""}`} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 3.5v9" />
      <path d="M4.8 6.7 8 3.5l3.2 3.2" />
    </svg>
  );
}

export function SearchIcon(): React.JSX.Element {
  return (
    <svg className="deck-search-icon" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.5 10.5L14 14" />
    </svg>
  );
}

export function PaneFullHeightIcon(): React.JSX.Element {
  return <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.35"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M3 2.5h10v11H3zM8 2.5v11M8 8h5" />
  </svg>;
}

/** Consistent, text-adjacent icons for the Deck view menu. */
export function ViewMenuIcon({ kind }: { kind: "row" | "stack" | "width" | "manualWidth" | "height" | "reset" | "save" | "info" | "delete" | "recent" | "export" | "import" }): React.JSX.Element {
  const paths = {
    row: "M3 4h10v8H3z M8 4v8",
    stack: "M3 3h10v10H3z M3 8h10",
    width: "M2.5 3.5v9 M13.5 3.5v9 M4.5 8h7 M6 6.5 4.5 8 6 9.5 M10 6.5 11.5 8 10 9.5",
    manualWidth: "M2.5 8H7 M10 8h3.5 M7 5h3v6H7z",
    height: "M3.5 2.5h9 M3.5 13.5h9 M8 4.5v7 M6.5 6 8 4.5 9.5 6 M6.5 10 8 11.5 9.5 10",
    reset: "M3 7a5 5 0 1 1 1.5 4.5 M3 3.5V7h3.5",
    save: "M4 2.5h8v11l-4-2.75L4 13.5z",
    info: "M8 7.5v3 M8 5.25h.01",
    recent: "M8 4.5V8l2.5 1.5 M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11Z",
    export: "M8 2v8m-3-3 3 3 3-3 M3 10v3.5h10V10",
    import: "M8 10V2 M5 5l3-3 3 3 M3 10v3.5h10V10",
    delete: "M3 4.5h10 M6 4.5V2.75h4V4.5 M4.5 4.5l.55 8.75h5.9l.55-8.75 M7 7v3.75 M9 7v3.75",
  };
  return <svg className="deck-view-menu-icon" viewBox="0 0 16 16" width="16" height="16"
    fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind === "info" && <circle cx="8" cy="8" r="5.75" />}
    <path d={paths[kind]} />
  </svg>;
}
