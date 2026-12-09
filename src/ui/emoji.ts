import { emojify } from "node-emoji";
import mattermostEmojiCatalog from "./mattermostEmojiCatalog.json";

/** Mattermost shortcodes that node-emoji does not know under the same name. */
const MATTERMOST_ALIASES: Readonly<Record<string, string>> = {
  thumbsup: "👍",
  thumbsdown: "👎",
  simple_smile: "🙂",
  slightly_smiling_face: "🙂",
  upside_down_face: "🙃",
  "100": "💯",
};

const SHORTCODE_SOURCE = ":([a-z0-9_+-]+):";

let reactionCodes: ReadonlyMap<string, string> | undefined;

export function getReactionEmoji(name: string): { unicode?: string; systemAsset?: string } | undefined {
  if (!reactionCodes) {
    const codes = new Map<string, string>();
    for (const [code, aliases] of mattermostEmojiCatalog.entries) {
      for (const alias of aliases.split(" ")) codes.set(alias, code);
    }
    reactionCodes = codes;
  }
  const normalized = name.toLowerCase();
  const source = reactionCodes.get(normalized);
  if (source) {
    const image = source.startsWith("!");
    const code = image ? source.slice(1) : source;
    if (code === "mattermost") return { systemAsset: code };
    const unicode = String.fromCodePoint(...code.split("-").map(point => Number.parseInt(point, 16)));
    return image ? { unicode, systemAsset: code } : { unicode };
  }
  // Non-catalog extensions and older aliases may still have a local Unicode
  // representation. Do not guess a URL for an unrecognized reaction name.
  const shortcode = `:${normalized}:`;
  const unicode = replaceEmojiShortcodes(shortcode);
  return unicode === shortcode ? undefined : { unicode };
}

/**
 * Replaces known `:shortcode:` names with Unicode emoji. Unknown names,
 * including workspace custom emoji, are left untouched.
 */
export function replaceEmojiShortcodes(text: string): string {
  if (!text.includes(":")) return text;
  const withAliases = text.replace(new RegExp(SHORTCODE_SOURCE, "gi"), (match, name: string) => MATTERMOST_ALIASES[name.toLowerCase()] ?? match);
  return emojify(withAliases, { fallback: (name: string) => `:${name}:` });
}
