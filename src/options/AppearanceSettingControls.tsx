import { useTranslation } from "react-i18next";

export function DefaultValue({ value, id }: { value: string; id?: string }) {
  const { t } = useTranslation();
  return <span id={id} className="options-default-value">{t("options.appearanceDefault", { value })}</span>;
}

export function AppearanceRange({ id, label, hint, min, max, value, defaultValue, unit, onChange, numeric = true, formatValue }: {
  id: string;
  label: string;
  hint?: string;
  min: number;
  max: number;
  value: number;
  defaultValue: number;
  unit: "px" | "%" | "";
  formatValue?: (value: number) => string;
  onChange: (value: number) => void;
  numeric?: boolean;
}) {
  const display = formatValue ?? ((number: number) => number + unit);
  const describedBy = [id + "-default", hint && id + "-hint"].filter(Boolean).join(" ");
  return <div className="options-field options-appearance-range">
    <div className="options-appearance-field-heading">
      <label id={id + "-label"} className="options-label" htmlFor={id}>{label}</label>
      <DefaultValue id={id + "-default"} value={display(defaultValue)} />
    </div>
    <div className="options-appearance-range-row">
      <input id={id} type="range" data-testid={id} min={min} max={max} step={1} value={value}
        aria-describedby={describedBy} aria-valuetext={display(value)} list={id + "-ticks"}
        onChange={(e) => onChange(e.currentTarget.valueAsNumber)} />
      <datalist id={id + "-ticks"}><option value={defaultValue} /></datalist>
      {numeric ? <div className="options-appearance-range-number">
        <input type="number" className="options-input" min={min} max={max} step={1} value={value}
          aria-labelledby={id + "-label"} aria-describedby={describedBy}
          onChange={(e) => {
            const next = e.currentTarget.valueAsNumber;
            if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, Math.round(next))));
          }} />
        <span aria-hidden="true">{unit}</span>
      </div> : <span className="options-appearance-range-readout" data-testid={id + "-value"}>{display(value)}</span>}
    </div>
    {hint && <span id={id + "-hint"} className="options-hint">{hint}</span>}
  </div>;
}

export function AppearanceToggle({ id, label, hint, enabled, defaultEnabled, onChange }: {
  id: string; label: string; hint: string; enabled: boolean; defaultEnabled: boolean;
  onChange: (value: boolean) => void;
}) {
  const { t } = useTranslation();
  return <label className="options-appearance-toggle">
    <span className="options-appearance-toggle-copy">
      <span className="options-appearance-field-heading">
        <span className="options-label" id={id + "-label"}>{label}</span>
        <DefaultValue id={id + "-default"} value={t(defaultEnabled ? "options.appearanceOn" : "options.appearanceOff")} />
      </span>
      <span className="options-hint" id={id + "-hint"}>{hint}</span>
    </span>
    <input type="checkbox" data-testid={id} checked={enabled} aria-labelledby={id + "-label"}
      aria-describedby={id + "-default " + id + "-hint"} onChange={(e) => onChange(e.currentTarget.checked)} />
  </label>;
}
