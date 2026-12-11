import React, { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CloseIcon } from "./icons";
import { addSearchFilter, normalizeSearchFilterValue, readSearchFilters, removeSearchFilter, type SearchFilterKind } from "./searchFilterQuery";

export type SearchFilterOption = { value: string; label: string };
export type SearchFilterStrings = {
  heading: string;
  sender: string;
  channel: string;
  since: string;
  until: string;
  senderPlaceholder: string;
  channelPlaceholder: string;
  apply: string;
  cancel: string;
  /** Accessible removal string with "{filter}" for the complete chip label. */
  remove: string;
};

const kinds = ["from", "in", "after", "before"] as const;
const noOptions: readonly SearchFilterOption[] = [];
const maxSuggestions = 6;

function isDateFilter(kind: SearchFilterKind) {
  return kind === "after" || kind === "before";
}

function slugLabel(kind: SearchFilterKind, value: string) {
  return kind === "from" ? "@" + value : kind === "in" ? "#" + value : value;
}

export function SearchFilterControls({
  query,
  onChange,
  channels = noOptions,
  users = noOptions,
  onRequestChannels,
  strings,
}: {
  query: string;
  onChange: (query: string) => void;
  channels?: readonly SearchFilterOption[];
  users?: readonly SearchFilterOption[];
  onRequestChannels?: () => void;
  strings: SearchFilterStrings;
}): React.JSX.Element {
  const [editorKind, setEditorKind] = useState<SearchFilterKind | null>(null);
  const [input, setInput] = useState("");
  const [activeValue, setActiveValue] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const triggers = useRef<Partial<Record<SearchFilterKind, HTMLButtonElement | null>>>({});
  const id = useId();
  const editorId = id + "-editor";
  const inputId = id + "-input";
  const optionsId = id + "-options";
  const labels: Record<SearchFilterKind, string> = { from: strings.sender, in: strings.channel, after: strings.since, before: strings.until };
  const filters = useMemo(() => readSearchFilters(query), [query]);
  const source = editorKind === "in" ? channels : users;

  // Suggestions are already in memory. No lookup or search runs until the
  // parent applies its draft query. Typing a slug still works without a match.
  const suggestions = useMemo(() => {
    if (!editorKind || isDateFilter(editorKind)) return [];
    const term = input.trim().toLowerCase().replace(/^[@#~]/, "");
    const seen = new Set(filters.filter((filter) => filter.kind === editorKind).map((filter) => filter.value));
    const list: SearchFilterOption[] = [];
    for (const option of source) {
      const value = normalizeSearchFilterValue(editorKind, option.value);
      if (!value || seen.has(value)) continue;
      if (term && !value.includes(term) && !option.label.toLowerCase().includes(term)) continue;
      seen.add(value);
      list.push({ value, label: option.label });
      if (list.length >= maxSuggestions) break;
    }
    return list;
  }, [editorKind, source, input, filters]);

  const activeIndex = suggestions.findIndex((option) => option.value === activeValue);
  const activeSuggestion = suggestions[activeIndex];
  const term = input.trim();
  const manualValue = editorKind === null ? null : normalizeSearchFilterValue(editorKind, term);
  const preferManual = /^[@#~]/.test(term) || suggestions.some((option) => option.value === manualValue);
  const labelMatches = term && !preferManual ? suggestions.filter((option) => option.label.toLowerCase() === term.toLowerCase()) : [];
  const commitValue = activeSuggestion?.value ?? (labelMatches.length > 1 ? null : labelMatches[0]?.value ?? manualValue);
  const showSuggestions = suggestions.length > 0;

  useLayoutEffect(() => {
    if (editorKind) inputRef.current?.focus();
  }, [editorKind]);

  function closeEditor(focusKind: SearchFilterKind) {
    setEditorKind(null);
    triggers.current[focusKind]?.focus({ preventScroll: true });
  }

  function openEditor(kind: SearchFilterKind) {
    if (kind === editorKind) {
      closeEditor(kind);
      return;
    }
    if (kind === "in") onRequestChannels?.();
    // Dates are single bounds; entering one again edits the effective date.
    setInput(isDateFilter(kind) ? filters.filter((filter) => filter.kind === kind).at(-1)?.value ?? "" : "");
    setActiveValue(null);
    setEditorKind(kind);
  }

  function commit(value = commitValue) {
    if (!editorKind || !value) return;
    const nextQuery = addSearchFilter(query, editorKind, value);
    if (nextQuery !== query) onChange(nextQuery);
    closeEditor(editorKind);
  }

  function handleEditorKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    event.stopPropagation();
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || !editorKind) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeEditor(editorKind);
    } else if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (showSuggestions && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const next = activeIndex < 0
        ? (direction > 0 ? 0 : suggestions.length - 1)
        : (activeIndex + direction + suggestions.length) % suggestions.length;
      setActiveValue(suggestions[next].value);
    }
  }

  function describeFilter(kind: SearchFilterKind, value: string) {
    const options = kind === "from" ? users : kind === "in" ? channels : noOptions;
    const label = options.find((option) => normalizeSearchFilterValue(kind, option.value) === value)?.label;
    return labels[kind] + ": " + (label || slugLabel(kind, value));
  }

  return (
    <div role="group" aria-labelledby={id} className="deck-search-filters" data-deck-search-filters>
      <span className="deck-search-filters-title" id={id}>{strings.heading}</span>
      {filters.length > 0 && (
        <div className="deck-search-filter-chips">
          {filters.map((filter) => {
            const description = describeFilter(filter.kind, filter.value);
            return (
              <span key={filter.kind + ":" + filter.start} className="deck-search-filter-chip" data-deck-search-filter-chip={filter.kind} title={description}>
                <span className="deck-search-filter-chip-label">{description}</span>
                <button
                  type="button" className="deck-search-filter-remove" data-deck-search-filter-remove={filter.kind}
                  aria-label={strings.remove.replace("{filter}", () => description)}
                  onClick={() => {
                    const nextQuery = removeSearchFilter(query, filter);
                    if (nextQuery !== query) onChange(nextQuery);
                    closeEditor(filter.kind);
                  }}
                ><CloseIcon /></button>
              </span>
            );
          })}
        </div>
      )}
      <div className="deck-search-filter-actions">
        {kinds.map((kind) => (
          <button
            key={kind} ref={(element) => { triggers.current[kind] = element; }} type="button"
            className="deck-search-filter-trigger" data-deck-search-filter-add={kind}
            aria-expanded={editorKind === kind} aria-controls={editorKind === kind ? editorId : undefined}
            onClick={() => openEditor(kind)}
          >
            <span aria-hidden="true">+</span> {labels[kind]}
          </button>
        ))}
      </div>
      {editorKind && (
        <div
          className="deck-search-filter-editor" id={editorId} data-deck-search-filter-editor
          onKeyDown={(event) => {
            if (event.key !== "Escape" || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            event.preventDefault();
            event.stopPropagation();
            closeEditor(editorKind);
          }}
        >
          <label className="deck-field">
            <span>{labels[editorKind]}</span>
            <input
              ref={inputRef} id={inputId} className="deck-input deck-search-filter-input" data-deck-search-filter-input
              type={isDateFilter(editorKind) ? "date" : "text"}
              role={isDateFilter(editorKind) ? undefined : "combobox"}
              aria-autocomplete={isDateFilter(editorKind) ? undefined : "list"}
              aria-expanded={isDateFilter(editorKind) ? undefined : showSuggestions}
              aria-controls={showSuggestions ? optionsId : undefined}
              aria-activedescendant={activeSuggestion ? optionsId + "-" + activeIndex : undefined}
              placeholder={editorKind === "from" ? strings.senderPlaceholder : editorKind === "in" ? strings.channelPlaceholder : undefined}
              autoComplete="off" autoCapitalize="off" spellCheck={false}
              value={input}
              onChange={(event) => {
                setInput(event.currentTarget.value);
                setActiveValue(null);
              }}
              onKeyDown={handleEditorKeyDown}
              onKeyUp={(event) => event.stopPropagation()}
              onFocus={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              onPointerDown={(event) => event.stopPropagation()}
            />
          </label>
          {showSuggestions && (
            <div role="listbox" aria-label={labels[editorKind]} className="deck-search-filter-options" id={optionsId}>
              {suggestions.map((option, index) => (
                <div
                  key={option.value} id={optionsId + "-" + index} role="option" className="deck-search-filter-option"
                  data-deck-search-filter-option={option.value}
                  aria-selected={index === activeIndex}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => commit(option.value)}
                >
                  <span>{option.label}</span>
                  {option.label !== slugLabel(editorKind, option.value) && <small>{slugLabel(editorKind, option.value)}</small>}
                </div>
              ))}
            </div>
          )}
          <div className="deck-search-filter-editor-actions">
            <button type="button" className="deck-button deck-button--secondary" onClick={() => closeEditor(editorKind)}>{strings.cancel}</button>
            <button type="button" className="deck-load-more" data-deck-search-filter-apply disabled={!commitValue} onClick={() => commit()}>{strings.apply}</button>
          </div>
        </div>
      )}
    </div>
  );
}
