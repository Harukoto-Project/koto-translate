# Koto Translate

## 概要

Koto Translate は、LLM を使う Windows 向けのデスクトップ翻訳アプリです。翻訳には PLaMo 3 Translate(公式 API またはローカル実行)、OpenAI 互換 API、Anthropic API のいずれかを使います。API キーや接続先は利用者が用意します。

## 主な機能

- 原文の言語の自動判定と、文体(自然、カジュアル、丁寧、常体、ビジネス、技術文書、自作)の指定
- 原文中の `@ヒント` と文脈欄による翻訳の調整
- 訳文の語句を選んで別の表現に差し替える
- 用語集(訳語の固定)
- 同じ文章を複数回翻訳して比較し、まとめる
- 訳文の調整(カジュアルに、丁寧に、短く)と戻し訳
- 翻訳履歴(最大 500 件)
- GitHub Releases からの更新

## インストール

[GitHub Releases](https://github.com/Harukoto-Project/koto-translate/releases) から次のどちらかをダウンロードします。

| ファイル                                    | 内容                                               |
| ------------------------------------------- | -------------------------------------------------- |
| `koto-translate_<バージョン>_x64-setup.exe` | インストーラー。現在のユーザーにインストールします |
| `koto-translate.exe`                        | 単体で起動できる実行ファイル                       |

配布物にはコード署名がないため、初回起動時に Windows SmartScreen の警告が表示される場合があります。入手元を確認したうえで「詳細情報」から実行してください。

画面の表示には Microsoft Edge WebView2 ランタイムが必要です。Windows 11 と最近の Windows 10 には含まれています。ない場合は [Microsoft のページ](https://developer.microsoft.com/microsoft-edge/webview2/) からインストールしてください。

## 初期設定

「設定」の「プロバイダー」で接続先を登録し、「翻訳」で使うプロバイダーを選びます。

- 翻訳に使うプロバイダー: PLaMo 3 Translate、OpenAI 互換、Anthropic
- 判定・別訳に使う LLM: OpenAI 互換または Anthropic。訳の統合、別訳の提案、訳文の調整に使います。未設定でも翻訳、戻し訳、用語集は使えます

各フォームの「接続テスト」は、保存前の入力値で接続を確認します。

### PLaMo 公式 API(PFN)

1. <https://platform.preferredai.jp> でアカウントを作成し、API キーを発行します。
2. 接続先で「PFN 公式 API」を選び、API キーを入力して保存します。
3. モデル ID は `plamo-3.0-translate` または `plamo-3.0-translate-trial` です。

### PLaMo をローカルで実行する

GGUF 形式のモデルは <https://huggingface.co/pfnet/plamo-3-translate-8b-GGUF> で配布されています。PLaMo のモデル重みには本アプリとは別のライセンス(PLaMo Community License)が適用されます。利用前に配布ページで条件を確認してください。コマンドやモデル名は配布ページの最新の説明を優先してください。

#### llama.cpp

`plamo-3-translate-8b-Q4_K_M.gguf`(約 5.3 GB)をダウンロードして起動します。

```sh
llama-server -m plamo-3-translate-8b-Q4_K_M.gguf -c 16384 --port 8080 --alias plamo-3-translate --jinja --no-prefill-assistant
```

接続先で「llama.cpp」を選びます(`http://localhost:8080/v1`、モデル ID `plamo-3-translate`、翻訳オプションは `chat_template_kwargs`)。

#### Ollama

```sh
ollama pull hf.co/pfnet/plamo-3-translate-8b-GGUF:Q4_K_M
```

接続先で「Ollama」を選び、モデル ID を `hf.co/pfnet/plamo-3-translate-8b-GGUF:Q4_K_M` に変更します(`http://localhost:11434/v1`、翻訳オプションは system メッセージ)。

#### LM Studio

GGUF を読み込んでローカルサーバーを起動します。接続先で「LM Studio」を選び、モデル ID を読み込んだモデルの識別子に合わせます(`http://localhost:1234/v1`、翻訳オプションは system メッセージ)。

### OpenAI 互換

ベース URL、API キー、モデル ID を入力します。`https://api.openai.com/v1` 以外の接続先では API キーを省略できます。

### Anthropic

API キーとモデル ID を入力します。ベース URL と `anthropic-version` は通常、初期値のままで使えます。

## 使い方

原文を入力して「翻訳」(Ctrl+Enter)を押します。Ctrl+N で新しい翻訳を始めます。

### @ヒント

原文中に `@` で始まるヒントを書くと、翻訳対象から取り除かれ、指示として使われます。取り除かれる内容は入力欄の下に表示されます。

| 書き方                             | 例                                              |
| ---------------------------------- | ----------------------------------------------- |
| 括弧                               | `@(to my boss)`、`@（上司向け）`、`@「丁寧に」` |
| 括弧なし(日本語など、次の空白まで) | `@仕事のメールで`                               |
| `@` をそのまま残す                 | `@@仕事`                                        |

`@` は行頭か空白の直後にある場合だけヒントになります。全角の `＠` も使えます。`@john` のような半角英数字だけの語やメールアドレスはそのまま残ります。

### 別訳

訳文の単語をクリックするか、範囲をドラッグして選ぶと、別の表現が表示されます。キーボードでは Shift+矢印キーで選んで Enter を押します。候補を選ぶとその場で差し替わります。「前後も自然に整える」を有効にすると、差し替えた後に前後の文を調整します。差し替えや調整は「元に戻す」で 1 段階戻せます。

### 用語集

原文の語句と訳語の組を登録すると、原文にその語句がある翻訳で使われます。別訳の画面の「訳語を学習」からも登録できます。原文の言語を判定できない場合、用語集は適用されません。

### 訳の比較

翻訳回数を 2 回以上にすると、同じ文章を繰り返し翻訳します。訳が異なる場合(または「常に統合する」が有効な場合)は、判定用の LLM が 1 つにまとめます。「訳の比較」で各候補と判断理由を確認できます。

N 回の翻訳には、おおよそ 1 回の N 倍の料金と、まとめるための判定用 LLM の呼び出し 1 回分がかかります。

## API キーと保存データ

### 送信先

| 操作                       | 送信先                 | 送る内容                                               |
| -------------------------- | ---------------------- | ------------------------------------------------------ |
| 翻訳                       | 翻訳に使うプロバイダー | 原文、ヒント、文脈、文体、該当する用語                 |
| 戻し訳                     | 翻訳に使うプロバイダー | 訳文                                                   |
| 訳の統合、別訳、訳文の調整 | 判定・別訳に使う LLM   | 原文、訳文または候補、ヒント、文脈、文体、該当する用語 |
| 更新の確認とダウンロード   | GitHub                 | 通常の HTTP リクエスト                                 |

起動時の更新確認は初期状態で有効です。「設定」の「アプリについて」で無効にできます。それ以外の送信先はありません。

### 保存場所

設定、用語集、履歴は `%APPDATA%\org.hrkt.koto-translate` に `settings.json`、`glossary.json`、`history.json` として保存されます。履歴には原文と訳文が含まれます。

API キーは Windows の資格情報マネージャーに保存します。利用できない場合は、同じフォルダーの `secrets.json` に暗号化せず保存します。保存先は設定画面に表示されます。保存したキーが画面に再表示されることはありません。

言語の選択など画面の状態は WebView の保存領域に置かれます。

## アップデート

「設定」の「アプリについて」から最新版を確認し、インストーラーをダウンロードして実行できます。ダウンロードしたファイルは SHA-256 を検証し、一致しない場合は実行しません。単体の実行ファイルから更新した場合も、インストーラー版がインストールされます。

SHA-256 の検証はダウンロードの破損や差し替えを検出するもので、署名による配布者の確認ではありません。tauri-plugin-updater による署名の検証は後から追加できます。

### 自動リリース

`main` への push のたびに GitHub Actions が Windows 版をビルドし、`build-<コミットの先頭 7 文字>` という Release を作成します。Release にはインストーラー、実行ファイル、`latest.json`(バージョン、コミット、各ファイルの SHA-256)が含まれます。`v` で始まるタグの push では、そのタグ名で Release を作成します。同じリポジトリの Pull Request では、Windows 版をビルドして `pr-<番号>` というプレリリースを作成し、Pull Request に push があるたびに成果物と対象コミットを更新します。プレリリースはアプリの更新確認の対象になりません。

## 開発

### 必要なもの

- Node.js 24
- pnpm(`package.json` の `packageManager` を参照)
- Rust stable
- アプリの起動とビルドには Windows、Microsoft C++ Build Tools、WebView2

### コマンド

```sh
pnpm install --frozen-lockfile
pnpm tauri dev
pnpm tauri build
```

`pnpm dev` は画面だけをブラウザーで起動し、モックのデータで動作します(`http://localhost:1430`)。`?state=result`、`?view=settings&section=about`、`?theme=dark` などの URL パラメーターで表示状態を切り替えられます。

検査とテスト:

```sh
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
cargo fmt --all --check
cargo test -p koto-core
cargo clippy --all-targets --workspace -- -D warnings
```

### 構成

| パス          | 内容                                             |
| ------------- | ------------------------------------------------ |
| `crates/core` | 翻訳、プロバイダー、用語集、履歴、更新確認(Rust) |
| `src-tauri`   | Tauri のコマンドと OS 連携                       |
| `ui`          | 画面(React、TypeScript、Tailwind CSS、shadcn/ui) |
| `scripts`     | リリース情報の生成                               |

## ライセンス

本アプリは [Apache License 2.0](LICENSE) で配布します。

同梱フォントの IBM Plex Sans JP は SIL Open Font License 1.1 です。全文は [ui/public/licenses/OFL-IBM-Plex-Sans-JP.txt](ui/public/licenses/OFL-IBM-Plex-Sans-JP.txt) にあり、アプリの「アプリについて」からも表示できます。
