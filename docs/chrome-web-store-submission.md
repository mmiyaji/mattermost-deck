# Chrome Web Store Submission Copy

Use this copy when maintaining the Chrome Web Store listing and its Privacy practices tab.

- Public listing: https://chromewebstore.google.com/detail/mattermost-deck/imbnblgiedelpebcfkenbhomcibomdpi
- Official website: https://mattermost-deck.ruhenheim.org/
- Support URL: https://github.com/mmiyaji/mattermost-deck/issues
- Privacy policy URL: https://mattermost-deck.ruhenheim.org/privacy/
- Store screenshots (1280 × 800): [English](assets/webstore/screenshots/en) and [Japanese](assets/webstore/screenshots/ja). Upload in this order: Mentions with two stacked channel feeds (light), the Views menu with Auto-fit selected, then the stacked layout in dark mode.

## v1.6.6 release notes

Prepared text for the next submission. This version is not currently published.

- One corner control for drafts, with a count and the latest minimized draft first.
- Open the sent post from its confirmation banner. Reduced motion keeps a static highlight.
- Faster @mentions with Japanese-name matching, and Merged Watch across teams and DMs.

## v1.6.3 release notes

- Drag a same-team channel pane onto another pane’s header to combine channels, or onto its posts to swap the panes. Use Undo after a merge, or separate channels from the Merged Watch settings.
- Channel panes keep the channel name visible. Open the title menu for team and participant information. Merged Watch keeps its active channel filter in the header.
- Drop guides distinguish channels already included in a watch from channels that can be added. Search and expand controls stay aligned across pane types.

## v1.6.2 release notes

<!-- Draft for the next submission; current listing assets are unchanged. -->

- Try Auto-fit after upgrading if you have multiple manually sized panes. Preview it without rearranging the panes, then keep the new widths or undo.
- The arrow to reopen Deck stays at the top of the collapsed bar. Pane search and expand buttons use consistent spacing.
- Other users’ @mentions use a muted link color from the Mattermost theme. Mentions directed at you stay prominent.
- Reduce memory used to preview scanned PDFs and release in-memory review data when no pane needs it.
- Choose author avatar sizes per post style, and preview Compact posts as they appear in your panes.
- Post details stay in place when hovering over actions, even in narrow panes.

## v1.6.1 release notes

- Preview Appearance changes as you adjust them. Changes save automatically when applied. Undo the last change or reset one setting to its default. For connection edits, use Save or Discard changes at the bottom left.
- In Mattermost-style and Cards, collapse long posts after 3–20 lines or keep them open. Compact previews fit the pane width, up to three lines.
- Adjust pane gaps and outer margins together from 2 to 15 px. In Auto-fit, drag a divider to fix the pane on its left. Double-click to release it.
- Keep one pane full height on the left. Drag a header or use Reorder panes to preview the destination and swap another pane with the full-height one.
- Merged Watch follows incoming posts when you’re at the latest message. While you read older posts, a notice appears without moving your place.
- Open threads from the reply arrow or parent excerpt. Use the ⋯ menu to save or unsave posts and replies in your Mattermost account, separately from Deck favorites (★) and channel pins.
- Zoom and pan images and PDFs in Deck or across the tab. The new `offscreen` permission lets Deck render PDFs on your device after fetching them from your configured Mattermost server.
- Read Markdown tables and checklists, copy code with indentation and blank lines intact, and see Important and Urgent labels on posts.

## v1.6.0 release notes

- Read up to five channels from one team in Merged watch. Click a channel chip to filter the display without fetching again.
- View the posts around a result or read a thread’s parent and replies in the same pane, without leaving your list. Edited messages are labelled; join/leave notices stay separate.
- Pause Deck new-post notices in a pane for 15, 30, or 60 minutes while posts keep updating.
- React to existing emoji and see who reacted, including on custom emoji.
- Jump to the latest post in a pane with new messages from Views. Turn off these indicators in Behavior if you prefer.
- Expand long posts in place and see the time of consecutive posts on hover in Mattermost-style. Names, clock format, and time zone follow Mattermost by default and can be set independently in Deck.
- Open settings from a pane title, drag to reorder panes, and see channel participants, pinned posts and channel information in Deck.
- Read bold, italics, inline code, code blocks, lists, and named HTTP(S) links. Search results use more of the pane width.
- See when posts stop updating and retry the connection without reloading. Diagnostics also shows the last successful post update. Native Mattermost announcements remain dismissible next to Deck.
- Attachments, scrolling and saved-post navigation are more reliable. No additional extension permissions.

If you manually roll back to 1.5.0 after saving a persistent token in 1.6.0, re-enter it in the older version to resume token-based real-time updates.

## v1.5.0 release notes

- Follow the live Mattermost theme by default, or choose Light, Dark, System, or one of nine fixed color palettes.
- Show mentions and the open channel automatically on first use. Existing layouts stay unchanged.
- Turn an empty pane into a watch for the current channel without adding a new pane.
- New posts in mentions, watched channels, and DMs load automatically. Keep your reading position and jump from the floating count, or always follow the latest.
- Stack up to four rows and resize them. Choose where to add panes, adjust widths and heights in Views, and save named layouts to switch back later.
- Choose Standard, Compact, or Mattermost-style in Appearance. Mattermost-style puts the newest posts at the bottom. It is the default on new installs; existing users can try it from the update bar and undo the change.
- Follow the browser UI language with an English fallback. The Language shortcut stays findable in English.
- Confirm opening a post in Deck before going to Mattermost, or choose to open it directly. Clearer status, tooltips, and keyboard focus. No additional extension permissions.

## v1.4.4 release notes

- Synchronize mentions across multiple teams during the initial load.
- Prevent edited or deleted stale posts from reappearing in the normal mentions feed after polling reconciliation.
- No additional extension permissions.

## v1.4.3 release notes

- Improve connection status icons and header controls across themes and keyboard navigation.
- Adjust the header to fit translated labels and larger text without overlapping controls.
- Align the mention count badge with the pane title.
- No additional extension permissions.

## v1.4.2 release notes

- Clearer settings: shorter Server URL labels and hints, team URL-name guidance in advanced help, and refined settings and pane control styling.
- Keep mention header controls aligned, and show the mention count as a small badge next to the pane title.
- Show Unicode emoji for standard `:shortcode:` names in posts (custom emoji stay as text).
- Offer to choose another channel when a watched channel is no longer accessible.
- No additional extension permissions.

## v1.4.1 release notes

- Choose a performance preset and review persistent seven-day API minute trends.
- Keep detailed trace history in extension-owned IndexedDB for up to 24 hours (10,000 entries / 10 MiB), with 16 KiB per-entry, 50,000 receipt, and seven-day aggregate limits. Trace rows may include the source origin and browser-local tab ID.
- Restore cached mention labels and channel read state while refreshing; discard thread read markers when CRT is disabled and preserve mention header spacing while loading.
- Include E2E specs in TypeScript checks. No additional extension permissions.

## v1.4.0 release notes

- Clearer settings themes, required fields, cache controls and on/off states.
- Standard virtualized post lists, priority API queues and improved adaptive concurrency.
- Clear body caches while retaining review decisions and favorites; prevent stale responses from restoring cleared data.
- Reflect cached mention edits and deletions during polling and keep the reading position stable while loading.
- No additional extension permissions.

## v1.3.3 release notes

- Show recent mentions while refreshing after restart, enabled by default. Extension-owned IndexedDB keeps up to 100 posts per scope, 64 scopes, 16 MiB total and 24 hours; existing opt-outs are preserved.
- Keep favorite membership separate from cached bodies, bounded to 16 MiB and 5,000 bodies globally for seven days. Expiration never removes a favorite.
- Retry review storage after worker failures and safely migrate legacy data, preserving pending posts and confirmation decisions during history cleanup.
- Show mention results as teams finish, with adaptive API concurrency, fair scheduling and per-profile advanced performance settings.
- Render visible post rows promptly and use placeholders for offscreen content to reduce initial work.
- No additional extension permissions.

## v1.3.2 release notes

- Keep the deck in place when a mention opens a reply, instead of reloading every pane.
- Keep the jump-to-latest control available while a cached pane refreshes in the background.
- No additional extension permissions.

## v1.3.1 release notes

- Preserve pending mentions and confirmation decisions during storage cleanup and quota recovery.
- Respect newer confirmation changes from another window.
- Continue displaying mentions if exclusion settings cannot load, with settings edits disabled until recovery.
- Reduce polling with unchanged-channel scan reuse and batched thread lookups; retry scans after failed or cancelled polls.
- No additional extension permissions.

## v1.3.0 release notes

### Added

- Mention review panes derived from an existing mentions pane: duplicate it or convert it in place, sharing the normal mention fetch. Explicit confirmation removes a post from pending review, with a five-second undo and restorable confirmation history.
- Durable pending posts and confirmation state stored in this browser per server/account, shared across review panes independently of normal mention cache limits. Opening or marking a post read never confirms it.
- Saved author and conversation exclusions shared by normal and review mentions per server/account. Conversation exclusions include future replies; hiding posts changes neither read nor confirmation state, and pending review data is retained.

### Changed

- Show post action menus on hover or keyboard focus as overlays without reserving an author-line gap, with readable contrast across themes and persistent access on touch devices.
- Keep mention feed ownership stable during pane reordering to avoid refetching posts.
- Keep the app version visible in the compact header.
- This release requests no additional extension permissions.

## v1.2.3 release notes

### Changed

- Reduced background monitoring work while the Mattermost page is hidden.

### Fixed

- Preserved a usable Mattermost center while resizing Deck, including with an open thread or automatic adjustment disabled.
- Kept cached mention posts clickable and opened saved posts with cross-team-safe permalinks.

## v1.2.2 release notes

### Fixed

- Preserved Mattermost deployment subpaths when opening posts and switching profiles.
- Coordinated encryption seed initialization across extension contexts.
- Preserved intentionally cleared settings and corrected saved-profile fallback behavior.
- Added spacing below the two-row introduction banner.

## v1.2.1 release notes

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


## Single purpose

Mattermost Deck adds a multi-pane viewing and search workspace to Mattermost Web so users can monitor mentions, channels, direct messages, search results, and saved posts in one place.

## Detailed description

Keep mentions, channels, DMs, search results and saved posts beside your current conversation in Mattermost Web. Read threads, zoom in on attached images and PDFs, or save a post to your Mattermost account without switching channels. Sign in, post and reply in Mattermost as usual.

Combine several channels in one pane or keep a favorite channel full height on the left. Follow incoming messages automatically at the latest post. Scroll back to read older messages and a notice appears instead of moving your place.

Save named layouts. Match your Mattermost theme and clock while choosing your own text size, pane spacing, and how much of a long post to show in Deck.

## Localized detailed descriptions

The extension name and the short description shown under the title come from
`src/_locales/<locale>/messages.json` in the uploaded package, so they need no console entry.
The detailed description below is per-language and must be pasted into the Store listing tab
after a package containing that locale has been uploaded.

### Russian (ru)

Mattermost Deck добавляет панели для мониторинга справа от Mattermost Web. Упоминания, каналы, личные сообщения, результаты поиска с подсветкой ключевых слов и сохранённые сообщения можно расположить рядом друг с другом. Основным интерфейсом для входа, отправки и редактирования сообщений, перехода между командами и просмотра обсуждений остаётся сам Mattermost.

### Ukrainian (uk)

Mattermost Deck додає панелі для стеження праворуч від Mattermost Web. Згадування, канали, особисті повідомлення, результати пошуку з підсвічуванням ключових слів і збережені дописи можна розташувати поруч. Основним інтерфейсом для входу, надсилання та редагування дописів, переходу між командами й перегляду обговорень залишається сам Mattermost.

### Spanish (es)

Mattermost Deck añade paneles de seguimiento a la derecha de Mattermost Web. Puedes colocar en paralelo menciones, canales, mensajes directos, resultados de búsqueda con palabras clave resaltadas y publicaciones guardadas. Mattermost sigue siendo la interfaz principal para iniciar sesión, publicar, editar, cambiar de equipo y ver hilos.

### Korean (ko)

Mattermost Deck은 Mattermost Web 오른쪽에 모니터링용 패널을 추가합니다. 멘션, 채널, 다이렉트 메시지, 키워드가 강조된 검색 결과, 저장한 게시물을 나란히 배치할 수 있습니다. 로그인, 게시, 편집, 팀 이동, 스레드 보기 등 주요 작업은 계속 Mattermost 본체에서 이루어집니다.

## v1.2.0 release notes

- Discover two-row mode through a dismissible one-time shortcut above the panes.
- Arrange panes in one or two rows, with independent scrolling and persistent row placement.
- Resize individual panes and row heights, drag titles to reorder with clear destinations and Escape cancellation, and assign custom titles.
- Keep narrow headers compact, reveal tools on hover, and add panes at each row’s scroll end.
- Preserve post data, search state, and scroll positions during pane moves.

## v1.1.0 release notes

- Added personal favorites with a local cache and subtle star controls.
- Added on-demand search within loaded posts in each pane.
- Kept search typing in the search field instead of the Mattermost composer.

## v1.0.9 release notes

- Reduced unnecessary rendering and observer allocation, and improved connection cleanup during long-running use.
- Added clear wait-and-retry guidance for request timeouts.
- Hardens post-update reinjection, loaded-page polling reconciliation, deletion handling, and response-body timeouts so transient races cannot leave missing or stale rows
- Keeps session-only PATs out of persistent fallback storage and prevents unsaved Server URLs from becoming profile targets

## Permission justifications

### alarms

Checks the Mentions and Favorites caches every 30 minutes while Chrome is running and removes expired post content. A separate alarm removes a temporary helper script if PWA installation does not finish. Neither alarm is used for analytics, tracking, or periodic transmission of user data.

### offscreen

When the user previews an attached PDF, Deck fetches the original file from the configured Mattermost server. This permission allows the bundled PDF.js worker and a canvas to render pages on the user's device in a hidden extension document. Deck does not send the PDF to an external conversion service.

### storage

Stores the configured Mattermost server URL, display settings, pane layout, read state, and optional authentication preferences inside the browser. It is not used to send data to developer-operated servers.

### scripting

Inserts the Deck UI only into a Mattermost site explicitly configured and permitted by the user. It also supports temporary PWA installation assistance.

### tabs

Finds and refreshes configured Mattermost tabs, opens user-selected post links, and creates and cleans up the temporary PWA installation tab.

### Host permissions

Allows API requests and Deck UI injection only for the Mattermost server explicitly configured and permitted by the user. The extension does not run on unconfigured sites.

## Data-use declaration checklist

| Data category | Purpose | Handling |
| --- | --- | --- |
| Personally identifiable information | Display Mattermost authors and direct-message participants | User identifiers, usernames, display names, and avatars are processed only in the browser and with the configured Mattermost server |
| Authentication information | Optional Mattermost PAT for WebSocket connectivity | Session-only by default; optional persisted values are encrypted client-side and are not sent to developer-operated servers |
| Personal communications | Display Mattermost posts, DMs, and mentions | Processed in the browser and exchanged only with the configured Mattermost server |
| Website content | Display channels, posts, search results, saved posts, and attachments | Retrieved from the permitted Mattermost server. PDFs are rendered on the device |
| User activity | Retain display settings, pane layout, read state, and Deck favorites (★) | Stored in the browser |
| User activity | Save or unsave posts and replies, add or remove reactions | Send the user's selected action to the configured Mattermost server |

The data is not used for advertising, analytics, profiling, credit decisions, sale, or disclosure to unrelated third parties.
