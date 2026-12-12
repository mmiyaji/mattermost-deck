import React, { useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ShadowRootContext } from "./ShadowRootContext";
import { CloseIcon, SearchIcon } from "./icons";

export interface CustomSelectOption {
  value: string;
  label: string;
  group?: string;
  swatches?: readonly string[];
}

export function SelectOptionCheck({ selected }: { selected: boolean }) {
  return <svg className="mm-custom-select-option-check" visibility={selected ? "visible" : "hidden"}
    viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="m3 8 3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

function ColorSwatches({ colors }: { colors: readonly string[] }) {
  return <span className="mm-custom-select-swatches" aria-hidden="true">
    {colors.map((color, index) => <span key={index} style={{ backgroundColor: color }} />)}
  </span>;
}

export function CustomSelect({
  options,
  value,
  placeholder,
  disabled = false,
  allowClear = true,
  variant = "default",
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  formatOptionLabel,
  onChange,
}: {
  options: CustomSelectOption[];
  value: string;
  placeholder: string;
  disabled?: boolean;
  allowClear?: boolean;
  variant?: "default" | "pane-target";
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  /** Expensive labels are resolved for the selected value and for the open list only. */
  formatOptionLabel?: (option: CustomSelectOption) => string;
  onChange: (value: string) => void;
}): React.JSX.Element {
  const { t } = useTranslation();
  const paneTarget = variant === "pane-target";
  const canClear = allowClear && value !== "";
  const clearInList = canClear && !paneTarget;
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const clearRef = useRef<HTMLButtonElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<(HTMLDivElement | null)[]>([]);
  const shadowRoot = useContext(ShadowRootContext);
  const selected = options.find((option) => option.value === value);
  const selectedLabel = selected && (formatOptionLabel?.(selected) ?? selected.label);
  const listedOptions = useMemo(() => open && formatOptionLabel
    ? options.map(option => ({ ...option, label: formatOptionLabel(option) })) : options,
    [formatOptionLabel, open, options]);
  const reactId = useId().replace(/:/g, "");
  const listboxId = `mm-custom-select-${reactId}-listbox`;

  const filteredOptions = useMemo(() => {
    if (!search.trim()) {
      return listedOptions;
    }
    const lower = search.trim().toLowerCase();
    return listedOptions.filter((o) => o.label.toLowerCase().includes(lower) || o.group?.toLowerCase().includes(lower));
  }, [listedOptions, search]);

  const allItems = useMemo(() => {
    const items = filteredOptions.map((option, index) => ({
      ...option,
      id: `${listboxId}-option-${index}`,
    }));
    if (clearInList) {
      items.push({
        value: "",
        label: placeholder,
        id: `${listboxId}-option-clear`,
      });
    }
    return items;
  }, [clearInList, filteredOptions, listboxId, placeholder]);

  const activeItem = focusedIndex >= 0 ? allItems[focusedIndex] : undefined;

  // フォーカスが当たった項目を表示領域にスクロール
  useEffect(() => {
    if (focusedIndex >= 0) {
      optionRefs.current[focusedIndex]?.scrollIntoView({ block: "nearest" });
    }
  }, [focusedIndex]);

  // 絞り込みが変わったときだけ、選択中または先頭の候補へ移動する
  useEffect(() => {
    if (!open) {
      return;
    }
    const selectedIndex = allItems.findIndex((item) => item.value === value);
    setFocusedIndex(selectedIndex >= 0 ? selectedIndex : (allItems.length > 0 ? 0 : -1));
  // allItems と value はこの検索入力に対応する最新レンダーの値を参照する。
  // 親の定期更新だけでアクティブ項目を巻き戻さないため search のみをトリガーにする。
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // 候補が非同期更新された場合は、現在位置を有効な範囲に収める
  useEffect(() => {
    if (!open) {
      return;
    }
    setFocusedIndex((current) => {
      if (allItems.length === 0) return -1;
      if (current < 0) return 0;
      return Math.min(current, allItems.length - 1);
    });
  }, [allItems.length, open]);

  // メニューを開いたとき検索欄へフォーカスを移し、閉じたとき絞り込みを解除する
  useEffect(() => {
    if (!open) {
      setSearch("");
      setFocusedIndex(-1);
      return;
    }
    const selectedIndex = allItems.findIndex((item) => item.value === value);
    setFocusedIndex(selectedIndex >= 0 ? selectedIndex : (allItems.length > 0 ? 0 : -1));
  // allItems と value はメニューを開いたレンダー時点の値で初期位置を決める。
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useLayoutEffect(() => {
    // The filter must own the very next key, even when a display frame is delayed.
    if (open) searchRef.current?.focus({ preventScroll: true });
  }, [open]);

  const closeMenu = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    const trigger = triggerRef.current;
    if (!restoreFocus || !trigger) return;

    const { ownerDocument } = trigger;
    const focusRoot = trigger.getRootNode();
    const activeElement = () =>
      (focusRoot instanceof ShadowRoot ? focusRoot.activeElement : null) ?? ownerDocument.activeElement;
    const focusedBeforeClose = activeElement();

    window.requestAnimationFrame(() => {
      if (triggerRef.current !== trigger || !trigger.isConnected || trigger.disabled) return;
      const focusedNow = activeElement();
      // Another control may already own focus by the time this frame runs.
      if (!focusedNow || focusedNow === ownerDocument.body || focusedNow === focusedBeforeClose) {
        trigger.focus();
      }
    });
  }, []);

  const selectItem = useCallback((itemValue: string) => {
    closeMenu(true);
    onChange(itemValue);
  }, [closeMenu, onChange]);

  // Keep the filter focused on a mouse click, but let touch scrolling proceed
  // natively. A tap generates a click; a swipe/pointer cancellation does not.
  const preserveFilterOnMouseDown = (event: React.PointerEvent) => {
    if (event.pointerType === "mouse" && event.button === 0) event.preventDefault();
  };

  const handleMenuKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (!open || e.nativeEvent.isComposing) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setFocusedIndex((previous) => {
        if (allItems.length === 0) return -1;
        return previous < 0 || previous >= allItems.length - 1 ? 0 : previous + 1;
      });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setFocusedIndex((previous) => {
        if (allItems.length === 0) return -1;
        return previous <= 0 ? allItems.length - 1 : previous - 1;
      });
    } else if (e.key === "Home") {
      e.preventDefault();
      setFocusedIndex(allItems.length > 0 ? 0 : -1);
    } else if (e.key === "End") {
      e.preventDefault();
      setFocusedIndex(allItems.length - 1);
    } else if (e.key === "Enter") {
      if (focusedIndex >= 0 && focusedIndex < allItems.length) {
        e.preventDefault();
        selectItem(allItems[focusedIndex].value);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      closeMenu(true);
    } else if (e.key === "Tab") {
      if (paneTarget && !e.shiftKey && clearRef.current) {
        e.preventDefault();
        clearRef.current.focus();
      } else {
        setOpen(false);
      }
    }
  }, [allItems, closeMenu, focusedIndex, open, paneTarget, selectItem]);

  useEffect(() => {
    if (!open) {
      setSearch("");
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      if (!root) return;
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      if (!path.includes(root)) {
        setOpen(false);
      }
    };

    const target: EventTarget = shadowRoot ?? document;
    target.addEventListener("pointerdown", handlePointerDown as EventListener, true);

    return () => {
      target.removeEventListener("pointerdown", handlePointerDown as EventListener, true);
    };
  }, [open, shadowRoot]);

  useEffect(() => {
    if (disabled) {
      setOpen(false);
    }
  }, [disabled]);

  return (
    <div
      ref={rootRef}
      className={`mm-custom-select${open ? " mm-custom-select--open" : ""}`}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onBlur={event => {
        const next = event.relatedTarget;
        // Clicking padding can focus the ancestor dialog, not a different control.
        if (paneTarget && open && next instanceof Node &&
            !event.currentTarget.contains(next) && !next.contains(event.currentTarget)) closeMenu(false);
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        className="mm-custom-select-button"
        onClick={() => {
          if (!disabled) {
            setOpen((current) => !current);
          }
        }}
        disabled={disabled}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open ? activeItem?.id : undefined}
        aria-label={ariaLabelledBy ? undefined : (ariaLabel ?? placeholder)}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        onKeyDown={(event) => {
          if ((event.key === "ArrowDown" || event.key === "ArrowUp") && !open && !disabled) {
            event.preventDefault();
            setOpen(true);
          } else if (event.key === "Escape" && open) {
            event.preventDefault();
            closeMenu(false);
          }
        }}
      >
        <span className={`mm-custom-select-label${selected ? "" : " mm-custom-select-label--placeholder"}`}>
          {selectedLabel ?? placeholder}
        </span>
        {!!selected?.swatches?.length && <ColorSwatches colors={selected.swatches} />}
        <svg className={`mm-custom-select-chevron${open ? " mm-custom-select-chevron--expanded" : ""}`} viewBox="0 0 12 12" aria-hidden="true">
          <path d="M4 2.5L7.5 6L4 9.5" />
        </svg>
      </button>
      {open ? (
        <div className={paneTarget ? "mm-custom-select-menu mm-custom-select-menu--pane-target" : "mm-custom-select-menu"}>
          {!paneTarget ? <>
          <div className="mm-custom-select-current" aria-hidden="true">
            <span className={`mm-custom-select-current-label${selected ? "" : " mm-custom-select-current-label--placeholder"}`}>
              {selectedLabel ?? placeholder}
            </span>
          </div>
          <div className="mm-custom-select-divider" aria-hidden="true" />
          </> : null}
          <div className="mm-custom-select-search">
            {paneTarget ? <span className="mm-custom-select-filter-icon" aria-hidden="true"><SearchIcon /></span> : null}
            <input
              ref={searchRef}
              type="text"
              className="mm-custom-select-search-input"
              role="searchbox"
              placeholder={t("select.filterPlaceholder")}
              value={search}
              aria-controls={listboxId}
              aria-activedescendant={activeItem?.id}
              aria-label={`${t("select.filterPlaceholder")}: ${ariaLabel ?? placeholder}`}
              aria-describedby={ariaDescribedBy}
              onChange={(e) => setSearch(e.target.value)}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                e.stopPropagation();
                handleMenuKeyDown(e);
              }}
            />
          </div>
          <div
            id={listboxId}
            role="listbox"
            aria-label={ariaLabelledBy ? undefined : (ariaLabel ?? placeholder)}
            aria-labelledby={ariaLabelledBy}
          >
            {filteredOptions.map((option, index) => {
              const item = allItems[index];
              return (
                <React.Fragment key={option.value}>
                {option.group && filteredOptions[index - 1]?.group !== option.group && (
                  <div className="mm-custom-select-group-title" role="presentation" aria-hidden="true">{option.group}</div>
                )}
                <div
                  id={item.id}
                  ref={(element) => { optionRefs.current[index] = element; }}
                  role="option"
                  aria-selected={option.value === value}
                  aria-description={option.group}
                  className={[
                    "mm-custom-select-option",
                    option.swatches?.length ? "mm-custom-select-option--swatched" : "",
                    option.value === value ? "mm-custom-select-option--selected" : "",
                    focusedIndex === index ? "mm-custom-select-option--focused" : "",
                  ].filter(Boolean).join(" ")}
                  onPointerMove={event => { if (event.pointerType === "mouse") setFocusedIndex(index); }}
                  onPointerDown={preserveFilterOnMouseDown}
                  onClick={() => selectItem(option.value)}
                >
                  <SelectOptionCheck selected={option.value === value} />
                  {paneTarget ? <span className="mm-custom-select-option-caption">{option.label}</span> : option.label}
                  {!!option.swatches?.length && <ColorSwatches colors={option.swatches} />}
                </div>
                </React.Fragment>
              );
            })}
            {clearInList ? (
              <>
                <div className="mm-custom-select-divider" role="presentation" />
                <div
                  id={`${listboxId}-option-clear`}
                  ref={(element) => { optionRefs.current[filteredOptions.length] = element; }}
                  role="option"
                  aria-selected={value === ""}
                  className={[
                    "mm-custom-select-option",
                    "mm-custom-select-option--placeholder",
                    focusedIndex === filteredOptions.length ? "mm-custom-select-option--focused" : "",
                  ].filter(Boolean).join(" ")}
                  onPointerMove={event => { if (event.pointerType === "mouse") setFocusedIndex(filteredOptions.length); }}
                  onPointerDown={preserveFilterOnMouseDown}
                  onClick={() => selectItem("")}
                >
                  <SelectOptionCheck selected={value === ""} />
                  {placeholder}
                </div>
              </>
            ) : null}
          </div>
          {filteredOptions.length === 0 ? (
            <div className="mm-custom-select-empty" role="status">{t("select.noMatch")}</div>
          ) : null}
          {paneTarget && canClear ? (
            <div className="mm-custom-select-clear-footer">
              <button
                ref={clearRef}
                type="button"
                className="mm-custom-select-clear-action"
                // WebKit does not focus buttons on tap. Keep the filter focused
                // until click activates the action, so blur cannot unmount it first.
                onPointerDown={event => { if (event.button === 0) event.preventDefault(); }}
                onClick={() => selectItem("")}
                onKeyDown={event => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    closeMenu(true);
                  }
                }}
              >
                <span aria-hidden="true"><CloseIcon /></span>
                <span>{t("select.clearSelection")}</span>
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
