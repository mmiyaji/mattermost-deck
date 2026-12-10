import { describe, expect, it } from "vitest";
import { formatTeammateName, normaliseTeammateNamePreference, readMattermostNameSettings, resolveTeammateNameFormat } from "./displayNamePreferences";

const user = { id: "person", username: "ada", nickname: " Ace ", first_name: " Ada ", last_name: "Lovelace" };
const pref = (value: string, user_id = user.id) => ({ category: "display_settings", name: "name_format", value, user_id });

describe("Mattermost teammate name display", () => {
  it("follows the current account's preference, then the server default, then username", () => {
    expect(readMattermostNameSettings(null, [pref("nickname_full_name")], user.id)).toEqual({ format: "nickname_full_name", locked: false });
    const config = { TeammateNameDisplay: "full_name", LockTeammateNameDisplay: "false" };
    expect(readMattermostNameSettings(config, [pref("username", "other"), pref("constructor")], user.id).format).toBe("full_name");
    expect(readMattermostNameSettings(null, null, user.id).format).toBe("username");
  });

  it("allows independent overrides unless the server locks the name format", () => {
    const native = readMattermostNameSettings({ TeammateNameDisplay: "username", LockTeammateNameDisplay: "true" }, [pref("full_name")], user.id);
    expect(resolveTeammateNameFormat("full_name", native)).toBe("username");
    expect(resolveTeammateNameFormat("full_name", { ...native, locked: false })).toBe("full_name");
    expect(resolveTeammateNameFormat("mattermost", { format: "nickname_full_name", locked: false })).toBe("nickname_full_name");
    expect(normaliseTeammateNamePreference("unknown")).toBe("mattermost");
  });

  it("uses the nickname, full name, or username as appropriate without changing identities", () => {
    expect(formatTeammateName(user, "username", true)).toBe("@ada");
    expect(formatTeammateName(user, "nickname_full_name")).toBe("Ace");
    expect(formatTeammateName(user, "full_name")).toBe("Ada Lovelace");
    expect(formatTeammateName({ ...user, nickname: " " }, "nickname_full_name")).toBe("Ada Lovelace");
    expect(formatTeammateName({ ...user, first_name: "", last_name: "" }, "full_name")).toBe("ada");
  });
});
