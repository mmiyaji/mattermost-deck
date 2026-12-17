# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this version adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.6.3] - 2026-12-18

### Added

- Drag a same-team channel pane onto another pane’s header to combine channels, or onto its posts to swap the panes. Use Undo after a merge, or separate channels from the Merged Watch settings.

### Changed

- Channel panes keep the channel name visible. Open the title menu for team and participant information. Merged Watch keeps its active channel filter in the header.

### Fixed

- Drop guides distinguish channels already included in a watch from channels that can be added. Search and expand controls stay aligned across pane types.
- Keep rearrangement drafts available for retry if saving fails, and avoid overwriting a newer saved layout when applying a merge, split, or pane swap.

## [1.6.2] - 2026-12-15

### Added

- Offer a reversible Auto-fit pane-width preview after updating when the current layout has multiple manually sized panes. Keep the result explicitly or return to the original widths without saving the preview.
- Set author avatar size or visibility independently for Mattermost-style, Cards, and Compact.

### Changed

- Keep the reopen chevron at the top of the collapsed Deck bar and make pane search and expand controls use consistent spacing.
- Use inline Compact post rendering in the Appearance preview, show the saved folding preference without applying it to Compact, and place smaller system notice icons beside their labels.
- Use the Mattermost theme’s subdued link color for other users’ mentions without changing direct mention highlights.

### Fixed

- Bound the temporary raster memory used for scanned PDF previews.
- Keep post metadata stationary when floating actions appear, and prevent it from widening narrow pane timelines.
- Release in-memory mention Review data when no pane needs it, while keeping persisted review records.

## [1.6.1] - 2026-12-14

### Added

- Save or unsave a post or reply in Mattermost from the Deck post menu. The Saved pane reflects those private bookmarks; Deck favorites and channel pins stay separate.
- Preview PDF attachments up to 12 MiB. Deck fetches the original from the configured Mattermost server and renders it on the device using the new `offscreen` permission. Image and PDF previews share zoom, pan, download, and a remembered choice of Deck or full-tab view.
- Read Markdown headings, quotes, strikethrough, task lists and tables. Wide tables scroll within the post. Copy code with indentation and blank lines intact, with local syntax highlighting for supported snippets.
- Show Important and Urgent labels when supplied by Mattermost. Open the original post from a thread or surrounding-post view, or use the mouse Back button over the view to return within Deck.
- Keep a pane full height on the left across all rows. Drop another pane onto it to swap places. If the workspace narrows, the tall pane stays in the layout.
- In Auto-fit, drag the edge of one pane to fix its width while the rest share the space. Double-click to release it. Optional guides show widths and fixed panes during the drag.
- Set one spacing value for both pane gaps and all four outer margins (2–15 px, default 6 px). Choose how much of a post to show before collapsing it in Mattermost-style and Cards (3–20 lines, default 6), or turn folding off.

### Changed

- Open Settings from Deck to go straight to Appearance. Preview changes, undo the last automatic save, or reset individual settings. Pending connection edits stay separate. Save and Discard changes are now at the bottom left.
- Compact previews use the actual pane width and show up to three lines, independent of the folding setting.
- Open threads from the reply arrow or parent excerpt. Merged Watch follows new posts at the latest position and shows a notice instead of pulling you away from older posts.
- Give titles more room in narrow panes by moving secondary actions into settings. Auto-fit lets you choose a destination row from Add without reserving a button column.
- Drag from the pane header or use Reorder panes for the same drop preview. The collapsed Deck bar now reopens anywhere along its length.

### Fixed

- Keep the intended row and keyboard focus when moving panes into empty rows. Close newly vacated gaps without renumbering the full-height pane’s return row.
- Resize a full-height pane from its visible edge, preserving the preferred width when a drag or key press cannot enlarge it.
- Keep post menus visible outside narrow panes and avoid moving pane settings when a channel selector opens.

## [1.6.0] - 2026-12-10

### Added

- Watch up to five joined channels from one team in a Merged watch pane. Filter loaded posts with channel chips without changing the monitored channels or making another request.
- Use **View surrounding posts** for a bounded view of nearby channel posts, and **Open thread** to read the parent and its replies inside the current Deck pane. Back restores your previous list and reading position. Neither action adds a permanent reply count to the feed.
- Filter Search panes by author, channel, and date, and copy the exact post or reply link from its action menu.
- Pause new-post notices for 15, 30, or 60 minutes in a single Mentions, Channel Watch, or DM pane without stopping updates or changing Mattermost notifications.
- Show a Deck header banner when the browser goes offline, Mattermost cannot be reached, or an established live connection is retrying. Loaded posts stay visible. Use **Reconnect** to retry without reloading the page.
- Open settings from any pane title, while title dragging still reorders panes. Channel panes also show the member count and have channel info, pinned posts in the pane body, and a shortcut to the original Mattermost channel.
- See when a pane’s periodic refresh is paused, and open a member’s direct message in Mattermost from the channel roster.
- Show the signed-in user and Mattermost profile images in the channel roster. The header uses a single-person member icon.
- Render bold, italic, inline code, fenced code, bulleted and numbered lists, and named HTTP(S) links in posts.
- Show pinned messages as regular posts in the pane, including author, time, and attachments.
- Find the optional Chrome Web Store review link in settings.
- Find panes with new posts in Views and jump to the latest post in the selected pane. The notice and divider can be turned off in Behavior.
- See emoji reactions and their counts on posts in Deck, including custom Mattermost emoji. Open the reaction summary to see who reacted without leaving the pane. Add or remove your own reaction to an existing emoji directly from the details, without opening an emoji picker. The display is on by default and can be turned off in Appearance.
- Expand long posts in place with Read more in Mattermost-style panes. The preview uses three lines at most and expanding restores the author's line breaks.

### Changed

- Mark edited posts by the timestamp and show channel and team joins and leaves as separate System notices.
- Simplify Diagnostics: show the last successful post update, recent issues, whether scheduled refresh is still running, and the header's Reconnect action without opening the detailed logs.
- Auto-fit equal pane widths row by row, or switch back to Manual to restore previously set widths.
- Follow Mattermost’s name display, clock format, and time zone by default, with separate overrides in Appearance. Fall back to a 24-hour clock and the browser time zone when the corresponding Mattermost setting is missing. The time-zone picker shows searchable current UTC offsets.
- Show unsaved clock and time-zone changes in Appearance Preview, and match the Deck palette, including live Mattermost colors when a matching tab is available.
- Switch personal and broadcast mentions on or off without losing your own keyword highlights.
- In Mattermost-style posts, hover over a consecutive message to see its time in the avatar gutter. Keyboard focus also reveals it.
- Timeline panes stay quiet at the newest post. The jump-to-latest button and new-post count appear when needed.
- Open pane settings in a compact popover. Temporarily expand a pane without changing the saved layout, and open diagnostics details only when needed.
- Explain each Add pane choice with a tooltip. Highlight Watch current channel and Back to channel in the pinned view, and use matching filter fields in the pane selectors.
- Remove a pane from the bottom of its settings without affecting Mattermost posts. Deck centers its pane rename and removal, open-post, and saved-layout dialogs on the Deck area.
- Start pane reordering from a pane or the header's Views menu. Drag anywhere on a pane or use the arrow keys. Done or a click outside the panes saves the new layout; Cancel or Escape discards it.
- Show feature announcements to eligible users even when they skip a release. Show only the newest undismissed announcement at a time and remember dismissals across versions. Returning to the version first installed after a rollback does not replay its announcements.

### Fixed

- Remove the visible rail-edge and header rules in Mattermost and preset themes, and center the Deck resize grip on the boundary so it can be grabbed from either side.
- Give pane tools and favorite buttons a hover surface only on the control being pointed at or focused.
- Give posts and search results more usable width in both layouts with tighter timeline padding and a thinner, stable scrollbar gutter. Header controls stay in place.
- Keep the spacing around Reorder panes even between the dividers in pane settings.
- Keep the native Mattermost announcement's close button reachable when Deck is open or collapsed.
- Match complete mentions consistently in Markdown and plain-text posts without highlighting parts of usernames or addresses.
- Match Mattermost's username labels in post headers and direct-message panes, without adding an @ prefix to names.
- Keep scrolling back through long posts responsive without changing their previews.
- Keep the Deck resize handle usable while a pane’s settings are open.
- Reaction counts stay readable when the Mattermost sidebar and posts use different colors.
- Open saved replies in the right team and keep pane actions from sticking after search or image preview.
- Expanded long posts stay open when you scroll away and return in the same pane.
- When a server omits reaction details from its post list, Deck groups the missing reads instead of requesting each post separately.
- Deck recognizes the Mattermost catalog of standard reaction names, including facial expressions and skin tones. Flags use the host's images so they display correctly on Windows.
- The favorite star and mention actions no longer overlap in Mattermost-style posts.
- Favorite stars have a smaller, centered icon and consistent overlay placement in Mattermost-style posts.
- Mattermost-style panes stay at the bottom when an attachment appears after scrolling to the newest post.
- Removed blank scroll space below the latest post that could come from a hidden keyboard action.
- File attachments fit narrow panes without adding a horizontal scrollbar; long filenames are shortened visually.
- Scrolling team and channel lists no longer changes the selection. Pane settings close when keyboard focus leaves or the anchor scrolls out of view.

## [1.5.0] - 2026-12-07

### Added

- Stack up to four Deck rows. Choose right or below in the header Add menu, or use the pane shortcuts. In three or four rows, drag each row edge to set its height without resizing its neighbors.
- Group Standard, Compact, and Mattermost-style under one post display setting next to post order. New installs use Mattermost-style; existing profiles keep their appearance. An update bar lets users try Mattermost-style in place and undo it.
- Follow the browser UI language with an English fallback, and keep the language setting findable in English regardless of the selected language.
- Follow the active Mattermost theme by default or choose a fixed theme: Light, Dark, System, five Mattermost presets, and four community-inspired palettes.
- Start fresh installations with mentions and the open channel in one row, without setup or row-tip banners. Existing layouts stay unchanged.

### Changed

- Start watching the current channel from an empty pane without adding another pane. Manual team and channel selection remain available.
- Load new posts automatically in mentions, watched channels, and DMs. By default, keep the reading position and jump from a floating count; optionally always follow the latest.
- Give connection states a more compact indicator with accessible details, and distinguish the saved dropdown selection from keyboard focus.

### Fixed

- Allow manual Deck resizing past the old 1,400 px cap while protecting the Mattermost reading area.
- Use the full message width in Mattermost-style posts; the star overlays the post without changing its wrapping.
- Use one tooltip design for Deck controls, labels, and resize handles, with distinct wording for adding a pane to the right or a row below.
- Keep the Views menu focused on layout and saved sets. Equalize pane widths or row heights, restore default widths, or balance panes across rows without changing their order. Drag individual panes to reposition them.
- Save and restore named layouts with their pane order and sizes. The save action has inline help, and deleting a saved layout requires confirmation without closing its displayed panes.
- Show the optional post-opening confirmation inside Deck so it remains visible even when the browser dismisses a native prompt. Keep direct navigation and the disabled option.
- Keep pane icons centered at larger browser zoom levels and with translated labels. Keep keyboard focus inside pane titles so it doesn't cover team names.
- Avoid applying a stale or same-named channel after switching teams, and improve the readability of muted cards in light palettes.
- No additional extension permissions.

## [1.4.4] - 2026-11-23

### Fixed

- Synchronize mentions across multiple teams during the initial load.
- Prevent edited or deleted stale posts from reappearing in the normal mentions feed after polling reconciliation.


## [1.4.3] - 2026-11-15

### Changed

- Make connection status and header controls easier to distinguish across themes, including keyboard focus and different health states.
- Adjust header layout to use available width while accommodating larger text and translated labels.

### Fixed

- Align the mention count badge with the pane title.
- Prevent header controls from overlapping or disappearing at narrow widths and large text sizes.

## [1.4.2] - 2026-11-12

### Added

- Show Unicode emoji for standard `:shortcode:` names in post text. Unknown names and workspace custom emoji stay as text. Bundles `node-emoji` (MIT); no extension permissions were added.

### Changed

- Polish the settings and pane controls: shorter Server URL labels and hints, the team URL-name guidance moved into advanced help, a width-diagram summary, and a preview jump link in appearance settings (all nine UI languages).
- Refine settings shell, performance drill-down and pane control styling, and mention header controls.
- Show the mention count as a small, theme-aware badge next to the pane title, offer "Choose another channel" when a watched channel is no longer accessible, and prompt for an extension reload when a stale background worker rejects review-state messages.

### Fixed

- Keep mention header controls aligned and covered by a new E2E spec.

## [1.4.1] - 2026-11-05

### Added

- Add performance presets and retain detailed trace history in extension-owned IndexedDB, with up to 10,000 entries / 10 MiB for 24 hours, minute aggregates for seven days, and bounded deduplication receipts. Trace entries may record the source origin and tab ID; no extension permissions were added.

### Changed

- Persist minute-level API trends for seven days and cache mention labels while restoring channel read state during refresh.
- Include E2E specs in TypeScript checks.
- Run browser-backed IndexedDB storage tests in a separate sequential Vitest project with a 60-second hook timeout.

### Fixed

- Preserve mention header spacing while loading and discard thread read markers when CRT is disabled.

## [1.4.0] - 2026-11-03

### Added

- Redesigned settings with independent light, dark and system theme buttons, clearer required fields and on/off states, and cache controls grouped in one place.
- Interactive performance charts and request drill-down: select failed requests or a chart period, filter the request list, and inspect individual errors and queue timings.
- Clear display and favorite body caches without removing favorite registrations or review confirmation decisions. Clear affected account caches automatically on logout and authentication/access failures.

### Changed

- Make React Virtuoso the standard post-list renderer, removing the experimental switch and reducing mounted content while preserving reading position.
- Use priority queues for API scheduling instead of scanning the entire backlog; enforce queue deadlines independently of request completion and improve adaptive-concurrency sample handling.
- Keep advanced performance tuning collapsed by default and make trace recording status explicit.
- Include the licenses for the bundled chart libraries. No additional extension permissions are requested.

### Fixed

- Reflect mention edits and deletions during polling, including cached startup rows and reused team scans with unchanged unread counts. Update existing rows without waiting for new-post updates to be applied.
- Preserve confirmation decisions when a deleted post is removed, and prevent stale polling responses from undoing WebSocket edits/deletions or privacy-driven cache clearing.
- Reject late body-cache writes after deletion, clearing or access loss while retaining durable user choices.
- Stabilize mention-pane loading transitions and avoid unnecessary scroll corrections when row order has not changed.
- Keep settings text readable across themes, appearance previews within their viewport, and the save footer aligned after resizing and zooming.

## [1.3.3] - 2026-11-03

### Added

- Mention display caching enabled by default: show recent posts while refreshing after restart. Extension-owned IndexedDB keeps up to 100 posts per feed scope, bounded to 64 scopes, 16 MiB total and 24 hours. Existing explicit opt-outs are preserved; disabling persistent caching removes those snapshots.

### Changed

- Separate durable favorite membership from cached bodies in extension-owned IndexedDB, bounded to 16 MiB and 5,000 bodies globally with a seven-day lifetime. Expired bodies never remove favorite membership.
- Retry review storage after worker failures, migrate legacy records before cleanup, and preserve pending posts and confirmation decisions when cleaning confirmed history bodies.
- Stream mention results as teams finish, with adaptive API concurrency, fair request scheduling and per-profile advanced performance settings.
- Render the first visible post rows promptly and use placeholders for offscreen content to reduce initial rendering work.
- Document the review store, display caches and bounded diagnostic logs in the privacy policy and storage policy. Cached post bodies have no additional app-level encryption.
- Name every settings panel in its own navigation tooltip, so an icon-only sidebar on a narrow window is readable without a screen reader, and make those targets comfortable to tap.
- Align a checkbox with the first line of its description instead of centring it, so a long hint no longer pushes the control away from its label.
- Mark the update method that is actually saved, rather than always emphasising realtime updates.
- Show the appearance controls before the preview on a narrow window, and keep every panel heading on the same line so switching panels does not shift the page.
- Point from the security panel to the settings that decide what is written to this browser, and describe the appearance and behavior panels by what they now contain.
- Drop the save footer on panels that hold nothing to save, while keeping it whenever a draft is pending elsewhere.
- This release requests no additional extension permissions.

## [1.3.2] - 2026-10-30

### Fixed

- Keep the deck mounted while Mattermost resolves a permalink, so opening a reply from a mention no longer discards and refetches every pane. Initial injection still follows the configured route kinds.
- Keep the jump-to-latest control while a cached pane revalidates in the background, so a reader scrolled into older mentions no longer loses their way back to the newest one.

## [1.3.1] - 2026-10-28

### Fixed

- Preserve confirmation and deletion decisions when trimming mention history bodies, and retry quota failures without pruning pending posts. Keep newer cross-window decisions when an earlier save completes.
- Keep mentions visible if exclusion settings fail to load, while preventing edits until settings are available.
- Commit channel scan signatures only after the complete poll publishes its feed, so failed searches and cancelled polls rescan on retry.

### Changed

- Skip unchanged channel scans and batch thread participation lookups to reduce mention polling requests.

## [1.3.0] - 2026-10-27

### Added

- Mention review panes derived from an existing mentions pane: duplicate it or convert it in place, sharing the normal mention fetch. Explicit confirmation removes a post from pending review, with a five-second undo and restorable confirmation history.
- Durable pending posts and confirmation state stored in this browser per server/account, shared across review panes independently of normal mention cache limits. Opening or marking a post read never confirms it.
- Saved author and conversation exclusions shared by normal and review mentions per server/account. Conversation exclusions include future replies; hiding posts changes neither read nor confirmation state, and pending review data is retained.

### Changed

- Show post action menus on hover or keyboard focus as overlays without reserving an author-line gap, with readable contrast across themes and persistent access on touch devices.
- Keep mention feed ownership stable during pane reordering to avoid refetching posts.
- Keep the app version visible in the compact header.
- This release requests no additional extension permissions.

## [1.2.3] - 2026-10-19

### Changed

- Pause API health polling and route fallback timers while the page is hidden, and reconcile when it becomes visible.
- Ignore unrelated host DOM mutations when monitoring blocking dialogs.

### Fixed

- Keep a usable Mattermost center visible during manual Deck resizing, including when a thread is open or automatic adjustment is disabled; prevent native center width from exceeding the available resize budget.
- Track native thread resizing while it is in progress and preserve requested widths for later restoration.
- Allow compact Deck widths to shrink continuously and avoid repeated collapse/recovery near the width boundary.
- Keep compact header controls and their menus inside narrow Deck panels.
- Keep cached mention posts clickable and open saved posts with cross-team-safe Mattermost permalinks.

## [1.2.2] - 2026-10-13

### Fixed

- Preserved Mattermost deployment subpaths when navigating to posts and using profile actions.
- Coordinated encryption seed initialization across extension contexts.
- Preserved intentionally cleared settings and repaired fallback behavior for saved profiles.
- Added spacing below the two-row introduction banner.

## [1.2.1] - 2026-09-25

### Added

- Unsaved-change status, disabled Save when unchanged, and Discard changes.
- Save and switch, Discard and switch, and Cancel choices when switching profiles with unsaved edits.
- Sample post previews for font size, pane width, and colors.

### Changed

- Added a dedicated Settings button, explained Team Slug, and moved API paths into advanced settings.
- Displayed the server and profile in the settings header; grouped appearance controls and separated general settings from administration and diagnostics. Renamed Realtime to Update method.
- Replaced colored pane-top borders with colored pane type icons.
- Expanded individual pane widths to 200–800px. New font settings default to 95%; saved values are preserved.
- Stopped diagnostic sampling and favorites polling timers while hidden and isolated diagnostic rendering within its pane.

### Fixed

- Shortened post and search previews now preserve complete link destinations, including query strings and fragments.


## [1.2.0] - 2026-09-15

### Added

- Added a dismissible one-time Try two rows shortcut above the panes; trying or dismissing it keeps it hidden on later visits.

- Added per-pane custom titles, editable by double-click, right-click or F2, with persistence in layouts and saved sets and localized editing in all nine languages.

- Added persistent independent top/bottom pane placement, row-specific additions, empty-row drop targets, and an explicit Distribute evenly between rows action.

- Added pane reordering by dragging titles, including cross-row moves, dashed destination placeholders, cursor-following title previews, edge scrolling, and cancellation.

- Added independent horizontal scrolling for the upper and lower pane rows, while keeping the height divider stationary.

- Added a draggable boundary between rows, with persistent height ratios, keyboard adjustment, cancellation, and an equal-height reset.

- Added per-pane drag resizing with keyboard controls, reset to the default width, and persistence in layouts and saved views.
- Added single-row and two-row pane layouts in Views, with saved-view and layout import/export support.

### Fixed

- Hid pane header search and collapse tools while the title is focused or its editor is open, keeping the title outline clear and preserving keyboard access to the tools.

- Moved Views, layout controls and saved sets above pane additions in the compact hamburger menu.

- Kept popup menus above pane resize handles so row dividers cannot draw over menus or intercept their pointer input.

- Preserved pane components, search state and scroll positions when reordering across rows, and avoided post refreshes caused by transient drag visibility.

- Made Escape cancel pane dragging even when keyboard focus leaves the pane, without committing a later mouse release.

- Kept pane header controls stationary when expanding settings in short two-row panes by scrolling only the body below the header.

- Made drag destinations easier to distinguish with a stronger filled background and diagonal hatching in light and dark themes.

- Revealed pane header tools on hover or keyboard focus without reserving title width, while keeping search-active and touch controls available.

- Moved pane-add buttons into the scroll ends, reclaiming the permanently reserved right strip in two-row layouts.

- Kept narrow pane titles and header actions on one line, and compacted the expanded toolbar to a single row.

- Preserved draggable resize handles after switching back to a single row, and made upper/lower row spacing independent.
- Kept pane actions and team/channel selectors within the minimum pane width; made short two-row panes scrollable.


## [1.1.0] - 2026-09-14

### Added

- Added on-demand incremental search to post panes, with local message/author filtering, match counts, highlighted excerpts, IME support, and no additional search requests.

- Added a personal Favorites pane with star controls on Deck posts, independent of Mattermost saved posts and shared channel pins.
- Persisted up to 100 favorites per server/account with bounded post snapshots, cross-tab synchronization, cache-first rendering, batched five-minute refresh, and safe handling of expired, deleted, or inaccessible posts.

### Changed

- Kept favorite controls subtle on hover and keyboard focus, moved them to the post bottom corner, and made Favorites pane controls collapsible.

### Fixed

- Isolated pane-search keyboard events so Mattermost does not redirect typing to its post composer.

## [1.0.9] - 2026-09-11

### Changed

- Reduced unnecessary pane renders during diagnostic log updates and unchanged post refreshes.
- Shared visibility observers across post cards to reduce observer allocation during repeated pane mounting.

### Fixed

- Bounded WebSocket connection and authentication waits and cleaned up retired socket listeners to improve long-running reconnect stability.
- Kept optional diagnostic logging best-effort when browser storage writes fail.
- Displayed localized wait-and-retry guidance for client timeouts and HTTP 408/504 responses.

## [1.0.8] - 2026-09-06

### Fixed

- Preserved the mandatory existing-tab refresh across overlapping update and settings synchronization, so an ordinary storage event cannot cancel the new bundle injection after an extension update.
- Reconciled channel, search, and saved-post polling against every loaded page while preserving the pagination cursor, removing deleted or unflagged rows without requiring a reload.
- Discarded stale load-more responses after a channel, team, search query, or mention scope changes and based pagination limits on deduplicated results.
- Kept the network timeout active through JSON body consumption so a stalled response body cannot block the serialized API queue.
- Made session-only personal access tokens fail closed when Chrome session storage is unavailable instead of falling back to persistent page storage.
- Bound profile actions to the last saved server origin so an unapproved, unsaved Server URL cannot silently become a profile target.

## [1.0.7] - 2026-09-04

### Fixed

- Kept the persistent content-script registration intact across Chrome startup and repaired already-open Mattermost tabs when the Deck runtime was missing, without letting a slow loading tab delay later registration updates or Settings saves.
- Prevented realtime-only mention rows arriving during the initial scan from becoming the frozen display snapshot, so the complete result appears without reloading while verified cache and later-refresh stability are preserved.

## [1.0.6] - 2026-08-16

### Added

- Added Russian, Ukrainian, Spanish, and Korean UI translations across Deck, Settings, the popup, the PWA install guide, and the Chrome Web Store package metadata.

### Changed

- Derived the supported-language list, the Settings language picker, and the store build's `_locales` gate from a single `SUPPORTED_LANGUAGES` definition in `src/ui/language.ts`.
- Made the store release-candidate smoke test compare the permission-denial message against the locale the options page actually rendered, instead of assuming a Japanese host browser.
- Locale parity tests now compare plural keys by base key and require exactly the CLDR plural categories each language declares, so four-form languages such as Russian and Ukrainian can no longer fall back to English. French gained its missing `many` forms, and the unused `one` forms were dropped from Japanese and Simplified Chinese.
- Shortened the German and Russian header labels so the Deck top bar keeps its title, sign-in line, and actions on one row at narrow rail widths.

### Fixed

- Keep the Deck header's actions button inside the rail when long translated labels do not fit. The Views and Add labels now give up width first instead of pushing the actions button past the rail edge, which previously clipped it between the 620 px compact breakpoint and roughly 700 px.

## [1.0.5] - 2026-08-12

### Fixed

- Keep post cards clickable when text remains selected elsewhere in Mattermost, while continuing to suppress navigation for text selected inside the clicked card.

## [1.0.4] - 2026-07-30

### Added

- Added pull-request and release compatibility gates for Mattermost 9.5.11, 10.11.22, and 11.8.2, plus scheduled fixed-seed UI monkey and extension/control memory-soak workflows.
- Added an exact-archive Chrome Web Store smoke test covering the ungranted startup state and safe native-permission denial without persisting settings or injecting Deck; native prompt approval and resulting injection remain an explicit headed release check.
- Added SHA-256 checksums to release artifacts and structural accessibility E2E coverage for Settings controls, validation, performance tables, narrow layouts, and reduced motion.

### Changed

- Keep the current mention list stable while multi-team refreshes run, show progress in the fixed column header, and let users apply new, edited, or attachment-changing results from an update-count button while read and deleted rows still clear promptly.
- Scan channel mention history incrementally in 200-post pages until the read marker, channel-history end, cancellation, or 500 matched posts, without expanding complete reply threads, while retaining selected reply roots and update/edit markers inside the caller's result limit.
- Add 20-second network and 30-second queue-wait timeouts, abort requests when the configured server changes, and debounce realtime mention bursts into one bounded reconciliation.
- Cleanly dispose the previous content runtime, including its React root, subscriptions, observers, timers, route listeners, request, and history wrappers, before an updated bundle is injected; older builds fall back to a one-time tab reload.
- Honor each user's channel-wide mention notification preference in realtime matching, preserve direct and group messages, and reconcile edits and deletions without globally reloading Deck.
- Improve keyboard and screen-reader semantics for Deck menus, lightbox controls, retry states, Settings comboboxes, sortable tables, validation errors, charts, and narrow-layout legal/product links in every supported language.
- Document the optional bounded diagnostic trace contents, clearing behavior, and activity-based pruning of entries older than 24 hours in both public privacy-policy versions.

### Fixed

- Prevent partial mention results and post-shaped loading placeholders from shifting rows or looking like newly arrived posts.
- Restore the wider manual resize range so an explicit drag can expand Deck while keeping at least 320 px of Mattermost visible; automatic responsive sizing continues to reserve 720 px.
- Release a pending viewport-settle width as soon as a manual drag begins so Deck follows the pointer immediately after resizing the browser.
- Prevent duplicated content runtimes and retained event/observer chains after extension updates.
- Preserve the active team when Mattermost's two-segment Threads route is opened or restored directly.
- Show actionable localized errors and retry controls instead of leaving Deck or Settings in an indefinite loading or silent failure state.
- Correct the Purpose and Endpoint values in the performance table, eliminate nested form labels, and prevent required-field errors from flashing before stored Settings finish loading.

## [1.0.3] - 2026-07-29

### Added

- Added an opt-in, fixed-seed 20-minute memory soak that exercises 384 Mattermost posts, tens of thousands of bounded right-pane mutations, native surface and viewport transitions, and renderer heap/DOM/listener/User Timing trend reporting with extension-off controls.

### Changed

- Adjust Deck for any open Mattermost right pane, including threads, search results, and pinned posts, by subtracting the pane's full measured width from the normal responsive Deck width.
- Keep right-pane layout observation bounded to the Mattermost root and canonical right pane so loading posts or search results cannot grow the observer target set.
- Allow mouse and keyboard resizing while Deck is temporarily compacted for an open Mattermost right pane; the chosen width is saved while future right panes continue to auto-adjust.

### Fixed

- Build against the React production runtime and replace the full-subtree React Profiler with bounded in-app render timing so User Timing entries cannot accumulate during long sessions.
- Apply the Mattermost right-pane width and Deck offset in the same rendering frame so the main content keeps its pre-open width without staged resizing or temporary coverage.

## [1.0.2] - 2026-07-27

### Added

- Added an optional thread-aware layout that narrows or collapses Deck while Mattermost's thread pane is open, then restores the requested width and scroll position.
- Stream mention results into Deck as each channel and thread scan completes, with localized loading progress while the remaining teams are checked.
- Show the last verified mention result immediately from a bounded session cache while the live multi-team result is rebuilt in the background.

### Changed

- Kept Deck panes mounted during Mattermost channel and team navigation and limited route updates to the destination channel lookup.
- Made the Docker-backed Mattermost test runner version selectable while keeping 9.5.4 as the default, and verified E2E compatibility with Mattermost 9.5.11.
- Clarified that leaving Team Slug blank keeps Deck state available across all teams on the configured Mattermost server.
- Advanced the release version to 1.0.2 because 1.0.1 was used for a rollback distribution.
- Serialize mention refreshes, stop stale fan-out work between batches, keep the three mention pipelines within the same bounded team batch, and reuse shared channel metadata across each all-team refresh.
- Bound channel, thread, member, user, and metadata collection so large or long-lived multi-team sessions retain only the data needed by the 500-post mention feed.
- Suspend attachment preview data outside the visible area and performance sampling when no diagnostics pane is open.

### Fixed

- Applied WebSocket channel and thread read markers locally so navigation does not trigger a broad Deck refresh or delay read-state synchronization.
- Normalized Chrome host-permission patterns without explicit ports so loopback and other non-default-port Mattermost servers can be saved and activated correctly.
- Prevent superseded all-team mention scans and abandoned manual test-browser sessions from accumulating memory after team, profile, or test-session changes.
- Keep scanning past ordinary unread threads for later mention-bearing threads, and retain server-counted replies when a bounded thread window cannot disprove older participation.

## [1.0.0] - 2026-07-25

### Added

- Published the official Mattermost Deck website, privacy policy, and terms of use, and linked them from the extension Settings page and manifest.
- Added Docker-backed E2E coverage for multi-channel mentions, CRT and non-CRT replies, custom mention keys, direct messages, edited and deleted posts, realtime bursts, and responsive Settings layouts.
- Added release validation that keeps the package, manifest, in-app version, website, changelog, and Git tag aligned before an archive is published.

### Changed

- Aligned mention collection with Mattermost semantics across teams and joined channels, including custom mention keys, group and special mentions, CRT and non-CRT thread notification preferences, and DM/GM conversations.
- Serialized polling and bounded reconciliation caches to reduce overlapping API requests while retaining reliable realtime recovery.
- Narrowed channel and user metadata refreshes to the affected resources instead of broadly invalidating unrelated data.
- Refined responsive Deck and Settings layouts so Mattermost remains usable across wide and narrow browser windows.
- Declared Chrome 120 as the minimum browser version and removed the unnecessary `windows` named permission.
- Updated the Chrome Web Store copy, release guidance, compatibility notes, public legal URLs, and localized in-app release notes for the stable 1.0.0 release.

### Fixed

- Prevented mentions from being missed when multiple channels receive posts close together or WebSocket events arrive in rapid succession.
- Applied Mattermost read markers and thread notification preferences when deciding whether root posts and replies belong in the mention feed.
- Reconciled edited, deleted, inaccessible, and retention-deleted posts so stale or ghost entries do not remain in Deck.
- Prevented stale membership, channel, and user metadata from causing incorrect mention matches after server-side changes.

## [0.2.6] - 2026-07-23

### Changed

- Require HTTPS for remote Mattermost servers while retaining HTTP support for loopback development.
- Limit optional HTTP host access to loopback development addresses and validate localized store descriptions during builds.
- Render the bounded post buffer without fixed-height virtualization so variable-height posts remain reachable.
- Preserve the Mattermost work area while the browser is resized and restore the requested Deck width when space returns.
- Refresh the Chrome Web Store links, submission copy, security guidance, and release screenshots for v0.2.6.

### Fixed

- Replaced the timeout-only PWA fallback with install-state checks and current browser-specific manual instructions localized in all supported languages.
- Completed German, French, Japanese, and Simplified Chinese coverage for Deck, diagnostics, performance, popup, release-note, and actionable API error messages.
- Replaced hard-coded pane states and controls with actionable localized guidance and added visible errors when Mattermost or PWA installation cannot be opened.
- Synchronized active profile server URLs with the background worker and popup on fresh installs and upgrades.
- Preserved Mattermost Site URL subpaths across REST, WebSocket, health-check, avatar, and attachment requests.
- Prevented channel and post URLs from being mistaken for Mattermost Site URLs.
- Sent search pagination in the Mattermost request body and invalidated membership cache after marking channels read.
- Hardened WebSocket reconnect, heartbeat, and mention handling against duplicate connections and real user-ID payloads.
- Cleared stale posts when changing pane targets and reloaded mention read state after profile changes.
- Cleaned up temporary PWA injection on tab close or timeout and improved keyboard, modal, and narrow-screen accessibility.
- Standardized Docker E2E tests on the state file generated by `mm95:start`, strengthened timing and resize assertions, and added PR/release CI coverage.
- Updated development build dependencies to patched releases with a clean npm audit.

## [0.2.5] - 2026-07-07

### Fixed

- Refreshed already-open Mattermost tabs after extension updates so the deck header and UI use the newly installed bundle.

## [0.2.4] - 2026-07-07

### Fixed

- Recovered saved pane layouts from legacy `localStorage` fallback data when extension storage has no layout.
- Accepted legacy `{ columns: [...] }` layout payloads during layout normalization.

## [0.2.3] - 2026-07-07

### Changed

- Reduced settings save churn by batching storage writes.
- Reused cached channel lookups and bounded short-lived GET response caching.
- Shared column refresh and polling behavior across mentions, channel, search, and saved panes.
- Reduced content script route polling by observing dialog DOM changes.
- Localized date labels using the selected UI language.

### Fixed

- Ignored malformed WebSocket frames without throwing from the message handler.
- Exposed `chrome.storage.session` to content scripts so non-persistent PATs remain available to the deck.
- Removed a `chrome.storage` call from the PWA install script's MAIN world.
- Validated imported layout columns before replacing the current layout.
- Repaired corrupted storage encryption comments.

## [0.2.2] - 2026-04-14

### Added

- Unit coverage for default highlight keyword fallback behavior

### Changed

- Empty highlight keyword settings now default to `@username`, `@all`, `@here`, and `@channel`
- Updated options copy to explain the mention-oriented default highlight behavior

## [0.2.1] - 2026-04-13

### Added

- Docker-backed Playwright coverage for `@here` and `@channel` special mentions to verify the deck root does not remount during live updates
- Unit coverage for WebSocket mention payload parsing to prevent username substring false positives

### Changed

- Separated WebSocket reconnect refresh from mention-driven state refresh so special mentions no longer fan out a full pane reload path
- Unified effective realtime mode handling so WebSocket auth failures fall back to the normal polling cadence instead of the slower realtime fallback interval

### Fixed

- Prevented `@here` and `@channel` live mention updates from looking like an extension reload when multiple channels are joined
- Fixed WebSocket mention detection to require exact username matches in the server `mentions` payload

## [0.2.0] - 2026-04-10

### Added

- Reply-aware navigation that opens thread-only replies through Mattermost permalink/thread view
- Reply post indicator in Deck post lists
- E2E coverage for reply thread navigation

### Changed

- Reworked compact mode into a Mattermost-style dense row layout using `time author: content`
- Removed compact-mode cards and added stable per-author colors, with the current user using the active theme accent
- Limited nearby-post spacing reduction to regular mode while leaving compact mode as simple per-post rows
- Shortened recent sync log presentation in Diagnostics to reduce noise during routine monitoring
- Refreshed settings descriptions, README files, and design guides to match the current UI behavior

### Fixed

- Prevented empty-state panes such as `No mentions` or empty search results from flashing a loading spinner during background refresh
- Improved navigation reliability for replies that are hidden by collapsed thread mode in Mattermost

## [0.1.9] - 2026-04-09

### Added

- Performance tab with trace capture, API endpoint summary, recent trace table, and JSONL export
- Localized extension package metadata through `src/_locales/`
- Web Store promotion image generation assets and script
- Jump-to-latest floating control for long panes
- E2E coverage for all-teams mention fan-out and unread mark-read styling

### Changed

- Staggered all-teams mentions fan-out instead of firing all team requests at once
- Recent channel dedupe now keys on channel identity
- Post click navigation now attempts to scroll the target post into view inside Mattermost
- Diagnostics now focuses on lightweight operational signals while deeper analysis moved to Performance

### Fixed

- Improved unread mark-read hover contrast under Mattermost-driven light palettes
- Prevented long request investigations from retaining trace logs indefinitely by clearing on disable and pruning entries older than 24 hours during extension activity

## [0.1.8] - 2026-04-09

### Added

- Optional per-origin profiles in Options
- URL detection and truncation for long tokens in post bodies
- Per-column loading states for heavy fetch panes

### Changed

- Split Options into clearer Connection, Profiles, Appearance, and Behavior responsibilities
- Moved pane identity color accents into Appearance
- Switched the Profiles selector to the shared CustomSelect UI
- Raised the compact-header collapse threshold to avoid title wrapping
- Refreshed README and design guide documentation

### Fixed

- Prevented empty-state flashes before the first successful column fetch
- Fixed Profiles tab localization coverage across supported languages

## [0.1.5] - 2026-04-06

### Added

- Internationalization (i18n) with i18next and react-i18next
  - Supported languages: Japanese, English, German, Chinese (Simplified), French
  - Locale files in `src/ui/locales/` for community contributions
- Keyboard navigation (↑ / ↓ / Enter / Escape) for all CustomSelect dropdowns
- Closed Shadow DOM event handling for menus and dropdowns

### Changed

- Replaced inline language ternaries across App.tsx and options/index.tsx with `t()` calls
- `DeckLanguage` type extended to `"ja" | "en" | "de" | "zh-CN" | "fr"`

### Fixed

- Pane add menu outside-click detection broken by closed Shadow DOM
- Dropdown item selection broken by closed Shadow DOM (`composedPath` retargeting)


## [0.1.4] - 2026-04-06

### Added

- Redesign options UI, add panels and styles

### Changed

- Add open-tab message and highZIndex setting
- Add SVG icons for files and lightbox

### Fixed

- Pass showImagePreviews into column component props in App.tsx

## [0.1.3] - 2026-04-05

### Changed

- Performance tuning

## [0.1.2] - 2026-04-04

### Changed

- Release v0.1.2

## [0.1.1] - 2026-04-04

### Fixed

- Fix diagnostics column controls area height and layout

## [0.1.0] - 2026-04-04

### Added

- Initial release
- Refresh guides and screenshots
