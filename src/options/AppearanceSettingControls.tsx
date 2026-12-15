import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsSwitch } from "./SettingsControls";

export function DefaultValue({ value, id, disabled, keepFocus, onReset }: {
  value: string; id: string; disabled?: boolean; keepFocus?: boolean; onReset: () => void;
}) {
  const { t } = useTranslation();
  const action = t("options.appearanceResetDefault", { value });
  return <button type="button" className="options-default-value" disabled={disabled}
    aria-label={action} aria-describedby={id.replace(/-default$/, "-label")} title={disabled ? undefined : action} onClick={onReset}
    onMouseDown={keepFocus ? event => event.preventDefault() : undefined}>
    <span id={id}>{t("options.appearanceDefault", { value })}</span>
  </button>;
}

export function AppearanceSegments<T extends string>({ id, options, value, onChange }: {
  id: string; options: ReadonlyArray<{ value: T; label: string }>; value: T; onChange: (value: T) => void;
}) {
  return <div className="options-segmented" role="radiogroup" aria-labelledby={id + "-label"}
    aria-describedby={id + "-default " + id + "-hint"}>
    {options.map(option => <label className="options-segment" key={option.value}>
      <input type="radio" name={id} value={option.value} checked={option.value === value}
        onChange={() => onChange(option.value)} />
      <span>{option.label}</span>
    </label>)}
  </div>;
}

const RANGE_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);

export function AppearanceRange({ id, label, hint, min, max, value, defaultValue, unit, onChange, onCommit, numeric = true, formatValue, reserveReadout }: {
  id: string;
  label: string;
  hint?: string;
  min: number;
  max: number;
  value: number;
  defaultValue: number;
  unit: "px" | "%" | "";
  formatValue?: (value: number) => string;
  reserveReadout?: string;
  onChange: (value: number) => void;
  onCommit: (value: number) => void;
  numeric?: boolean;
}) {
  const [numberDraft, setNumberDraft] = useState<string | null>(null);
  const numberStart = useRef(value);
  const gesture = useRef<{ pointer: number | null; initial: number; latest: number } | null>(null);
  const callbacks = useRef({ onChange, onCommit });
  callbacks.current = { onChange, onCommit };
  const finish = (cancel = false) => {
    const active = gesture.current;
    gesture.current = null;
    if (active && active.latest !== active.initial) {
      if (cancel) callbacks.current.onChange(active.initial);
      else callbacks.current.onCommit(active.latest);
    }
  };
  useEffect(() => {
    const endPointer = (event: PointerEvent) => {
      if (gesture.current?.pointer === event.pointerId) finish(event.type === "pointercancel");
    };
    const endOnWindowBlur = () => finish(true);
    window.addEventListener("pointerup", endPointer, true);
    window.addEventListener("pointercancel", endPointer, true);
    window.addEventListener("blur", endOnWindowBlur);
    return () => {
      window.removeEventListener("pointerup", endPointer, true);
      window.removeEventListener("pointercancel", endPointer, true);
      window.removeEventListener("blur", endOnWindowBlur);
      finish(true);
    };
  }, []);
  const begin = (pointer: number | null) => {
    if (!gesture.current) gesture.current = { pointer, initial: value, latest: value };
  };
  const commitNumber = (raw: string) => {
    if (numberDraft === null) return;
    setNumberDraft(null);
    const next = raw.trim() ? Number(raw) : NaN;
    if (Number.isFinite(next)) onCommit(Math.min(max, Math.max(min, Math.round(next))));
    else onChange(numberStart.current);
  };
  const display = formatValue ?? ((number: number) => number + unit);
  const describedBy = [id + "-default", hint && id + "-hint"].filter(Boolean).join(" ");
  return <div className="options-field options-appearance-range">
    <div className="options-appearance-field-heading">
      <label id={id + "-label"} className="options-label" htmlFor={id}>{label}</label>
      <DefaultValue id={id + "-default"} value={display(defaultValue)} disabled={value === defaultValue}
        keepFocus={numberDraft !== null} onReset={() => {
          gesture.current = null;
          numberStart.current = defaultValue;
          setNumberDraft(null);
          onCommit(defaultValue);
        }} />
    </div>
    <div className="options-appearance-range-row">
      <input id={id} type="range" data-testid={id} min={min} max={max} step={1} value={value}
        aria-describedby={describedBy} aria-valuetext={display(value)} list={id + "-ticks"}
        onPointerDown={(e) => { if (e.isPrimary && e.button === 0) begin(e.pointerId); }}
        onKeyDown={(e) => { if (RANGE_KEYS.has(e.key)) begin(null); }}
        onKeyUp={(e) => { if (RANGE_KEYS.has(e.key) && gesture.current?.pointer === null) finish(); }}
        onBlur={() => { if (gesture.current?.pointer === null) finish(); }}
        onChange={(e) => {
          const next = e.currentTarget.valueAsNumber;
          if (gesture.current) {
            gesture.current.latest = next;
            onChange(next);
          } else onCommit(next);
        }} />
      <datalist id={id + "-ticks"}><option value={defaultValue} />{reserveReadout && <option value={max} />}</datalist>
      {numeric ? <div className="options-appearance-range-number">
        <input type="number" className="options-input" min={min} max={max} step={1} value={numberDraft ?? value}
          aria-labelledby={id + "-label"} aria-describedby={describedBy}
          onChange={(e) => {
            setNumberDraft(e.currentTarget.value);
            const next = e.currentTarget.valueAsNumber;
            if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, Math.round(next))));
          }}
          onFocus={() => { numberStart.current = value; }}
          onBlur={(e) => commitNumber(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            } else if (e.key === "Escape" && numberDraft !== null) {
              e.preventDefault();
              setNumberDraft(null);
              onChange(numberStart.current);
            }
          }} />
        <span aria-hidden="true">{unit}</span>
      </div> : <span className="options-appearance-range-readout" data-testid={id + "-value"}
        data-reserve-value={reserveReadout}><span>{display(value)}</span></span>}
    </div>
    {hint && <span id={id + "-hint"} className="options-hint">{hint}</span>}
  </div>;
}

export function AppearanceToggle({ id, label, hint, enabled, defaultEnabled, onChange }: {
  id: string; label: string; hint: string; enabled: boolean; defaultEnabled: boolean;
  onChange: (value: boolean) => void;
}) {
  const { t } = useTranslation();
  return <div className="options-appearance-toggle">
    <span className="options-appearance-toggle-copy">
      <span className="options-appearance-field-heading">
        <label className="options-label" id={id + "-label"} htmlFor={id}>{label}</label>
        <DefaultValue id={id + "-default"} value={t(defaultEnabled ? "options.appearanceOn" : "options.appearanceOff")}
          disabled={enabled === defaultEnabled} onReset={() => onChange(defaultEnabled)} />
      </span>
      <label className="options-hint" id={id + "-hint"} htmlFor={id}>{hint}</label>
    </span>
    <SettingsSwitch id={id} data-testid={id} checked={enabled} aria-labelledby={id + "-label"}
      aria-describedby={id + "-default " + id + "-hint"} onCheckedChange={onChange} />
  </div>;
}

// The native change event fires when the picker commits, unlike its live input events.
export function AppearanceColor({ value, onFocus, onPreview, onCommit }: {
  value: string;
  onFocus: () => void;
  onPreview: (value: string) => void;
  onCommit: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const callback = useRef(onCommit);
  callback.current = onCommit;
  useEffect(() => {
    const control = input.current;
    if (!control) return;
    const commit = () => callback.current(control.value);
    control.addEventListener("change", commit);
    return () => control.removeEventListener("change", commit);
  }, []);
  return <input ref={input} type="color" value={value} onFocus={onFocus}
    onInput={event => onPreview(event.currentTarget.value)} />;
}
