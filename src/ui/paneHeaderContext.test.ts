import { expect, test } from "vitest";
import { channelPanesNeedingTeam } from "./paneHeaderContext";
import type { DeckColumn } from "./layout";
const watch = (id: string, teamId: string, channelLabel = "Operations"): DeckColumn =>
  ({ id, type: "channelWatch", teamId, channelId: id, channelLabel });

test("uses a team subtitle only to disambiguate matching channel titles across teams", () => {
  const first = watch("a", "team1"), second = watch("b", "team2", " operations "),
    sameTeam = watch("c", "team1"), differentTitle = watch("d", "team2", "Development");
  expect([...channelPanesNeedingTeam([first, sameTeam, differentTitle])]).toEqual([]);
  expect([...channelPanesNeedingTeam([first, second, sameTeam, differentTitle])]).toEqual(["a", "b", "c"]);
});

test("uses the displayed alias and ignores non-channel panes and incomplete targets", () => {
  const first = watch("a", "team1"), second = watch("b", "team2");
  expect(channelPanesNeedingTeam([first, { ...second, customTitle: "Different" },
    { ...second, type: "dmWatch" }, { ...second, channelId: undefined }]).size).toBe(0);
});
