# Mattermost Deck

[日本語 README](./README.ja.md)

Mattermost Deck is a Chrome extension that adds a monitoring-oriented multi-pane workspace to the right side of Mattermost Web while keeping Mattermost itself as the primary UI for login, posting, editing, navigation, and threads.

[Install Mattermost Deck from the Chrome Web Store](https://chromewebstore.google.com/detail/mattermost-deck/imbnblgiedelpebcfkenbhomcibomdpi)

## Public Website

The Mattermost Deck introduction and legal pages are published with Cloudflare Pages:

- Website: https://mattermost-deck.ruhenheim.org/
- Privacy Policy: https://mattermost-deck.ruhenheim.org/privacy/
- Terms of Use: https://mattermost-deck.ruhenheim.org/terms/

The static site lives in `docs/`. The workflow in
`.github/workflows/cloudflare-pages.yml` validates and deploys it to the
Cloudflare Pages project named `mattermost-deck` after site changes reach
`main`. The repository must define `CLOUDFLARE_ACCOUNT_ID` and a
least-privilege `CLOUDFLARE_API_TOKEN` with Cloudflare Pages edit access.

## Screenshots

Mattermost-style posts with the host's light theme:

![Mattermost Deck overview](./docs/assets/readme-overview.png)

Mattermost-style posts with the host's dark theme:

![Mattermost Deck overview dark](./docs/assets/readme-overview-dark.png)

Example: a two-row layout with custom pane titles:

![Two-row pane layout](./docs/assets/layout-two-rows.png)

## Features

- Expand long posts with **Read more**. In Mattermost-style, hover over a consecutive post or focus an action to see its time in the avatar column. Posts can display bold, italics, inline code, fenced code blocks, lists, and named HTTP(S) links. Standard cards can expand long lists and fenced code blocks; Compact keeps a short inline preview.
- Click anywhere on the collapsed Deck bar to reopen it. The Deck icon identifies the bar.
- Open **More actions (☰) → Settings** for Deck-wide settings. The header and row-end **+** menus group pane types the same way; a row-end button fixes where the pane will be added. The quick action names the channel when it can be identified, and the newly added pane is briefly outlined.
- Select a pane title to open its settings. Settings start closed on first launch and when restoring a saved view. Adding a channel, DM, or search pane without a target opens that pane’s settings automatically.
- Use the expand button to temporarily fill Deck with one pane. Press it again or press Esc to restore the layout and scroll position.
- To remove a pane, choose **Remove from Deck** at the bottom of its settings and confirm. This does not delete Mattermost posts.
- Use **Merged watch**, channel chips, surrounding posts, quiet thread actions, and **Diagnostics**. See [Everyday use](#everyday-use) for the controls.
- With your pointer over an open thread, pinned-post list, or surrounding-post view, the mouse Back button returns within that pane. Outside the view it remains the browser Back button. From a thread or surrounding-post view, use the arrow in the header to jump to that exact post in Mattermost without closing the Deck view.
- Use a post's **⋯** menu to save or unsave it in Mattermost. The **Saved** pane uses the same private bookmarks as Mattermost; Deck's ★ Favorites and shared channel pins remain separate.
- To copy a complete fenced code block, select the copy icon at the top right of that block after expanding the post if needed. In Compact mode, open **Around this post** to see the complete code. If clipboard access is blocked, Deck shows selectable code instead.
- Deck shows Mattermost’s **Important** and **Urgent** labels beside the timestamp in all post styles when the server provides them. Standard posts have no badge.
- Deck renders Markdown headings, quotes, strikethrough, read-only task lists, and tables. Expand the post to read a table; wide tables scroll within the table rather than the pane. In Compact mode, use **Around this post** for the expanded layout.
- Fenced code blocks use the declared language when supported and can recognize common unlabelled snippets. Uncertain, unsupported, and large blocks remain plain text. The upper-right icon copies the original code without changing whitespace or line endings beyond the browser's clipboard normalization.
- Search panes accept author, channel, and date filters. Use a post's **⋯** menu to copy its link.
- Rename a pane from its settings, by right-clicking its title, or with F2. Save an empty title to restore the original. Aliases are kept in saved sets and layout exports. The title shows a small pause icon when periodic refresh is off.
- In a channel pane, select the member count to see the roster or open a person's DM in Mattermost. Pane settings include channel information, pinned posts, and a shortcut to the original channel. Pinned posts open in the pane; **Back to channel** restores the reading position.
- Drag a pane title to change its position, including between rows. A filled, dashed placeholder shows the destination. Edges that can still scroll horizontally are lightly highlighted while dragging. Release to save, or press Escape to cancel.
- Each row scrolls horizontally on its own. Drag the divider to adjust the split in two rows. With three or four rows, drag a row’s bottom edge to adjust only that row. Double-click a height handle or press Home to reset; up/down keys adjust the height. Saved sets and layout exports retain the heights.
- Resize each pane by dragging its right edge (200–800 px). Double-click or press Home on the resize handle to restore the default width; arrow keys adjust it. Saved sets and layout exports retain the widths and arrangement.

- Resizable right-side deck that gives a Mattermost right pane, such as a thread, search results, or pinned posts, its full measured width by shrinking Deck by the same amount; it collapses to a 52 px rail when less than 280 px would remain, then restores the requested width and scroll position. An explicit manual resize may expand Deck while keeping at least 320 px of Mattermost visible; automatic preferred sizing reserves 720 px.
- Pane types:
  - `mentions`
  - `channelWatch`
  - `mergedWatch`
  - `dmWatch`
  - `keywordWatch` (legacy layout-import compatibility; new keyword workflows use a search pane plus highlighting)
  - `search`
  - `favorites`
  - `saved`
  - `diagnostics`
- Personal Favorites pane with add/remove star controls on Deck posts, independent of Mattermost saved posts and shared pins. Keeps up to 100 favorites per server/account in this browser, displays cached posts first, and refreshes in a batch every five minutes while the pane is open. Includes manual refresh and pause. Cached bodies older than seven days are discarded on the next load; favorite membership remains until removed.
- Each post pane has a subtle search icon for instantly filtering loaded posts by message or author. Shows the query and match count, waits for IME composition, and supports clear and Escape. Filters are independent per pane, remain in memory only, and do not request additional server data.
- Layout export and import as JSON
- Optional realtime updates with a Mattermost PAT
- Mattermost-aligned mention collection across teams and joined channels, including custom mention keys, group and special mentions, CRT and non-CRT thread semantics, and DM/GM conversations
- Derive a review pane from mentions to retain posts until explicitly confirmed, with shared fetching, five-second undo, confirmation history, and durable pending posts.
- Hide posts by author or conversation with exclusions shared by normal and review mentions and saved per server/account.
- Optional per-server profiles for switching between multiple saved setting sets
- Mattermost-aware colors, optional pane accents, and three post displays: Standard (cards), Compact, and Mattermost-style.
- Select a reaction summary to see who reacted, including custom Mattermost emoji. You can add your own reaction to an existing emoji or remove it in the details. Reaction display is optional in Appearance.
- Inline URL detection and truncation for long tokens in post bodies
- Mentions, watched channels, and DMs load new posts automatically. By default, reading older posts keeps your position; select the floating count when you want to jump to the latest.
- Open **Views** for panes with new posts and jump to the latest post in the selected pane. The New divider shows where the additions start. Other panes and Mattermost read state stay unchanged. Turn the badge, pane list, and divider off under **Settings → Behavior → Show Deck new posts**. In a narrow header, the list is under **More actions**.
- The Deck header shows when updates are interrupted. Loaded posts stay visible, and **Reconnect** retries without reloading the page. If only the live connection is interrupted, periodic refresh continues.
- Reply post indicator and reply-aware navigation that opens standalone replies in Mattermost thread view
- Diagnostics pane with lightweight recent sync hints, plus a Performance tab with API endpoint summary, recent trace logs, and JSONL export
- Japanese, English, German, Chinese (Simplified), French, Russian, Ukrainian, Spanish, and Korean UI
- Localized extension package name and description for Chrome
- Direct links from Settings to the official website, privacy policy, terms, support, and Chrome Web Store listing

## Arrange and save your workspace

Choose **Reorder panes** from pane settings or **Views** to drag panes or move them with the arrow keys. **Done**, a click outside the panes, or Enter / Space on a drag handle saves the new layout. **Cancel** or Esc leaves the original layout. In multi-row views, only the far-left column can be full height. When it leaves too little room, scroll the bottom of Deck horizontally to move the tall pane out of view. Each row still scrolls horizontally on its own. Drop a regular pane on the full-height pane to trade places. **Remove from Deck** is at the bottom of pane settings and never deletes Mattermost posts.

Open **Views** to switch between **Single row** and **Stacked rows**. The first stacked layout uses two rows; use **Add a row below** to expand to four. In the header **Add** menu, choose **Add pane to the right** or **Add a row below**, then choose the pane type. The pane-area shortcuts also let you add panes or rows directly.

| Views action | What it does |
| --- | --- |
| **Pane width: Auto-fit / Manual** | Auto-fit keeps each row’s panes equally wide as Deck resizes. Choose a row from **Add** in the header instead of a separate button column. Hover or focus a row chip to outline that row without changing the selection. Manual restores the prior widths and the right-edge Add buttons, and lets you drag pane boundaries. |
| **Equalize pane widths** (Manual) | Fits panes to the available width of each row once, without moving them. |
| **Restore default pane widths** (Manual) | Clears individual widths and uses the preferred pane width in Settings → Appearance. |
| **Balance panes across rows** | Redistributes panes across rows while keeping their order. |
| **Equalize row heights** | Clears custom heights and restores equal automatic heights. |

Select **Views → Save current set** and give the set a name to keep the current panes, their order, sizes, and width mode. Select the saved name to restore the arrangement. Hover over the save button or focus it with the keyboard to read its ⓘ help. The trash icon asks for confirmation and removes only the saved set, not the panes currently on screen. Use layout export and import for a separate JSON copy.

## Everyday use

### Read several channels in one pane

Choose **Add → Merged watch**. In the pane title settings, choose one team and one to five channels you have joined. The pane shows recent posts newest first, each labelled with its channel. It shows up to 20 posts per channel and 80 in total, rather than the full history. Overlapping watch panes share updates for the same channel, and the pane stops scheduling its own refresh while hidden.

Select a channel chip to filter the display or select **All** to clear it. This works with the magnifier's search within the loaded posts. Switching chips makes no server request and does not change the saved layout. To change what the pane watches, open its settings from the pane title.

### Read the context or open a thread

- **View surrounding posts**: Open the post's **⋯** menu to see up to two earlier and two later top-level posts in its channel. For a reply, the window uses that reply's timestamp. **Back to previous view** restores your feed and reading position.
- **Open thread**: This action appears only when Deck knows the post belongs to a thread. In a full post, hover or focus its actions. In Compact or on touch devices, use **⋯**. **Open thread** shows the parent post and its replies in the same Deck pane, without navigating Mattermost. **Back to posts** returns to your previous list and reading position. Long threads load one page at a time. In the post list, replies have a slim marker at the outer edge and an arrow beside a visible timestamp. If the parent text is already available, Deck shows a quiet, one-line excerpt beside the arrow; inside the thread there’s just one Replies heading. With **Choose action** enabled, clicking a reply lets you read the thread in Deck or open it in Mattermost. The inline arrow and parent excerpt open the thread directly in Deck.
- Edited posts are marked **Edited** next to their timestamp. Channel and team joins and leaves appear as individual **System** notices, without the person's author avatar.

### Pause new-post notices or check the connection

- In a Mentions, Channel Watch, or DM pane, open its settings and choose **Pause new-post notices** for 15, 30, or 60 minutes. Only that pane's Deck notices pause. Posts still update, and read state and Mattermost notifications stay unchanged. You can resume early; reloading the tab also ends the pause.
- If posts aren't updating, choose **Add → Diagnostics**. Check the time of the last successful post update and any recent issues. If only realtime is reconnecting, Diagnostics shows whether scheduled updates continue. Use the same **Reconnect** action as the header when needed. Sync logs and performance details are available on demand.

## Mention Review

Use the controls in a mentions pane to duplicate it as a review pane or convert it in place. Duplication keeps the original and adds a review pane beside it for the same teams; conversion preserves its teams, title, and position. The adjacent information buttons explain each choice and confirmation behavior; activate them again, press Escape, or click outside to close the explanation. Review includes the personal and special mentions collected by normal mentions, such as `@all`, `@channel`, and `@here`.

Explicitly confirm a post to remove it from pending review. A five-second undo remains available even when the controls are collapsed; confirmation history lets you restore it afterward. Opening a post or marking it read in Mattermost never confirms it. Returning a review pane to normal mentions preserves pending posts and confirmation history for later use.

Pending posts and confirmation state are saved in this browser per server/account and shared across review panes showing the same post. Collection continues after the original mentions pane is closed, and pending posts are retained independently of normal mention cache limits and expiry. Initially available historical posts are also pending; this is the collected range, not necessarily the server's complete history. Load older posts to extend it. Clearing extension data also clears confirmation state.

Mention display caching is enabled by default: recent posts appear while the feed refreshes after restart. The extension service worker stores up to 100 compact posts per feed scope in IndexedDB, bounded to 64 scopes, 16 MiB total and 24 hours, with least recently used scopes evicted first. Settings → Behavior → Keep mentions after a restart disables persistent caching and deletes those snapshots; existing explicit opt-outs are preserved. This display cache is separate from pending posts and confirmation decisions. See [storage design](docs/mention-cache-storage.md). The [store retention policy](docs/storage-policy.md) covers favorites, diagnostics, settings and in-memory metadata as well.

Confirmation decisions have no count limit or expiry. History bodies are retained for the latest 200 confirmations; under storage pressure, confirmed bodies are removed before retrying the save. Removed bodies no longer appear in history, but fetching those posts again never makes them pending. Pending posts are never removed by this cleanup. If storage cannot be freed, a save error is shown.

## Mention Display Exclusions

Use a post's hover or keyboard-focus action menu to hide its author or conversation. On touch devices the menu remains visible. Author exclusions apply to posts written by that person; conversation exclusions cover the root post and all replies, including future replies.

The collapsible mention controls let you search for and add authors, remove author or conversation exclusions, and temporarily show excluded posts. Exclusions are shared by normal and review mentions and saved in this browser per server/account. Temporary display is per pane and resets after restart.

Exclusions affect display only: fetching, Mattermost notifications, read state, and confirmation state are unchanged. Excluded review posts remain pending and return when the exclusion is removed. If saving fails, posts stay visible and an error is shown.

## How It Works

- The extension mounts a Shadow DOM right rail and reserves width from the Mattermost page.
- REST requests reuse the active browser session.
- Optional WebSocket mode uses a PAT configured in Options.
- Rendering is guarded by:
  - configured Mattermost origin
  - allowed route kinds
  - optional team slug restriction
  - health-check API success

## Setup

```powershell
npm install
npm run build
```

Load `dist/` as an unpacked extension in Chrome.

On first install, Chrome opens the Options page. When you first open a channel in Mattermost, Deck starts with mentions and that channel in a single row. Existing layouts stay unchanged on upgrade.

The setup order is:

1. Open `Connection`
2. Save `Mattermost Server URL`
3. Optionally set `Team Slug`, PAT, polling, and appearance settings
4. Use `Profiles` only after the server connection is working

Saving the server URL requests Chrome permission for that Mattermost origin. The extension injects only into configured Mattermost servers.
Remote servers must use HTTPS; HTTP remains available only for localhost and loopback development. Mattermost Site URLs that include a subpath are supported.

## Compatibility

- Google Chrome version 120 or later
- The full Docker-backed E2E suite runs on Mattermost 9.5.4
- Every pull request and release also gates core route, team-switch, thread-layout, and responsive behavior on Mattermost 9.5.11, 10.11.22, and 11.8.2
- The Deck 1.6.0 targeted UI matrix includes Mattermost 9.11.18, 10.12.4, 11.11.5, and 12.1.1 for post displays, banner dismissal, and manual reconnect. This matrix describes the checks, not a current release result.

Other Mattermost patch releases and Chromium-based browsers are not part of the release-gated support matrix. Validate the extension in a staging environment before deploying it to a business-critical Mattermost instance.

## Options Overview

### Connection

- Mattermost Server URL
- Optional Team Slug restriction
- Allowed route kinds
- Health-check API path

### Profiles

- Optional per-origin setting sets
- Create, rename, duplicate, switch, and delete profiles
- Intended for multiple workflows on the same Mattermost server, such as Ops and Support

### Realtime

- Personal Access Token for WebSocket updates
- Session-only or persistent PAT storage
- Polling interval when realtime is disabled

### Appearance

- In **Settings → Appearance**, names, clock format, and time zone each follow Mattermost by default. You can set each separately in Deck. An administrator-enforced name format still takes precedence. If Mattermost has no clock or time-zone setting, Deck uses 24-hour time and the browser’s time zone, respectively.
- Deck theme: follow Mattermost by default, keep a fixed Light or Dark theme, match the system, or choose a preset. Includes Mattermost’s Denim, Sapphire, Quartz, Indigo and Onyx, plus Deck adaptations inspired by Dracula, One Dark Pro, Catppuccin Mocha and GitHub Light. The setting does not change Mattermost itself. Palette references: [Mattermost](https://docs.mattermost.com/end-user-guide/preferences/manage-your-display-options), [Dracula](https://draculatheme.com/), [One Dark Pro](https://github.com/Binaryify/OneDark-Pro), [Catppuccin](https://catppuccin.com/palette/), and [GitHub Light](https://github.com/primer/github-vscode-theme).
- Language: by default, follow the browser UI language, with English as the fallback. The **Language** shortcut stays available in English even after switching to another language.
- Font scale
- Preferred rail width
- Preferred column width
- Post display and post order: Standard uses cards, Compact uses dense `time author: content` rows, and Mattermost-style uses a conversation layout with newest posts at the bottom. Standard and Compact share a separate order setting. New installs start in Mattermost-style. Upgrades keep the existing display. If you use Standard or Compact and upgrade from below 1.5.0 to 1.5.0 or later, the update bar lets you try Mattermost style and undo it.
- Image previews
- Pane identity color accents

### Behavior

- Post click action: ask in Deck, open the original in Mattermost immediately, or take no action. Replies open via their permalink so that posts inside threads can be found.
- Open the reaction summary on a post to see who reacted. Select an existing emoji and its count inside the details to add or remove only your own reaction; opening the details does not change anything.
- Post highlights: independently show or hide mentions of you and broadcast mentions (`@all`, `@here`, `@channel`). Both are on by default and can be used alongside your additional keywords. This changes the appearance, not notifications.
- High Z-index mode
- Scrolling on new posts: keep the reading position (default) or always go to the latest. Both options load new posts automatically in mentions, watched channels, and DMs.

### Performance

- Trace capture toggle for detailed troubleshooting
- API endpoint summary with request count, latency, and error rate
- Recent trace log table with full request URL, status, duration, and queue wait
- JSONL export for offline analysis
- Diagnostics keeps a shortened recent sync log for day-to-day use; the detailed request table remains in Performance
- Trace details are stored in extension-owned IndexedDB, up to 10,000 entries / 10 MiB and 24 hours (16 KiB per entry). Minute aggregates are retained for seven days (up to 10,080 buckets); deduplication receipts are capped at 50,000 and expire after 24 hours. Entries may record the source origin and browser-local tab ID.
- Retention policy:
  - turning trace capture off or clearing traces removes details, minute aggregates, and deduplication receipts
  - expired data is pruned on the next trace storage operation and may remain while the extension is inactive

## Security Notes

- PAT storage defaults to `chrome.storage.session`
- Persistent PAT storage is opt-in
- Persistent PAT values are encrypted client-side before storage
- A PAT stays with its saved server URL, including its port and base path. When switching to a new server, enter that server's PAT if you want realtime updates.
- Health-check paths are restricted to relative `/api/v4/...` paths under the configured Mattermost Site URL
- REST requests are serialized in-tab and heavier fan-out paths are batched to avoid burst refresh behavior when many panes update together
- After an empty state has been shown once, background refresh keeps that empty state visible instead of flashing a loading spinner

## Development

```powershell
npm run build
npm run test
```

Useful additional commands:

```powershell
npm run check
npm run check:release
npm run check:site
npm run test:e2e
npm run test:soak
npm run mm95:start
node scripts/mm95-start.mjs --version 11.8.2
npm run mm95:stop
npm run open:mattermost
npm run capture:readme
```

`mm95:start` starts Mattermost 9.5.4 by default; use the versioned command above to exercise another supported major version. `test:e2e` and screenshot capture require a reachable Mattermost test environment.
`test:soak` runs the isolated 20-minute, fixed-seed layout memory soak. It creates and later deletes 384 Mattermost test posts, keeps a large search result set loaded while cycling native right-pane surfaces and viewport widths, applies tens of thousands of allocation-bounded RHS mutations, and writes bounded heap, DOM, listener, User Timing, and layout-measurement trends under `test-results/`. Set `MM_DECK_SOAK_MINUTES` (10–120) or `MM_DECK_SOAK_SEED` before running to override the duration or seed. Use `test:soak:auto-adjust-off` to isolate automatic layout observation or `test:soak:control` to run the same Mattermost workload without the extension.
`open:mattermost` closes its browser when the launcher exits and limits unattended sessions to eight hours by default. Set `MM95_BROWSER_MAX_LIFETIME_MINUTES` to another non-negative minute value, or `0` to disable the lifetime limit.

## Release

Push a tag in `v` format, such as `v1.6.0`, to trigger GitHub Actions. The release job rejects tags that do not match the versions recorded in the package, manifest, in-app source, website, and changelog.

- Runs type checks, unit tests, the full Mattermost 9.5.4 Playwright suite, and the release compatibility matrix for 9.5.11, 10.11.22, and 11.8.2
- Builds the Chrome Web Store archive with `STORE_BUILD=true`, extracts that exact archive, and smoke-tests its ungranted first-run state and safe handling when Chrome cannot approve the native permission prompt
- Packages `dist/` as `mattermost-deck-<tag>.zip`
- Creates a SHA-256 checksum and uploads both the zip and checksum to the GitHub Release

For a local release build on PowerShell:

```powershell
npm ci
npm run check
npm test
npm run build
npm run mm95:start
try { npm run test:e2e } finally { npm run mm95:stop }
$env:STORE_BUILD = "true"
$env:EXT_VERSION = "v1.6.0"
npm run build
npm run check:store
Compress-Archive -Path dist\* -DestinationPath mattermost-deck-v1.6.0.zip -Force
$releaseHash = (Get-FileHash mattermost-deck-v1.6.0.zip -Algorithm SHA256).Hash.ToLowerInvariant()
"$releaseHash  mattermost-deck-v1.6.0.zip" | Set-Content mattermost-deck-v1.6.0.zip.sha256 -Encoding ascii
```

The archive must contain `manifest.json` at its root. Store builds intentionally omit the localhost-only static content script; local development builds retain it for E2E testing.

Before uploading to Chrome Web Store, load the extracted release archive as an unpacked extension in Chrome, save the test Mattermost URL, approve Chrome's native host-permission prompt, and confirm that Deck appears only on that configured origin. The headless release smoke test verifies the exact archive's initially ungranted state and safe denial path without falsely pre-granting permission. Approval of Chrome's native prompt and the resulting Deck injection remain a required visible manual release check; the normal development E2E suite separately covers permitted injection behavior.

Use [Chrome Web Store submission copy](./docs/chrome-web-store-submission.md) when maintaining the listing, privacy declarations, and permission justifications.

## License

MIT. See [LICENSE](./LICENSE).

## Contributing Translations

UI locale files live in `src/ui/locales/`. Extension package locale files live in `src/_locales/`.

To add a new UI language:

1. Copy `src/ui/locales/en.json` to a new file such as `ko.json` and translate it. Plural keys must carry exactly the CLDR categories the language requires (`Intl.PluralRules(<code>).resolvedOptions().pluralCategories`), which is enforced by `src/ui/locales.test.ts`.
2. Add an entry to `SUPPORTED_LANGUAGES` in `src/ui/language.ts`. The Settings language picker and the store build locale gate are derived from it.
3. Register the resource in `src/ui/i18n.ts`
4. Add the `options.language<Code>` label to every locale file
5. Add the language to `src/popup/messages.ts` and `src/pwa-install/installGuide.ts`

To localize the extension package metadata, add a matching `src/_locales/<chromeLocale>/messages.json`. `appDescription` must stay within 132 characters, which the build enforces.

## Design Notes

- English design guide: [./docs/design-guidelines.md](./docs/design-guidelines.md)
- Japanese design guide: [./docs/design-guidelines.ja.md](./docs/design-guidelines.ja.md)
