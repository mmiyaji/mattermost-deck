import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { handlePaneMouseBack } from "./paneMouseBack";
import {
  getMattermostUrl, getWatchedChannelMemberPage, getWatchedChannelPinnedPosts,
  WATCHED_CHANNEL_MEMBER_PAGE_SIZE, type MattermostChannel, type MattermostPost,
  type MattermostUser,
} from "../mattermost/api";
import { formatTeammateName, type TeammateNameFormat } from "../mattermost/displayNamePreferences";
import { PaneSettingsPopover } from "./PaneSettingsPopover";
import { ArrowIcon } from "./icons";
import { observeElementVisibility } from "./elementVisibility";
import { getUserAvatarUrl } from "./postHelpers";

type ChannelGlyph = "members" | "info" | "pin" | "open" | "lock" | "chevron";
const channelGlyphPaths: Record<ChannelGlyph, React.ReactNode> = {
    members: <><circle cx="12" cy="7" r="3.25" /><path d="M4.5 19v-1.5c0-2.2 3.4-4 7.5-4s7.5 1.8 7.5 4V19z" /></>,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8h.01" /></>,
    pin: <path d="m16 3 5 5-3 1-3 3v4l-2 2-7-7 2-2h4l3-3zM9 15l-5 5" />,
    open: <path d="M13 4h7v7m0-7-9 9m-1-8H5v15h15v-5" />,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2" /></>,
    chevron: <path d="m9 7 5 5-5 5" />,
};

export function ChannelPaneGlyph({ name }: { name: ChannelGlyph }) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{channelGlyphPaths[name]}</svg>;
}

function ChannelMemberAvatar({ src, initial }: { src?: string; initial: string }) {
  const avatar = useRef<HTMLSpanElement>(null);
  const [loadImage, setLoadImage] = useState(false);
  const [imageState, setImageState] = useState<"loading" | "loaded" | "failed">("loading");
  useEffect(() => {
    const node = avatar.current;
    if (!src || !node || loadImage) return;
    if (typeof IntersectionObserver === "undefined") { setLoadImage(true); return; }
    // Observe the scrollable roster, not the whole browser viewport. In a
    // full page of members, offscreen rows should not fetch profile images.
    return observeElementVisibility(node, visible => { if (visible) setLoadImage(true); },
      { root: node.closest(".deck-pane-members") });
  }, [src, loadImage]);
  return <span ref={avatar} className="deck-channel-member-avatar" aria-hidden="true">
    {imageState !== "loaded" && initial}
    {src && loadImage && imageState !== "failed" && <img src={src} alt="" loading="lazy" decoding="async"
      referrerPolicy="no-referrer" onLoad={() => setImageState("loaded")} onError={() => setImageState("failed")} />}
  </span>;
}

export function ChannelMembersPopover({ id, accountId, channelId, teamName, nameFormat, count, onClose }: {
  id: string; accountId: string; channelId: string; nameFormat: TeammateNameFormat;
  teamName?: string; count: number | null; onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(0);
  const [retry, setRetry] = useState(0);
  const [selectedMember, setSelectedMember] = useState<string | null>(null);
  const actionId = useId();
  const [result, setResult] = useState<{ page: number; retry: number; rows: MattermostUser[] | null } | null>(null);
  const current = result?.page === page && result.retry === retry ? result : null;
  const rows = useMemo(() => current?.rows ? [...new Map(current.rows
    .filter(user => user && typeof user.id === "string" && typeof user.username === "string" && user.username)
    .map(user => [user.id, user])).values()] : [], [current]);
  const canPageForward = current?.rows?.length === WATCHED_CHANNEL_MEMBER_PAGE_SIZE;
  function focusRoster(button: HTMLButtonElement) {
    // Paging or retry can replace the focused row/button while the request is loading.
    const panel = button.closest<HTMLElement>(".deck-pane-members");
    panel?.focus({ preventScroll: true });
    if (panel) panel.scrollTop = 0;
  }
  const title = count === null ? t("deck.channelRoster") : t("deck.channelRosterWithCount", {
    formattedCount: new Intl.NumberFormat(i18n.language).format(count),
  });

  useEffect(() => {
    let active = true;
    void getWatchedChannelMemberPage(accountId, channelId, page).then(
      data => { if (active) setResult({ page, retry, rows: data }); },
      () => { if (active) setResult({ page, retry, rows: null }); },
    );
    return () => { active = false; };
  }, [accountId, channelId, page, retry]);

  return <PaneSettingsPopover id={id} label={title} onClose={onClose} kind="members" maxWidth={236}>
    {!current ? <p className="deck-channel-details-status" role="status">{t("deck.loadingMore")}</p>
      : current.rows === null ? <div className="deck-channel-details-message">
        <p role="status">{t("deck.channelDetailsUnavailable")}</p>
        <button type="button" className="deck-button deck-button--secondary" onClick={event => { focusRoster(event.currentTarget); setRetry(value => value + 1); }}>{t("deck.retry")}</button>
      </div>
      : !rows.length ? <p className="deck-channel-details-status">{t("deck.channelRosterEmpty")}</p>
      : <ul className="deck-channel-member-list">
        {rows.map(user => {
          const name = formatTeammateName(user, nameFormat);
          const isViewer = user.id === accountId;
          const dmUrl = !isViewer && teamName &&
            /^[a-z0-9_-]+$/i.test(teamName) && /^[a-z0-9_.-]+$/i.test(user.username)
            ? getMattermostUrl("/" + teamName + "/messages/@" + user.username) : null;
          const expanded = Boolean(dmUrl) && selectedMember === user.id;
          const avatarUrl = /^[a-z0-9]{26}$/i.test(user.id) ? getUserAvatarUrl(user.id) : undefined;
          const identity = <>
            <ChannelMemberAvatar key={avatarUrl} src={avatarUrl} initial={Array.from(name)[0]?.toLocaleUpperCase(i18n.language) ?? ""} />
            <span className="deck-channel-member-name">
              <span className="deck-channel-member-name-line">
                <strong title={name}>{name}</strong>
                {isViewer && <span className="deck-channel-member-self">{t("deck.currentUser")}</span>}
              </span>
              {name !== user.username && <small title={"@" + user.username}>@{user.username}</small>}
            </span>
          </>;
          const toggle = () => setSelectedMember(current => current === user.id ? null : user.id);
          return <li key={user.id} className="deck-channel-member-row">
            {dmUrl ? <button type="button" className="deck-channel-member-entry deck-channel-member-toggle"
              aria-expanded={expanded} aria-controls={expanded ? actionId : undefined}
              onClick={toggle}
              onKeyDown={event => {
                if ((event.key === " " || event.key === "Enter") && !event.nativeEvent.isComposing &&
                    !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                  event.preventDefault();
                  event.stopPropagation();
                  if (!event.repeat) toggle();
                }
              }}>
              {identity}<ChannelPaneGlyph name="chevron" />
            </button> : <div className="deck-channel-member-entry">{identity}</div>}
            {expanded && dmUrl && <div id={actionId} className="deck-channel-member-actions">
              <a className="deck-channel-details-action" href={dmUrl} onClick={event => followMattermostLink(event, onClose)}
                onKeyDown={event => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing &&
                      !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                    event.preventDefault();
                    event.stopPropagation();
                    if (!event.repeat) event.currentTarget.click();
                  }
                }}>
                <ChannelPaneGlyph name="open" /><span>{t("deck.channelMemberOpenDm")}</span>
              </a>
            </div>}
          </li>;
        })}
      </ul>}
    {(page > 0 || canPageForward) && <div className="deck-channel-pagination">
      <button type="button" className="deck-button deck-button--secondary" disabled={page === 0}
        onClick={event => { focusRoster(event.currentTarget); setSelectedMember(null); setPage(value => value - 1); }}>{t("deck.channelPreviousPage")}</button>
      <button type="button" className="deck-button deck-button--secondary" disabled={!canPageForward}
        onClick={event => { focusRoster(event.currentTarget); setSelectedMember(null); setPage(value => value + 1); }}>{t("deck.channelNextPage")}</button>
    </div>}
  </PaneSettingsPopover>;
}

function channelRoute(teamName: string, channelName: string): string | null {
  if (!/^[a-z0-9_-]+$/i.test(teamName) || !/^[a-z0-9_-]+$/i.test(channelName)) return null;
  return getMattermostUrl("/" + teamName + "/channels/" + channelName);
}

function followMattermostLink(event: React.MouseEvent<HTMLAnchorElement>, onOpen: () => void) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const destination = new URL(event.currentTarget.href);
  if (destination.origin !== window.location.origin) return;
  event.preventDefault();
  onOpen();
  window.history.pushState({}, "", destination.pathname);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

type RenderPinnedPosts = (posts: MattermostPost[], page: number) => React.ReactNode;

function ChannelPins({ accountId, channelId, renderPosts }: {
  accountId: string; channelId: string; renderPosts: RenderPinnedPosts;
}) {
  const { t } = useTranslation();
  const [posts, setPosts] = useState<MattermostPost[] | null>();
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState(0);
  const pageSize = 20;
  const pagePosts = useMemo(() => posts?.slice(page * pageSize, (page + 1) * pageSize) ?? [], [posts, page]);
  useEffect(() => {
    let active = true;
    setPosts(undefined);
    void getWatchedChannelPinnedPosts(accountId, channelId).then(
      data => { if (active) setPosts(data); },
      () => { if (active) setPosts(null); },
    );
    return () => { active = false; };
  }, [accountId, channelId, retry]);

  if (posts === undefined) return <p className="deck-channel-details-status" role="status">{t("deck.loadingMore")}</p>;
  if (posts === null) return <div className="deck-channel-details-message">
    <p role="status">{t("deck.channelDetailsUnavailable")}</p>
    <button type="button" className="deck-button deck-button--secondary" onClick={() => setRetry(value => value + 1)}>{t("deck.retry")}</button>
  </div>;
  if (!posts.length) return <p className="deck-channel-details-status">{t("deck.channelPinsEmpty")}</p>;
  return <>
    {renderPosts(pagePosts, page)}
    {posts.length > pageSize && <div className="deck-channel-pagination">
      <button type="button" className="deck-button deck-button--secondary" disabled={page === 0}
        onClick={() => setPage(value => value - 1)}>{t("deck.channelPreviousPage")}</button>
      <button type="button" className="deck-button deck-button--secondary" disabled={(page + 1) * pageSize >= posts.length}
        onClick={() => setPage(value => value + 1)}>{t("deck.channelNextPage")}</button>
    </div>}
  </>;
}

/** Keep the live channel timeline mounted beneath this temporary view. */
export function ChannelPinnedPostsView({ accountId, channelId, onBack, renderPosts }: {
  accountId: string; channelId: string; onBack: () => void; renderPosts: RenderPinnedPosts;
}) {
  const { t } = useTranslation();
  const region = useRef<HTMLElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const headingId = useId();

  useLayoutEffect(() => {
    const element = region.current;
    const pane = element?.closest<HTMLElement>(".deck-column");
    const header = pane?.querySelector<HTMLElement>(":scope > .deck-column-header");
    if (!element || !pane || !header) return;
    const position = () => {
      const gap = Number.parseFloat(getComputedStyle(pane).rowGap) || 0;
      const top = (header.offsetTop + header.offsetHeight + gap) + "px";
      if (element.style.insetBlockStart !== top) element.style.insetBlockStart = top;
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(header);
    observer.observe(pane);
    // Give focus to the new view now so a later frame cannot steal it from pane settings.
    back.current?.focus({ preventScroll: true });
    return () => observer.disconnect();
  }, []);

  return <section ref={region} className="deck-channel-pins-view" aria-labelledby={headingId} data-channel-pins-view=""
    data-deck-pane-back-surface="" onMouseUpCapture={event => handlePaneMouseBack(event, onBack)}
    onKeyDown={event => {
      if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing ||
          !event.currentTarget.contains(event.target as Node)) return;
      event.preventDefault();
      event.stopPropagation();
      onBack();
    }}>
    <div className="deck-channel-pins-heading">
      <button ref={back} type="button" className="deck-button deck-channel-pins-back"
        data-channel-pins-back="" onClick={onBack}
        onKeyDown={event => {
          if ((event.key !== "Enter" && event.key !== " ") || event.nativeEvent.isComposing ||
              event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) onBack();
        }}>
        <ArrowIcon direction="left" /><span>{t("deck.channelPinsBackToChannel")}</span>
      </button>
      <h3 id={headingId}>{t("deck.channelPins")}</h3>
    </div>
    <div className="deck-channel-pins-scroll">
      <ChannelPins accountId={accountId} channelId={channelId} renderPosts={renderPosts} />
    </div>
  </section>;
}

// Render a small subset for native-looking descriptions without interpreting HTML.
function channelDescription(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(/\*\*([^*\n]+)\*\*|__([^_\n]+)__|`([^`\n]+)`/g)) {
    parts.push(text.slice(end, match.index));
    const bold = match[1] ?? match[2];
    parts.push(bold !== undefined
      ? <strong key={match.index}>{bold}</strong>
      : <code key={match.index}>{match[3]}</code>);
    end = match.index + match[0].length;
  }
  parts.push(text.slice(end));
  return parts;
}

export function ChannelPaneDetails({ channel, teamName, onOpen, onShowPins, membersAction }: {
  channel: MattermostChannel; teamName: string; onOpen: () => void; onShowPins: () => void; membersAction?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const [infoOpen, setInfoOpen] = useState(false);
  const [copied, setCopied] = useState<boolean | null>(null);
  const url = channelRoute(teamName, channel.name);
  const description = useMemo(() => [
    { name: t("deck.channelPurpose"), text: typeof channel.purpose === "string" ? channel.purpose.trim() : "" },
    { name: t("deck.channelHeaderText"), text: typeof channel.header === "string" ? channel.header.trim() : "" },
  ].filter(item => item.text), [t, channel.header, channel.purpose]);
  return <div className="deck-channel-details-actions">
    {membersAction}
    <button type="button" className="deck-channel-details-action" data-channel-info=""
      aria-expanded={infoOpen} onClick={() => { setCopied(null); setInfoOpen(current => !current); }}>
      <ChannelPaneGlyph name="info" /><span>{t("deck.channelInfo")}</span><ChannelPaneGlyph name="chevron" />
    </button>
    {infoOpen && <div className="deck-channel-info-body">
      {description.length ? <dl>{description.map(row => <React.Fragment key={row.name}>
        <dt>{row.name}</dt><dd>{channelDescription(row.text)}</dd>
      </React.Fragment>)}</dl> : <p className="deck-channel-details-status">{t("deck.channelInfoEmpty")}</p>}
      {url && navigator.clipboard && <button type="button" className="deck-button deck-button--secondary" onClick={() =>
        void navigator.clipboard.writeText(url).then(() => setCopied(true), () => setCopied(false))}>{t("deck.channelCopyLink")}</button>}
      {url && (!navigator.clipboard || copied === false) && <input className="deck-channel-copy-fallback" type="url"
        readOnly value={url} aria-label={t("deck.channelCopyLink")} onFocus={event => event.currentTarget.select()} />}
      {copied !== null && <p role="status" className="deck-channel-details-status">{t(copied ? "deck.channelLinkCopied" : "deck.channelDetailsUnavailable")}</p>}
    </div>}
    <button type="button" className="deck-channel-details-action" data-channel-pins="" onClick={onShowPins}
      onKeyDown={event => {
        if ((event.key !== "Enter" && event.key !== " ") || event.nativeEvent.isComposing ||
            event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) onShowPins();
      }}>
      <ChannelPaneGlyph name="pin" /><span>{t("deck.channelPins")}</span><ChannelPaneGlyph name="chevron" />
    </button>
    {url && <a href={url} className="deck-channel-details-action deck-channel-open" onClick={event => followMattermostLink(event, onOpen)}>
      <ChannelPaneGlyph name="open" /><span>{t("deck.channelOpenMattermost")}</span>
    </a>}
  </div>;
}
