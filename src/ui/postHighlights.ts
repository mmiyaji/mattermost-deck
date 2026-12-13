import { replaceEmojiShortcodes } from "./emoji";
import { buildHighlightPattern } from "./postText";

export interface PostHighlights {
  terms: string[];
  normalMentions: string[];
}

export type PostHighlightInput = string[] | PostHighlights;

export const NO_POST_HIGHLIGHTS: PostHighlights = { terms: [], normalMentions: [] };

export function withSearchHighlights(base: PostHighlights, searchTerms: string[]): PostHighlights {
  if (!searchTerms.length) return base;
  const search = new Set(searchTerms.map(term => term.toLowerCase()));
  return {
    terms: [...searchTerms, ...base.terms.filter(term => !search.has(term.toLowerCase()))],
    normalMentions: base.normalMentions.filter(term => !search.has(term)),
  };
}

export function compilePostHighlights(input: PostHighlightInput) {
  const terms = Array.isArray(input) ? input : input.terms;
  const normalMentions = Array.isArray(input) ? [] : input.normalMentions;
  return {
    pattern: buildHighlightPattern(terms.map(replaceEmojiShortcodes)),
    isNormalMention: (value: string) => normalMentions.length > 0 && normalMentions.includes(value.toLowerCase()),
  };
}
