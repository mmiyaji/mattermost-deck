import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { normaliseTeammateNamePreference } from "../mattermost/displayNamePreferences";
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
    return new Set(["UTC", ...(local ? [local] : []), ...Intl.supportedValuesOf("timeZone")]);
  }, []);
  const tzOptions = useMemo(() => {
    const available = new Set(zones);
    if (settings.postTimeZonePreference !== "mattermost") available.add(settings.postTimeZonePreference);
    return Array.from(available, value => ({ value, label: value.replace(/_/g, " ") }));
  }, [zones, settings.postTimeZonePreference]);

  const field = (id: string, label: string, hint: string, options: CustomSelectOption[], value: string, update: (value: string) => void) => (
    <div className="options-field">
      <span id={id + "-label"} className="options-label">{label}</span>
      <CustomSelect options={[follow, ...options]} value={value} onChange={update}
        ariaLabelledBy={id + "-label"} ariaDescribedBy={id + "-hint"} allowClear={false} placeholder={follow.label} />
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
      tzOptions, settings.postTimeZonePreference, value => onChange({ postTimeZonePreference: normalisePostTimeZonePreference(value) }))}
  </>;
}
