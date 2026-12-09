import fs from "node:fs/promises";

// Manual maintenance only. Deck never downloads an emoji catalog while running.
const version = process.argv[2] ?? "11.8.2";
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("Expected a Mattermost release version (x.y.z)");
const source = `https://raw.githubusercontent.com/mattermost/mattermost/v${version}/webapp/channels/src/utils/emoji.json`;
const response = await fetch(source);
if (!response.ok) throw new Error(`Could not read ${source}: ${response.status}`);
const entries = await response.json();
if (!Array.isArray(entries) || entries.length < 1_000) throw new Error("Unexpected emoji catalog");

// Keep only the interoperable names and code points; omit images and descriptions.
// The prefix marks entries for which Deck should use the host's own image.
const rows = entries.map(({ unified, short_names, category }) => {
  if (!Array.isArray(short_names) || !short_names.length || short_names.some(name => !/^[a-z0-9_+-]{1,128}$/i.test(name))) {
    throw new Error(`Unexpected emoji names: ${JSON.stringify(short_names)}`);
  }
  if (!unified && short_names.length === 1 && short_names[0] === "mattermost") return ["!mattermost", "mattermost"];
  if (typeof unified !== "string" || !/^[a-f0-9]+(?:-[a-f0-9]+)*$/i.test(unified)) throw new Error(`Unexpected code point: ${unified}`);
  return [(category === "flags" ? "!" : "") + unified.toLowerCase(), short_names.join(" ")];
});
const compact = ["{", `  \"source\": ${JSON.stringify(source)},`, '  "entries": [',
  rows.map(row => "    " + JSON.stringify(row)).join(",\n"), "  ]", "}", ""].join("\n");
await fs.writeFile(new URL("../src/ui/mattermostEmojiCatalog.json", import.meta.url), compact, "utf8");
console.log(`Prepared ${rows.length} Mattermost emoji entries from ${version}`);
