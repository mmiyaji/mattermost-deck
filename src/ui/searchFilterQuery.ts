export type SearchFilterKind = "from" | "in" | "after" | "before";

export type SearchFilter = {
  kind: SearchFilterKind;
  value: string;
  /** The span of the managed token, including any whitespace after its colon. */
  start: number;
  end: number;
  raw: string;
};

type Word = { start: number; end: number };

const flag = /^(-?)(from|in|channel|before|after|on|ext):(.*)$/is;
const whitespace = /\s/;

export function normalizeSearchFilterValue(kind: SearchFilterKind, input: string): string | null {
  const value = input.trim();
  if (kind === "from" || kind === "in") {
    const slug = (kind === "from" ? value.replace(/^@/, "") : value.replace(/^[#~]/, "")).toLowerCase();
    // The stable identifier goes in the query, not a localized name or a free-form search term.
    const valid = kind === "from" ? /^[a-z0-9._-]+(?::[a-z0-9._-]+)*$/ : /^[a-z0-9._-]+$/;
    return valid.test(slug) ? slug : null;
  }

  const date = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (!date) return null;
  const year = Number(date[1]);
  const month = Number(date[2]);
  const day = Number(date[3]);
  if (year === 0 || month < 1 || month > 12 || day < 1) return null;
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const maxDay = month === 2 ? (leapYear ? 29 : 28) : ([4, 6, 9, 11].includes(month) ? 30 : 31);
  if (day > maxDay) return null;
  return date[1] + "-" + date[2].padStart(2, "0") + "-" + date[3].padStart(2, "0");
}

function scanSearchFilters(query: string): { filters: SearchFilter[]; canAppend: boolean } {
  const words: Word[] = [];
  let wordStart = -1;
  let quoted = false;
  for (let i = 0; i < query.length; i++) {
    const char = query[i];
    if (!quoted && whitespace.test(char)) {
      if (wordStart !== -1) words.push({ start: wordStart, end: i });
      wordStart = -1;
      continue;
    }
    if (wordStart === -1) wordStart = i;
    if (char === "\\" && (query[i + 1] === '"' || query[i + 1] === "\\")) {
      i++;
    } else if (char === '"') {
      quoted = !quoted;
    }
  }
  if (wordStart !== -1) words.push({ start: wordStart, end: query.length });

  let canAppend = !quoted;
  const filters: SearchFilter[] = [];
  for (let i = 0; i < words.length; i++) {
    const { start, end } = words[i];
    const match = flag.exec(query.slice(start, end));
    if (!match) continue;

    const [, exclusion, kindRaw, attachedValue] = match;
    const lowerKind = kindRaw.toLowerCase();
    const kind = lowerKind === "channel" ? "in" : lowerKind;
    let filterEnd = end;
    let rawValue = attachedValue;
    if (!rawValue) {
      // Native syntax permits whitespace after the colon. Do not allow adding
      // a token after an unfinished flag, which would consume that new token.
      const next = words[++i];
      if (!next) {
        canAppend = false;
        continue;
      }
      rawValue = query.slice(next.start, next.end);
      filterEnd = next.end;
    }

    // Keep advanced/exclusion syntax editable in the regular search field.
    if (exclusion || (kind !== "from" && kind !== "in" && kind !== "after" && kind !== "before")) continue;
    if (flag.test(rawValue)) continue;
    // An explicitly quoted filter value can be managed only if it still
    // represents a single supported identifier/date. Phrase tokens stay raw.
    const value = normalizeSearchFilterValue(kind, rawValue.replace(/^"([^"]*)"$/, "$1"));
    if (value) filters.push({ kind, value, start, end: filterEnd, raw: query.slice(start, filterEnd) });
  }
  return { filters, canAppend };
}

export function readSearchFilters(query: string): SearchFilter[] {
  return scanSearchFilters(query).filters;
}

export function addSearchFilter(query: string, kind: SearchFilterKind, rawValue: string): string {
  const value = normalizeSearchFilterValue(kind, rawValue);
  if (value === null) return query;
  const newFilter = kind + ":" + value;
  const { filters, canAppend } = scanSearchFilters(query);
  if (kind === "before" || kind === "after") {
    // Like Mattermost, use one effective bound; preserve earlier raw terms and
    // any separate exclusions when replacing a bound.
    const current = filters.filter((filter) => filter.kind === kind).at(-1);
    if (current) {
      return current.value === value ? query : query.slice(0, current.start) + newFilter + query.slice(current.end);
    }
  } else if (filters.some((filter) => filter.kind === kind && filter.value === value)) {
    return query;
  }

  if (!query.trim()) return newFilter;
  if (!canAppend) return newFilter + (whitespace.test(query[0]) ? "" : " ") + query;
  return query + (whitespace.test(query.at(-1)!) ? "" : " ") + newFilter;
}

export function removeSearchFilter(query: string, filter: SearchFilter): string {
  if (!readSearchFilters(query).some(({ start, end, raw }) => start === filter.start && end === filter.end && raw === filter.raw)) return query;
  const before = query.slice(0, filter.start);
  const after = query.slice(filter.end);
  if (!before.trim() && !after.trim()) return "";
  if (!before.trim()) return before + after.trimStart();
  if (!after.trim()) return before.trimEnd() + after;
  return before + after.trimStart();
}

