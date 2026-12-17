import type { DeckColumn } from "./layout";

/** Distinguish equal channel titles across teams without giving every pane a subtitle. */
export function channelPanesNeedingTeam(columns: readonly DeckColumn[]): ReadonlySet<string> {
  const named = new Map<string, { ids: string[]; teams: Set<string> }>();
  for (const { id, type, teamId, channelId, channelLabel, customTitle } of columns) {
    if (type !== "channelWatch" || !teamId || !channelId) continue;
    const key = (customTitle?.trim() || channelLabel?.trim())?.normalize("NFKC").toLowerCase();
    if (!key) continue;
    const group = named.get(key) ?? { ids: [], teams: new Set<string>() };
    group.ids.push(id);
    group.teams.add(teamId);
    named.set(key, group);
  }
  return new Set([...named.values()].filter(group => group.teams.size > 1).flatMap(group => group.ids));
}
