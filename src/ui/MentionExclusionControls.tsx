import React, { useEffect, useMemo, useState } from "react";
import { searchUsers, type MattermostPost, type MattermostUser } from "../mattermost/api";
import type { useMentionExclusions } from "./mentionExclusions";
import { PostLinkMenu, type PostLinkMenuLabels } from "./PostLinkMenu";
import { canOfferNativeSave } from "./nativeSavedPosts";

type Exclusions = ReturnType<typeof useMentionExclusions>;
export interface ExclusionFeedback { text: string; undo: () => Promise<void> }

export function MentionExclusionControls({ rules, directory, channelLabels, showExcluded, onShowExcluded, language, onFeedback }: {
  rules: Exclusions;
  directory: Record<string, MattermostUser>;
  channelLabels: Record<string, string>;
  showExcluded: boolean;
  onShowExcluded: (value: boolean) => void;
  language: string;
  onFeedback: (feedback: ExclusionFeedback) => void;
}): React.JSX.Element {
  const ja = language === "ja";
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MattermostUser[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const term = query.trim().replace(/^@/, "");
  useEffect(() => {
    let active = true;
    setResults([]);
    setSearchError(null);
    if (term.length < 2) { setSearching(false); return; }
    setSearching(true);
    const timer = window.setTimeout(() => {
      void searchUsers(term).then(users => { if (active) setResults(users); }).catch(error => { if (active) setSearchError(error instanceof Error ? error.message : String(error)); }).finally(() => { if (active) setSearching(false); });
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [term]);
  const candidates = useMemo(() => {
    if (!term) return [];
    const excluded = new Set(rules.users.map(user => user.id));
    const merged = new Map([...Object.values(directory), ...results].map(user => [user.id, user]));
    return [...merged.values()].filter(user => user.username && !excluded.has(user.id) && [user.username, user.nickname, user.first_name, user.last_name].some(value => value?.toLowerCase().includes(term.toLowerCase()))).slice(0, 20);
  }, [term, directory, results, rules.users]);
  const addUser = async (user: MattermostUser) => {
    setBusy(true);
    try {
      await rules.excludeUser({ id: user.id, username: user.username, displayName: user.nickname || [user.first_name, user.last_name].filter(Boolean).join(" ") || undefined });
      setQuery("");
      onFeedback({ text: ja ? "ユーザーを表示から除外しました" : "User excluded from display", undo: () => rules.restoreUser(user.id) });
    } catch { /* The shared store exposes write errors. */ } finally { setBusy(false); }
  };
  const restore = async (run: () => Promise<void>) => { setBusy(true); try { await run(); } catch { /* Store error remains visible outside the fold. */ } finally { setBusy(false); } };
  return <details className="deck-exclusion-settings" data-deck-exclusion-controls>
    <summary>{ja ? `表示の除外（${rules.users.length}人・${rules.conversations.length}会話）` : `Display exclusions (${rules.users.length} users, ${rules.conversations.length} conversations)`}</summary>
    <div className="deck-exclusion-content" aria-label={ja ? "表示の除外" : "Display exclusions"}>
    <p className="deck-exclusion-note">{ja ? "すべてのメンションペインで共有し、再起動後も保持します。非表示にしても既読・確認済みにはなりません。" : "Shared across mention panes and saved across restarts. Hiding does not mark posts read or confirmed."}</p>
    <h3>{ja ? "ユーザー" : "Users"}</h3>
    <label className="deck-field"><span className="deck-sr-only">{ja ? "除外するユーザーを検索" : "Search users to exclude"}</span><input type="search" className="deck-input" data-deck-exclusion-user-search value={query} onChange={event => setQuery(event.currentTarget.value)} placeholder={ja ? "ユーザーを検索" : "Search users"} disabled={!rules.ready || busy} /></label>
    {term ? <div className="deck-exclusion-search-results" aria-live="polite">
      {candidates.map(user => <button type="button" className="deck-exclusion-search-result" key={user.id} data-deck-exclusion-user-result={user.id} disabled={busy} onClick={() => void addUser(user)}><span>@{user.username}</span><small>{ja ? "追加" : "Add"}</small></button>)}
      {searching ? <p>{ja ? "検索中…" : "Searching…"}</p> : candidates.length === 0 ? <p>{term.length < 2 ? (ja ? "サーバー検索は2文字から" : "Enter 2 characters to search the server") : (ja ? "一致するユーザーはいません" : "No matching users")}</p> : null}
      {searchError ? <p role="alert">{searchError}</p> : null}
    </div> : null}
    <div className="deck-exclusion-list">{rules.users.map(user => <div className="deck-exclusion-row" key={user.id} data-deck-excluded-user={user.id}><span className="deck-exclusion-avatar" aria-hidden="true">@</span><span className="deck-exclusion-label">@{user.username}{user.displayName ? <small>{user.displayName}</small> : null}</span><button type="button" className="deck-exclusion-link" data-deck-restore-excluded-user={user.id} disabled={busy} onClick={() => void restore(() => rules.restoreUser(user.id))} aria-label={`${ja ? "除外を解除" : "Restore"} @${user.username}`}>{ja ? "解除" : "Restore"}</button></div>)}{!rules.users.length ? <p className="deck-exclusion-empty">{ja ? "除外しているユーザーはいません" : "No excluded users"}</p> : null}</div>
    <h3>{ja ? "会話" : "Conversations"}</h3>
    <div className="deck-exclusion-list">{rules.conversations.map(conversation => <div className="deck-exclusion-row" key={conversation.rootId} data-deck-excluded-thread={conversation.rootId}><span className="deck-exclusion-avatar" aria-hidden="true">↳</span><span className="deck-exclusion-label"><strong>{conversation.label}</strong><small>{conversation.authorUsername ? `@${conversation.authorUsername} · ` : ""}{channelLabels[conversation.channelId] || conversation.channelId}</small></span><button type="button" className="deck-exclusion-link" data-deck-restore-excluded-thread={conversation.rootId} disabled={busy} onClick={() => void restore(() => rules.restoreConversation(conversation.rootId))} aria-label={`${ja ? "会話の除外を解除" : "Restore conversation"}: ${conversation.label}`}>{ja ? "解除" : "Restore"}</button></div>)}{!rules.conversations.length ? <p className="deck-exclusion-empty">{ja ? "除外している会話はありません" : "No excluded conversations"}</p> : null}</div>
    <label className="deck-toggle deck-exclusion-reveal"><input type="checkbox" data-deck-show-excluded checked={showExcluded} onChange={event => onShowExcluded(event.currentTarget.checked)} /><span>{ja ? "除外した投稿を一時表示" : "Temporarily show excluded posts"}</span></label>
    </div>
  </details>;
}

export function MentionPostMenu({ post, user, rootPost, rootUser, channelLabel, rules, language, linkLabels, teamName, onViewSurrounding, onFeedback }: {
  post: MattermostPost; user?: MattermostUser; rootPost?: MattermostPost; rootUser?: MattermostUser; channelLabel: string; rules: Exclusions; language: string; onFeedback: (feedback: ExclusionFeedback) => void;
  linkLabels: PostLinkMenuLabels; teamName?: string | null;
  onViewSurrounding?: (button: HTMLButtonElement | null) => void;
}): React.JSX.Element {
  const [busy, setBusy] = useState(false);
  const ja = language === "ja";
  const exclude = async (kind: "user" | "thread", dismiss: () => void) => {
    if (busy) return;
    setBusy(true);
    try {
      if (kind === "user" && user) {
        await rules.excludeUser({ id: user.id, username: user.username, displayName: user.nickname || undefined });
        onFeedback({ text: ja ? "ユーザーを表示から除外しました" : "User excluded from display", undo: () => rules.restoreUser(user.id) });
      } else if (kind === "thread") {
        const rootId = post.root_id || post.id;
        await rules.excludeConversation({ rootId, channelId: post.channel_id, label: (rootPost?.message || post.message || channelLabel).replace(/\s+/g, " ").slice(0, 120), authorUsername: rootPost ? rootUser?.username : user?.username });
        onFeedback({ text: ja ? "会話を表示から除外しました" : "Conversation excluded from display", undo: () => rules.restoreConversation(rootId) });
      }
      dismiss();
    } catch { /* Save failure keeps the post visible. */ } finally { setBusy(false); }
  };
  return <PostLinkMenu postId={post.id} teamName={teamName} labels={linkLabels} onViewSurrounding={onViewSurrounding} allowNativeSave={canOfferNativeSave(post)} mention>
    {dismiss => <>
      <button type="button" data-deck-exclude-user disabled={!rules.ready || busy || !user?.username}
        onClick={() => void exclude("user", dismiss)}>{ja ? "このユーザーの投稿を表示しない" : "Hide posts from this user"}</button>
      <button type="button" data-deck-exclude-thread disabled={!rules.ready || busy}
        onClick={() => void exclude("thread", dismiss)}>{ja ? "この会話を表示しない" : "Hide this conversation"}</button>
    </>}
  </PostLinkMenu>;
}
