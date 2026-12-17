# Mattermost Deck 設計ガイド

[English version](./design-guidelines.md)

## 目的

Mattermost Web 本体を作り直さずに、右側へ監視向けのマルチペイン Deck を追加する Chrome 拡張を設計する。

## プロダクトの位置付け

- Mattermost 本体が主 UI
- 拡張は一覧性、監視性、素早いコンテキスト切り替えに特化した補助ワークスペース
- Mattermost 内部 DOM に強く依存せず、常用できる応答性を保つ

## UI の責務

### Mattermost 本体が持つもの

- ログイン
- チーム切り替え
- チャンネル切り替え
- 投稿と編集
- ネイティブのスレッドパネル

### Deck が持つもの

- マルチペイン監視レイアウト
- `mentions`、`channelWatch`、`dmWatch`、`keywordWatch`、`search`、`saved`、`diagnostics`
- ペイン設定の永続化
- 保存済みペインセット
- recent targets
- origin ごとの任意プロファイル
- レイアウトの export / import

## アーキテクチャ

### 注入方式

- Manifest V3 拡張
- 設定済み Mattermost origin のみを動的登録
- `body` 配下に Shadow DOM をマウント
- Mattermost 側の幅を調整して Deck 用スペースを確保
- viewport 変更時は可能な限り Mattermost に 720 px 以上を残し、さらに狭い場合は Deck を最大 40% まで縮小し、再拡大時に指定した Deck 幅へ戻す
- 保存済みまたは新しくドラッグした手動幅は明示的な上書きとして扱い、Mattermost を最低 320 px 残す範囲まで Deck を拡大できるようにする。設定値による自動幅では引き続き 720 px を確保する
- Mattermost の右ペイン（スレッド、検索結果、ピン留め投稿など）表示中は、その実測幅を通常のレスポンシブ Deck 幅から同じ描画フレームで差し引き、開く前のメイン表示幅を維持する。残る Deck 幅が 280 px 未満なら 52 px へ折り畳み、終了時に指定幅と水平スクロール位置を復元する

### 描画ガード

以下をすべて満たすときだけ描画する。

- `window.location.origin` が設定済み server URL と一致する
- 現在の route kind が許可されている
- 任意の team slug 制限に一致する
- health-check API が成功する

Mattermost DOM の脆い判定を主ガードにしてはいけない。

## データモデル

### ペイン種別

- `mentions`
- `channelWatch`
- `dmWatch`
- `keywordWatch`
- `search`
- `saved`
- `diagnostics`

### 永続化する状態

少なくとも以下を保存する。

- ペイン順
- ペイン設定
- ドロワー開閉状態
- ドロワー幅
- レール既定幅
- ペイン既定幅
- 保存済みペインセット
- recent targets
- プロファイルレジストリ

## 同期モデル

### REST

- 現在の Mattermost ブラウザセッションをそのまま利用する
- 初回ロードは REST が担当する
- realtime 無効時は保守的な polling を使う

### WebSocket

- 任意機能
- PAT 設定時のみ有効
- 全再構築ではなく差分更新用に使う

### ヘルス表示

ヘルス状態と同期方式は分けて管理しつつ、トップバーでは近い場所にまとめて見せる。

例:

- `Healthy`
- `Healthy` + realtime アイコン
- `Healthy` + polling アイコン
- `Degraded` + polling アイコン

## リクエスト制御

### バースト回避

多くのペインが同時更新されても、同期したバーストを起こさないこと。

現行設計:

- タブ内 REST キューの直列化
- 最小リクエスト間隔
- GET の inflight dedupe
- GET の短い TTL キャッシュ
- all-teams mentions の重い fan-out を小さいバッチで分散

### Polling ルール

- polling 間隔は load/save 時に正規化する
- `All teams` mentions は重いモードとして遅めの floor を持つ
- search 系ペインは通常監視ペインより遅めの floor を持つ
- team 単位、channel 単位の fan-out は `Promise.all` より小並列バッチを優先する

## Diagnostics と Performance

### Diagnostics ペイン

Diagnostics は通常運用中に横目で見る軽量ビューとして扱う。

表示対象は次に絞る。

- 現在のヘルス状態
- 同期方式
- 基本的なリクエストレート
- 平均遅延
- エラー率
- in-flight 件数
- 最近の reconnect / sync ヒント

直近の同期ヒントはノイズを増やしすぎないこと。

- 長いリクエスト文は短いラベルへ要約する
- 同じ内容が連続する場合は `x3` のように集約する
- 通常運用で横目に見られる密度に抑える

### Performance タブ

Options の `Performance` タブは詳細分析用とする。

ここで扱うもの:

- trace capture の制御
- API endpoint summary
- recent trace テーブル
- JSONL export
- ソートや分析を伴う重めの UI

### トレース保持ポリシー

- trace capture を OFF にすると保存済みトレースはクリアする
- 24 時間を超えたトレースは自動削除する
- 拡張ストレージで安全に扱える上限を守る

## セキュリティ

### PAT 保存

永続保存時の PAT は生の平文では保存しない。

実装要約:

- AES-GCM
- PBKDF2
- クライアント側鍵導出
- 導出鍵のメモ化

これは accidental disclosure への耐性を上げるものであり、完全な secret boundary ではない。

### 永続化ポリシー

- 既定は session-only
- 永続保存は明示的な opt-in

### Health Check 制約

- health-check path は設定済み Mattermost Site URL を基準とした `/api/v4/...` 配下に制限する
- リクエスト先は設定済み Mattermost origin に限定する

## 操作ルール

### 投稿クリック

ユーザー設定可能な動作:

- navigate
- do nothing
- ask

テキスト選択やドラッグでは遷移させない。

Deck から Mattermost 本体へ投稿を開くときは、対象投稿が見える位置までスクロールを試みる。

返信は permalink やスレッド表示を優先し、折りたたまれたスレッド内にしかない投稿でも安定して開ける経路を選ぶ。

### ローディング表示

- Deck 全体のローディングは初回ブート時だけ使う
- レイアウト確定後の重い取得はペイン単位ローディングを使う
- 初回成功取得前に空状態カードを点滅させない
- 一度空状態が確定した後のバックグラウンド再読込では、空状態を保ったまま更新し、ローディングを点滅させない

### ペイン並べ替え

- ペイン操作から左右移動できる
- Views メニューから追加の並べ替え導線を持つ
- アニメーションは順序変更時にだけ使う

## 投稿本文レンダリング

- 通常テキスト中の `http://` と `https://` を検出する
- マルチバイト文字の直後に URL が来るケースも扱う
- 長い URL や長い 1 トークンは表示だけ省略する
- 元の URL はリンク先と tooltip に保持する
- 通常モードでは標準レイアウトを保ちつつ、同じ人の近接投稿だけ縦間隔を少し詰めてもよい
- コンパクトモードではカードを使わない高密度な行表示とし、`時刻 投稿者: 本文` に近い見え方を優先する
- コンパクトモードの投稿者名はユーザーごとに安定した色を使ってよく、自分は現在テーマのアクセント色を使う
- 返信投稿は通常投稿と見分けられる視覚的手掛かりを残す

## Search UX

- ハイライトは専用トークンで描画する
- スニペットは先頭固定切り詰めではなく、最初の一致周辺を優先する
- `keywordWatch` は `search` と別ペインとして保つ

## Layout Export / Import

- export は JSON ダウンロードを生成する
- import は選択した JSON ファイルを読む
- PAT は export 対象に含めない

## テーマ

- 既定テーマは `mattermost`
- Mattermost テーマ連動は DOM 判定より CSS 変数を優先する
- ペイン識別アイコンは常時表示する
- ペイン識別カラーは任意機能で既定 OFF

## Options UX

- `Connection` は server URL と有効化前提を最優先にする
- `Profiles` は任意の上級設定として扱う
- 見た目設定は `Appearance` にまとめる
- 動作設定は `Behavior` にまとめる
- パフォーマンス分析は、常時表示の Diagnostics ではなく `Performance` に置く

## 多言語化

UI は i18next と react-i18next を使う。locale ファイルは `src/ui/locales/` に置く。

拡張パッケージの名前と説明文は `src/_locales/` を使う。

対応 UI 言語:

- `ja`
- `en`
- `de`
- `zh-CN`
- `fr`

## ペインのヘッダー

常に見せるのはペインの名前と、現在の絞り込みです。通常のチャンネルは、別チームに同名の表示名があるときだけ所属を見出しに表示します。チームと参加者情報はタイトルのメニューから確認できます。まとめ監視はヘッダーに表示範囲を残し、狭いペインや5チャンネルの場合はプルダウンに切り替えます。検索・拡大の位置は共通です。ドラッグ中は、見出しの形を変えずに「まとめる」「追加済み」「入れ替える」を区別します。
