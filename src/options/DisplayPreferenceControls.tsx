import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { normaliseTeammateNamePreference } from "../mattermost/displayNamePreferences";
import { formatTimeZoneOptionLabel } from "./timeZoneLabels";
import { DefaultValue } from "./AppearanceSettingControls";
import { CustomSelect, type CustomSelectOption } from "../ui/CustomSelect";
import { normalisePostClockPreference, normalisePostTimeZonePreference, type DeckSettings } from "../ui/settings";

type DisplayPreferences = Pick<DeckSettings, "teammateNamePreference" | "postClockPreference" | "postTimeZonePreference">;

export function DisplayPreferenceControls({ settings, onChange }: {
  settings: DisplayPreferences;
  onChange: (patch: Partial<DisplayPreferences>) => void;
}) {
  const { t } = useTranslation();
  const follow = { value: "mattermost", label: t("options.displayFollowMattermost") };
  const zones = useMemo(() => {
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const values = new Set(["UTC", ...(local ? [local] : []), ...Intl.supportedValuesOf("timeZone")]);
    return Array.from(values, value => ({ value, label: value.replace(/_/g, " ") }));
  }, []);
  const formatZoneLabel = useMemo(() => {
    const instant = new Date();
    const labels = new Map<string, string>();
    return (option: CustomSelectOption) => {
      if (option.value === "mattermost") return option.label;
      let label = labels.get(option.value);
      if (label === undefined) {
        label = formatTimeZoneOptionLabel(option.value, instant);
        labels.set(option.value, label);
      }
      return label;
    };
  }, []);
  const selectedZone = settings.postTimeZonePreference;
  const tzOptions = useMemo(() => selectedZone === "mattermost" || zones.some(zone => zone.value === selectedZone)
    ? zones : [...zones, { value: selectedZone, label: selectedZone.replace(/_/g, " ") }],
    [zones, selectedZone]);

  const field = (id: string, label: string, hint: string, options: CustomSelectOption[], value: string, update: (value: string) => void,
    formatOptionLabel?: (option: CustomSelectOption) => string) => (
    <div className="options-field">
      <div className="options-appearance-field-heading">
        <span id={id + "-label"} className="options-label">{label}</span>
        <DefaultValue id={id + "-default"} value={follow.label} disabled={value === follow.value} onReset={() => update(follow.value)} />
      </div>
      <CustomSelect options={[follow, ...options]} value={value} onChange={update} formatOptionLabel={formatOptionLabel}
        ariaLabelledBy={id + "-label"} ariaDescribedBy={id + "-default " + id + "-hint"} allowClear={false} placeholder={follow.label} />
      <span id={id + "-hint"} className="options-hint">{hint}</span>
    </div>
  );
  return <>
    {field("teammate-name-display", t("options.teammateNameLabel"), t("options.teammateNameHint"), [
      { value: "username", label: t("options.teammateNameUsername") },
      { value: "nickname_full_name", label: t("options.teammateNameNickname") },
      { value: "full_name", label: t("options.teammateNameFull") },
    ], settings.teammateNamePreference, value => onChange({ teammateNamePreference: normaliseTeammateNamePreference(value) }))}
    {field("clock-display", t("options.clockDisplayLabel"), t("options.clockDisplayHint"), [
      { value: "12h", label: t("options.clockDisplay12h") },
      { value: "24h", label: t("options.clockDisplay24h") },
    ], settings.postClockPreference, value => onChange({ postClockPreference: normalisePostClockPreference(value) }))}
    {field("timezone-display", t("options.timezoneDisplayLabel"), t("options.timezoneDisplayHint"),
      tzOptions, settings.postTimeZonePreference, value => onChange({ postTimeZonePreference: normalisePostTimeZonePreference(value) }), formatZoneLabel)}
  </>;
}
