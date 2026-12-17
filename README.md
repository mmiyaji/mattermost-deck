# Mattermost Deck

[日本語 README](./README.ja.md)

Mattermost Deck is a Chrome extension that keeps mentions, channels, DMs, and search results beside your current conversation in Mattermost Web. Follow updates without switching channels. Post and reply in Mattermost as usual.

[Install Mattermost Deck from the Chrome Web Store](https://chromewebstore.google.com/detail/mattermost-deck/imbnblgiedelpebcfkenbhomcibomdpi)

[Website](https://mattermost-deck.ruhenheim.org/?lang=en) · [Everyday use](#everyday-use) · [Arrange panes](#arrange-and-save-your-workspace) · [Development](#development)

## Setup

1. Add Mattermost Deck from the Chrome Web Store in Chrome 120 or later. The extension opens its settings on first install.
2. In **Connection → Server URL**, enter your Mattermost site URL, save it, and allow Chrome access to that server.
3. Sign in to Mattermost in the same browser and open a channel. On first use, **Mentions** and that channel appear side by side on the right. Upgrading the extension preserves your existing layout.

For `https://chat.example.com/team/channels/town-square`, enter `https://chat.example.com`. If your site lives under a path such as `/mattermost`, include that path. Only localhost and loopback development servers can use HTTP.

Periodic updates use your signed-in session and do not require a personal access token (PAT). Limiting Deck to one team and enabling realtime updates are optional. Once connected, you can create [profiles](#profiles) if you need separate settings.

## Features

Each list on the right is a **pane**. Select a pane title to change its settings.

| Task | Start here |
| --- | --- |
| Follow several channels | **Add → Merged watch** combines up to five channels you’ve joined in the same team. |
| Keep mentions for follow-up | Switch a Mentions pane to [review mode](#mention-review). Reading a post in Mattermost does not clear it. Confirm it in Deck when you’re done. |
| Catch up on a conversation | Use **⋯ → View surrounding posts** for channel context or **Open thread** for the parent and its replies. |
| Return to a familiar layout | Choose **Views → Save current set** and give it a name. Select that name to restore the layout. |

## Screenshots

These examples show a development build of Deck 1.6.1 on Mattermost 12.1.1 with sample conversations.

![Light theme with several panes beside Mattermost](./docs/assets/shots/overview-light-en.png)

<details>
<summary>Dark theme and two-row layout</summary>

![Posts in the dark theme](./docs/assets/shots/overview-dark-en.png)

Keep one pane full height on the left while the others use two rows on the right.

![Full-height pane beside two rows](./docs/assets/shots/two-rows-light-en.png)

</details>

## Everyday use

### Catch up on new posts

- Mentions, watched channels, and DMs load new posts automatically. By default, reading older posts keeps your position; select the floating count when you want to jump to the latest.
- Open **Views** for panes with new posts and jump to the latest post in the selected pane. The New divider shows where the additions start. Other panes and Mattermost read state stay unchanged. Turn the badge, pane list, and divider off under **Settings → Behavior → Show Deck new posts**. In a narrow header, the list is under **More actions**.

### Read several channels in one pane

Choose **Add → Merged watch**. In the pane title settings, choose one team and one to five channels you have joined. The pane shows recent posts, each labelled with its channel. It shows up to 20 posts per channel and 80 in total, rather than the full history. Overlapping watch panes share updates for the same channel, and the pane stops scheduling its own refresh while hidden.

Select a channel in the Merged Watch header to filter the display, or choose **All** to clear it. In narrow panes, or with five channels, use the header dropdown. This works with the magnifier's search within the loaded posts. Switching chips makes no server request and does not change the saved layout. To change what the pane watches, open its settings from the pane title. To combine channels without dragging, add a Merged Watch and select the channels there.

### Keep a search open or filter what’s loaded

- Search panes accept author, channel, and date filters. Use a post's **⋯** menu to copy its link.
- Use the magnifier to filter posts already loaded in one pane by text or author. The match count updates as you type, after IME composition finishes. Press Esc to close. Each filter stays in memory and makes no server requests.

### Read the context or open a thread

- **View surrounding posts**: Open the post's **⋯** menu to see up to two earlier and two later top-level posts in its channel. For a reply, the window uses that reply's timestamp. **Back to previous view** restores your feed and reading position.
- **Open thread** shows the parent and replies in the same pane. Hover or focus the post actions, or use **⋯** in Compact mode or on touchscreens. You can load more replies in long threads. **Back to posts** restores your filters and reading position.
- Edited posts are marked **Edited** next to their timestamp. Channel and team joins and leaves appear as individual **System** notices, without the person's author avatar.

### Read posts and keep favorites

- Expand long posts with **Read more**. In Mattermost-style, hover over a consecutive post or focus an action to see its time in the avatar column. Posts can display bold, italics, inline code, fenced code blocks, lists, and named HTTP(S) links. Cards can expand long lists and fenced code blocks; Compact keeps a short inline preview.
- Select a reaction summary to see who reacted, including custom Mattermost emoji. You can add your own reaction to an existing emoji or remove it in the details. Reaction display is optional in Appearance.
- The **Saved** pane lists your private bookmarks from Mattermost. In v1.6.0, save or unsave posts in Mattermost itself. In v1.6.1 and later you can also use the **⋯** menu in Deck.
- Select the star to add or remove a post from **Favorites**. Deck keeps up to 100 favorites per server and account in this browser, separate from Mattermost saved posts and channel pins. The open pane shows cached posts first and refreshes every five minutes. You can pause or refresh manually. Cached post content expires seven days after its last check. Expiry doesn't remove the star.
- Select the channel pane title for the team name, member roster, channel information, pinned posts, and a shortcut to Mattermost. You can open a member’s DM from the roster. Same-name channels in different teams show their team below the title. Pinned posts open in the pane; **Back to channel** restores your reading position.

### Pause new-post notices or check the connection

- In a Mentions, Channel Watch, or DM pane, open its settings and choose **Pause new-post notices** for 15, 30, or 60 minutes. Only that pane's Deck notices pause. Posts still update, and read state and Mattermost notifications stay unchanged. You can resume early; reloading the tab also ends the pause.
- If posts aren't updating, choose **Add → Diagnostics**. Check the time of the last successful post update and any recent issues. If only realtime is reconnecting, Diagnostics shows whether scheduled updates continue. Use the same **Reconnect** action as the header when needed. Sync logs and performance details are available on demand.
- The Deck header shows when updates are interrupted. Loaded posts stay visible, and **Reconnect** retries without reloading the page. If only the live connection is interrupted, periodic refresh continues.

## Arrange and save your workspace

- Select a pane title to open its settings. Settings start closed on first launch and when restoring a saved view. Adding a channel, DM, or search pane without a target opens that pane’s settings automatically.
- Use the expand button to temporarily fill Deck with one pane. Press it again or press Esc to restore the layout and scroll position.
- To remove a pane, choose **Remove from Deck** at the bottom of its settings and confirm. This does not delete Mattermost posts.
- Rename a pane from its settings, by right-clicking its title, or with F2. Save an empty title to restore the original. Aliases are kept in saved sets and layout exports. The title shows a small pause icon when periodic refresh is off.

Drag the title or empty space in a pane header to preview the drop, or press Esc to cancel. For compatible channels in the same team, drop on the header to combine them, on the posts to swap positions, or between panes to insert the pane. An already-included channel cannot be added again; the posts area still swaps. Merged Watch settings can move a channel to its own pane without stopping its watch. To move several panes, choose **Views → Reorder panes**. Drag or use the arrow keys. **Done** saves the layout; **Cancel** or Esc discards the changes.

Open **Views** to switch between **Single row** and **Stacked rows**. The first stacked layout uses two rows; use **Add a row below** to expand to four. In the header **Add** menu, choose **Add pane to the right** or **Add a row below**, then choose the pane type. The pane-area shortcuts also let you add panes or rows directly.

| Views action | What it does |
| --- | --- |
| **Pane width: Auto-fit / Manual** | Auto-fit shares a row’s available width among the unlocked panes. Drag a pane’s right edge to fix its width. Manual restores the previous manual widths. |
| **Equalize pane widths** (Manual) | Fits panes to the available width of each row once, without moving them. |
| **Restore default pane widths** (Manual) | Clears individual widths and uses the preferred pane width in Settings → Appearance. |
| **Balance panes across rows** | Redistributes panes across rows while keeping their order. |
| **Equalize row heights** | Clears custom heights and restores equal automatic heights. |

Select **Views → Save current set** and give the set a name to keep the current panes, their order, sizes, and width mode. Select the saved name to restore the arrangement. Hover over the save button or focus it with the keyboard to read its ⓘ help. The trash icon asks for confirmation and removes only the saved set, not the panes currently on screen. Use layout export and import for a separate JSON copy.

- Each row scrolls horizontally on its own. Drag the divider to adjust the split in two rows. With three or four rows, drag a row’s bottom edge to adjust only that row. Double-click a height handle or press Home to reset; up/down keys adjust the height. Saved sets and layout exports retain the heights.
- Drag a pane’s right edge or use the arrow keys on its handle to adjust the width (200–800 px). Double-click or press Home to return to Auto-fit or to the default manual width. Switching from Manual to Auto-fit clears all locks. Saved sets and layout exports retain the widths, locks, and arrangement.
- In **Settings → Appearance → Layout and spacing**, set **Pane spacing** to **2–15 px** (default **6 px**). This sets the gaps between panes and all four outer margins. **Show resize guides** displays widths and identifies fixed and automatic panes only while dragging.
- When a thread or search opens in Mattermost, Deck narrows to preserve the conversation width. If less than 280 px remains, it folds into a 52 px bar. Close the thread or search to restore the previous width and reading position. Manual resizing leaves at least 320 px for Mattermost; automatic sizing reserves 720 px.

## What's new in v1.6.3 (release candidate)

- Drag a same-team channel pane onto another pane’s header to combine channels, or onto its posts to swap the panes. Use Undo after a merge, or separate channels from the Merged Watch settings. After selecting Done in move mode, Undo layout changes reverses that whole move session.
- Channel panes keep the channel name visible. Open the title menu for team and participant information. Merged Watch keeps its active channel filter in the header.
- Drop guides distinguish channels already included in a watch from channels that can be added. Search and expand controls stay aligned across pane types.

The published Chrome Web Store version is v1.6.2.

## Changes introduced in v1.6.1

These instructions describe v1.6.1 and later. The earlier v1.6.0 GitHub ZIP does not include these changes.

### Adjust the reading view

Choose **More (☰) → Open settings** in the Deck header to go straight to **Appearance**.

- **Save and undo:** Appearance changes save automatically. Drag a slider to preview a value and release to apply it. Choose **Undo** to reverse the last change or **Reset to default** beside a setting to restore just that value.
- **Connection changes stay separate:** Editing Appearance does not save a pending server URL or token. For connection changes, use **Save** or **Discard changes** at the bottom left of Settings.
- **Long posts:** Under **Post display → Lines before collapsing**, choose **3–20 lines** (default **6**) for Mattermost-style and Cards. Slide all the way right for **Don’t collapse**. Compact instead fits each preview to the pane width, up to three lines.

### Panes and layout

- Click anywhere on the collapsed Deck bar to reopen it. The Deck icon identifies the bar.
- In a stacked Auto-fit layout, choose a row from **Add** in the header. Hover over a row button or focus it to see the destination outlined. Deck briefly highlights the new pane.
- In a stacked layout, the far-left pane can span all rows. Scroll horizontally along the bottom of Deck if space is tight. Drop a regular pane onto the tall pane to swap them. In reorder mode, press Enter or Space on the grip or click empty space outside the panes to confirm.
- In Auto-fit, drag a divider to fix the width of the pane on its left. The remaining unlocked panes share the space. Double-click the divider to release the fixed width.
- Merged Watch follows incoming posts at the latest position. When you scroll back to read, it shows a new-post notice without moving your place.

### Replies and post actions

- Replies have a marker on the left and an arrow near the timestamp. If the parent is loaded, its excerpt appears beside the arrow. Select either to open the thread in Deck. With **Choose action**, select the reply to choose between Deck and Mattermost.
- With your pointer over an open thread, pinned-post list, or surrounding-post view, the mouse Back button returns within that pane. Outside the view it remains the browser Back button. From a thread or surrounding-post view, use the arrow in the header to jump to that exact post in Mattermost without closing the Deck view.
- In the **⋯** menu on a post or reply, select **Save in Mattermost** or **Remove from Saved**. Deck sends the change to your configured Mattermost server. Your private **Saved** list changes, not your local ★ favorites or channel pins.
- To copy a complete fenced code block, select the copy icon at the top right of that block after expanding the post if needed. In Compact mode, open **View surrounding posts** to see the complete code. If clipboard access is blocked, Deck shows selectable code instead.
- Deck shows Mattermost’s **Important** and **Urgent** labels beside the timestamp in all post styles when the server provides them. Standard posts have no badge.
- Deck renders Markdown headings, quotes, strikethrough, read-only task lists, and tables. Expand the post to read a table; wide tables scroll within the table rather than the pane. In Compact mode, use **View surrounding posts** for the expanded layout.
- Fenced code blocks use the declared language when supported and can recognize common unlabelled snippets. Uncertain, unsupported, and large blocks remain plain text. The copy icon preserves indentation and blank lines.

### Attachment previews

Select an image or PDF to preview it. Switch between Deck and the full tab; Deck remembers your choice for both formats. Use the mouse wheel to zoom and drag to pan. Select the download icon to save the file instead.

Use `+` / `-` to zoom, `0` to fit, the arrow keys to pan, and `Esc` to close. In a PDF, use `Page Up` / `Page Down` to navigate and `Home` / `End` for the first or last page.

Opening a PDF preview fetches the original file from your configured Mattermost server. Chrome’s `offscreen` permission lets the bundled PDF.js renderer draw pages on your device without an external conversion service. The preview limit is 12 MiB per PDF. If a file is larger or password-protected, or a preview looks incomplete, open the original or download it.

## Mention Review

Like Mentions, review includes custom mention keys, group mentions, DMs, and group messages.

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

### Pane types in layout files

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

## Compatibility

- Google Chrome version 120 or later
- Tested Mattermost versions: 9.5.11, 10.11.22, 11.8.2, and 12.1.1

- Japanese, English, German, Chinese (Simplified), French, Russian, Ukrainian, Spanish, and Korean UI
- Localized extension package name and description for Chrome
- Direct links from Settings to the official website, privacy policy, terms, support, and Chrome Web Store listing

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

- Preview changes to the theme, font size, pane spacing, and post display as you adjust them.

- In **Settings → Appearance**, names, clock format, and time zone each follow Mattermost by default. You can set each separately in Deck. An administrator-enforced name format still takes precedence. If Mattermost has no clock or time-zone setting, Deck uses 24-hour time and the browser’s time zone, respectively.
- Deck theme: follow Mattermost by default, keep a fixed Light or Dark theme, match the system, or choose a preset. Includes Mattermost’s Denim, Sapphire, Quartz, Indigo and Onyx, plus Deck adaptations inspired by Dracula, One Dark Pro, Catppuccin Mocha and GitHub Light. The setting does not change Mattermost itself. Palette references: [Mattermost](https://docs.mattermost.com/end-user-guide/preferences/manage-your-display-options), [Dracula](https://draculatheme.com/), [One Dark Pro](https://github.com/Binaryify/OneDark-Pro), [Catppuccin](https://catppuccin.com/palette/), and [GitHub Light](https://github.com/primer/github-vscode-theme).
- Language: by default, follow the browser UI language, with English as the fallback. The **Language** shortcut stays available in English even after switching to another language.
- Font scale
- Preferred rail width
- Preferred column width
- Choose **Mattermost-style** (default for new installs, newest at the bottom), **Cards**, or **Compact**. Cards and Compact share a post order. Switching to Mattermost-style keeps your choice for the other two displays.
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

Skip this step if you installed from the Chrome Web Store. To test the source, run the following commands, then enable Developer mode in Chrome’s extensions page and load `dist/` as an unpacked extension.

```powershell
npm install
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

## Release

Push a tag in `v` format, such as `v1.6.1`, to trigger GitHub Actions. The release job rejects tags that do not match the versions recorded in the package, manifest, in-app source, website, and changelog.

- Runs type checks, unit tests, the default Playwright suite on Mattermost 9.5.4, and selected compatibility tests on 9.5.11, 10.11.22, 11.8.2, and 12.1.1. Tests that require separate fixtures, such as the real-server Saved round trip, can skip without them.
- Builds the Chrome Web Store archive with `STORE_BUILD=true`, extracts that exact archive, and smoke-tests its ungranted first-run state and safe handling when Chrome cannot approve the native permission prompt
- Packages `dist/` as `mattermost-deck-<tag>.zip`
- Creates a SHA-256 checksum and uploads both the zip and checksum to the GitHub Release

For a local release build on PowerShell:

```powershell
npm ci
npm run check:release -- v1.6.3
npm run check:site
npm run test:site-navigation
npm run check
npm test
npm run build
npm run mm95:start
try { npm run test:e2e } finally { npm run mm95:stop }
$env:STORE_BUILD = "true"
$env:EXT_VERSION = "v1.6.3"
npm run build
npm run check:store
Compress-Archive -Path dist\* -DestinationPath mattermost-deck-v1.6.3.zip -Force
$releaseHash = (Get-FileHash mattermost-deck-v1.6.3.zip -Algorithm SHA256).Hash.ToLowerInvariant()
"$releaseHash  mattermost-deck-v1.6.3.zip" | Set-Content mattermost-deck-v1.6.3.zip.sha256 -Encoding ascii
```

The archive must contain `manifest.json` at its root. Store builds intentionally omit the localhost-only static content script; local development builds retain it for E2E testing.

The headless smoke test checks that the extracted ZIP starts without a site grant and handles denial safely. Before submitting to the Chrome Web Store, load that same extracted ZIP as an unpacked extension in Chrome and check the approved path separately:

1. Save a test Mattermost URL, approve Chrome's host permission prompt, and confirm that Deck appears only on the configured origin.
2. In a test account, save a post or reply from Deck and remove it again. Check both changes in Mattermost and confirm that the Deck star and channel pins did not change.
3. Preview a text PDF and a scanned PDF from the test server. Compare page content, not just the page count, against the originals. Check zoom and download. Repeat on the minimum supported Chrome version.
4. Match the Store permission explanations to the packaged manifest, including `offscreen` for PDF previews and `alarms` for cache and PWA cleanup.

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
