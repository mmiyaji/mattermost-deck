# Privacy Policy

Mattermost Deck processes user data only as needed to provide its single purpose: adding a multi-pane workspace to Mattermost Web.

Last updated: 2026-12-21

Browser storage details and the Japanese-language policy are available at:
https://mattermost-deck.ruhenheim.org/privacy/

## What data the extension stores locally
The extension stores configuration and UI state in the browser, including:
- Mattermost server URL
- optional team slug
- theme, language, polling interval, layout, saved views, the last selected attachment preview area (Deck or full tab), and other display settings
- Deck favorites and cached post content for Favorites, Mentions, and Mention Review. The [browser storage section](https://mattermost-deck.ruhenheim.org/privacy/?lang=en#local-storage) describes the limits and retention periods for each.
- optional preference for PAT persistence
- optional diagnostic trace logs when trace capture is enabled; these logs are bounded, and entries older than 24 hours are pruned the next time the extension runs, writes a trace, or opens diagnostics

If the user chooses to persist a Mattermost Personal Access Token (PAT), the token is stored locally in the browser with client-side encryption. Session-only storage is the default. Persistent storage is optional. This encryption helps avoid plain-text storage, but it is not a complete security boundary because the same client can decrypt it.

Diagnostic trace logs contain request purpose, path, status, duration, queue wait time, and extension lifecycle events used to troubleshoot performance. They do not contain message bodies or authentication tokens.

## What data the extension processes
To display mentions, watched channels, DMs, search results, saved items, and related Mattermost content, the extension processes data made available from the configured Mattermost server, such as Mattermost user identifiers, usernames, display names, avatars, team and channel information, message lists, search queries entered by the user, custom mention keys, user and group membership, thread notification preferences, and unread or mention state. Edited, deleted, inaccessible, and retention-deleted post state may also be processed to reconcile the visible mention feed.

The extension can read channel participant lists, pinned posts, emoji reactions, and the account's display preferences for names, clock format, and time zone.

Starting with version 1.6.5, when you explicitly send a quick channel post or a thread reply, Deck sends its text, destination and selected images only to your configured Mattermost server under your active account. Text drafts are temporarily stored in the browser for the current tab, account and destination. They can be restored after reloading that tab and are not synced to other devices. Closing the tab or browser or clearing Deck’s body cache removes them. Attached images are held in the current page’s memory and are not restored after reloading or leaving the page. Images upload only when you send; if an image uploads but the post does not complete, the uploaded file may remain on your Mattermost server under its retention policy. Deck does not automatically retry a send.

When you use Deck to change your reaction or save or unsave a post or reply in Mattermost, Deck sends that action to your configured Mattermost server. Saving changes your account's private Saved list. Starring a post in Deck changes only your browser's Favorites list. Neither action pins the post in the channel.

Deck processes attachment details, image previews, and PDFs. When you open a supported PDF attachment, Deck fetches the original file from your configured Mattermost server. Chrome's `offscreen` permission lets Deck render the pages in a hidden extension document using the bundled PDF.js library. The file is not uploaded to an external conversion service.

## How data is used
The extension uses this data only to provide the user-facing features of Mattermost Deck inside the user’s browser. The developer does not use this data for analytics, advertising, profiling, or resale.

## Where data is sent
The extension sends requests only to the Mattermost server origin explicitly configured by the user and only after the user grants Chrome permission for that origin. The extension does not send user data to the developer’s servers. The extension does not include third-party analytics or telemetry.

Because requests are sent to the user’s Mattermost server, data may be processed by that Mattermost server and its operators or administrators according to the server’s own policies.

## Data sharing
The extension does not sell user data and does not share user data with advertising platforms, data brokers, or unrelated third parties. Data is shared only with the user’s configured Mattermost server as necessary to provide the extension’s features.

Mattermost Deck's use of user data complies with the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq/), including its Limited Use requirements.

## Data retention and user control
Locally stored settings remain in the browser until the user changes them, clears browser extension storage, or removes the extension. Session-stored PAT data is removed when the browser session ends. Persisted PAT data can be removed by changing the extension settings, clearing extension storage, or uninstalling the extension.

Turning trace capture off clears stored diagnostic logs. When trace capture remains enabled, entries older than 24 hours are pruned the next time the extension runs, writes a trace, or opens diagnostics. If Chrome remains inactive, expired entries may remain in extension storage until that next activity.

## Security
The extension is designed to keep authentication information local to the browser and to limit network access to the user-configured Mattermost server. Users are responsible for choosing appropriately scoped Mattermost tokens and for using a securely configured Mattermost server.

Deck uses Chrome's `alarms` permission to check for expired Mentions and Favorites cache entries every 30 minutes while Chrome is running. Removing expired post content does not remove the star or change your Mattermost Saved list. A separate alarm removes a temporary helper script if PWA installation does not finish. These alarms do not track activity or periodically transmit user data.

## Public website hosting
The public Mattermost Deck website is served through Cloudflare Pages. The site does not include analytics, advertising, or tracking cookies. Cloudflare may process IP addresses and HTTP request metadata in infrastructure logs for delivery and security according to the [Cloudflare Privacy Policy](https://www.cloudflare.com/privacypolicy/).

The Japanese or English preference is stored in the browser's localStorage and is used only to choose the site's display language. It remains until the user clears browser site data.

## Contact
For privacy questions, please contact the developer through the project repository:
https://github.com/mmiyaji/mattermost-deck
