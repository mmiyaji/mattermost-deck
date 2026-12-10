import { describe, expect, it } from "vitest";
import { getUserLabel } from "./postName";

const user = { id: "123456789", username: "aki-sato", first_name: "Aki", last_name: "Sato", nickname: "Aki" };

describe("post and DM display names", () => {
  it("uses Mattermost's username without an @ prefix", () => {
    expect(getUserLabel(user, user.id, "username")).toBe("aki-sato");
    expect(getUserLabel(user, user.id, "full_name")).toBe("Aki Sato");
    expect(getUserLabel(user, user.id, "nickname_full_name")).toBe("Aki");
    expect(getUserLabel({ id: user.id, username: user.username }, user.id, "full_name")).toBe("aki-sato");
  });

  it("retains explicit handle labels and the missing-profile fallback", () => {
    expect(getUserLabel(user, user.id, "username", true)).toBe("@aki-sato");
    expect(getUserLabel(undefined, user.id, "username")).toBe("12345678");
  });
});
