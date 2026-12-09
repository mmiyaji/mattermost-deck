import { emojify } from "node-emoji";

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

// Mattermost uses flag-xx while node-emoji uses aliases such as afghanistan or jp.
// Use the platform's registry rather than treating an arbitrary pair (e.g. ZZ) as a flag.
const regionalFlag = new RegExp("^\\p{RGI_Emoji_Flag_Sequence}$", "v");
const subdivisionFlag = /^\u{1F3F4}[\u{E0061}-\u{E007A}]+\u{E007F}$/u;
const flagAliases: ReadonlyMap<string, string> = new Map([
  ["flag-england", "england"], ["flag-scotland", "scotland"], ["flag-wales", "wales"],
  ["rainbow-flag", "rainbow_flag"],
]);

export function getReactionEmoji(name: string): { unicode: string; flagAsset?: string } | undefined {
  const normalized = name.toLowerCase();
  const region = /^flag-([a-z]{2})$/.exec(normalized)?.[1];
  const shortcode = `:${flagAliases.get(normalized) ?? normalized}:`;
  const unicode = region
    ? String.fromCodePoint(...Array.from(region, letter => 0x1f1e6 + letter.charCodeAt(0) - 97))
    : replaceEmojiShortcodes(shortcode);
  const isRegionalFlag = regionalFlag.test(unicode);
  if (unicode === shortcode || (region && !isRegionalFlag)) return undefined;
  // Windows can render these as letter pairs or bare black flags. Reuse the
  // Mattermost web client's existing, cacheable images instead of adding a CDN.
  if (isRegionalFlag || subdivisionFlag.test(unicode) || /^(?:rainbow_flag|transgender_flag|pirate_flag)$/.test(flagAliases.get(normalized) ?? normalized)) {
    return { unicode, flagAsset: Array.from(unicode, character => character.codePointAt(0)!.toString(16)).join("-") };
  }
  return { unicode };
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
