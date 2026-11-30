# Installing This Project — Instructions for an AI Assistant

**Who this file is for:** an AI assistant (Claude, Muse, or a similar agent)
that a user has asked to install this Oura health report project for them.
Follow the phases in order. Steps marked **ASK THE USER** require the user's
own hands or decision — pause there and let them do that part. Everything
else, do yourself.

**What you are installing** (two deliverables, either or both):

1. **The HTML report generator** (`generate_report.py`) — plain Python.
   Works with any assistant on any machine.
2. **The installable app** (the `app/` folder) — a Muse web app
   (TypeScript Space). Building it requires Muse. If you are an assistant
   without Muse app support (for example Claude), you can still complete
   Phases 1–3 and the HTML path in Phase 5; tell the user the app build
   itself needs Muse.

## Ground rules (do not skip)

- **The user's health data is private.** Their Oura CSVs, generated
  reports, screenshots, and any real `seed-data.ts` must never be
  committed, pushed, uploaded, or pasted anywhere. Show a generated report
  only to the user it belongs to.
- **Secrets never travel in chat or files.** The Oura client secret goes
  directly into the platform's secure credential storage (or the user's
  password manager). If the user pastes a secret into chat by mistake,
  tell them to rotate it and use secure entry instead.
- **Each user registers their own Oura developer application.** Never
  reuse someone else's client ID/secret, and never share the user's.
- **This repo's copy of `app/server/src/seed-data.ts` is sample data with
  invented numbers.** A real user's seed lives only in their local app
  build — never in the repo.
- If a step fails twice, stop and report what happened instead of
  improvising around security or privacy rules.

## Phase 1 — Create the user's Oura developer account and API application

Oura access is OAuth2 only. Personal Access Tokens were deprecated in
December 2025 and no longer work, so a registered application is required.

1. **ASK THE USER** to sign in at <https://cloud.ouraring.com> with the
   same Oura account that their ring uses. (If they have no Oura account
   yet, they create one in the Oura phone app first — the developer
   account is the same account, there is no separate signup.)
2. **ASK THE USER** to open **My Applications**:
   <https://cloud.ouraring.com/oauth/applications> and choose
   **Create New Application**.
3. Fill in the form:
   - **Name:** anything recognizable, e.g. `My Health Report`.
   - **Description / website:** optional.
   - **Redirect URI:** for Muse, exactly
     `https://agent.meta.ai/api/hatch/oauth/callback`
     — character for character, no trailing slash. On another platform,
     use the callback URL that platform gives you for custom OAuth
     connectors.
4. Submit. The application page now shows a **Client ID** and a
   **Client Secret**.
5. **ASK THE USER** to put the Client Secret into secure credential
   storage right away (the platform's secure entry form, or their
   password manager). The Client ID is not a secret, but treat the pair
   as one credential set.

> Troubleshooting: if authorization later fails with a plain
> `400 invalid_request` before any consent screen, the usual causes are a
> mistyped redirect URI, or authorizing against the legacy host. New
> applications must use the authorize host in Phase 2.

## Phase 2 — Connect Oura (OAuth2)

Create a custom connector / OAuth connection for Oura with exactly these
parameters:

| Setting | Value |
| --- | --- |
| Provider name | `oura` (Muse connector name: `custom.oura`) |
| Flow | OAuth2 authorization code |
| Authorization URL | `https://developer.ouraring.com/authorize` |
| Token URL | `https://api.ouraring.com/oauth/token` |
| Client authentication | `client_secret_post` |
| Scopes | `daily heartrate spo2` |
| API host | `api.ouraring.com` |

**ASK THE USER** to complete the consent screen with their own Oura
account. Verify the connection with a harmless read (for example the
`personal_info` endpoint); an empty profile is normal with these scopes.

## Phase 3 — Get the code

```bash
git clone https://github.com/firebird1919/oura-health-report-generator.git
cd oura-health-report-generator
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

(Or work in the user's own fork of the repo.)

## Phase 4 — Build the app (Muse only)

Follow [`app/INSTALL.md`](app/INSTALL.md) **verbatim**: build the app from
the `app/` folder exactly as shipped (name **Oura Health Report**, slug
`oura-health-report`), private to the user's account. Do not redesign the
UI or restructure the code — every install should look and behave
identically.

## Phase 5 — Pull the user's data and create the first report

1. Pull from the API into a **private folder outside the repo**:

   ```bash
   python3 build_csvs.py --timezone <user's IANA timezone, e.g. Asia/Taipei> \
       --output-dir <private dir>/input
   ```

   The default window is the last 14 days; `--days 60` pulls more.
   (Passing the timezone matters: the script encodes the UTC offset
   correctly for `+` offsets. If a long heart-rate pull fails, retry
   heart rate over a shorter window — never let a failed pull overwrite
   good data with an empty file.)
   No API access? A CSV export from the user's Oura Membership Hub works
   too — point the generator at that folder instead.
2. Generate the HTML report:

   ```bash
   python3 generate_report.py --input-dir <private dir>/input \
       --output-html <private dir>/report.html
   ```

3. Seed the app: convert the report into the payload shape defined in
   `app/server/src/report-schema.ts` (the sample seed shows the exact
   shape), then call the app's `seedSnapshot` action (first install) or
   `addSnapshot` (later refreshes; same-window snapshots are replaced).
   Payloads are large — if the app offers a file-based import action,
   prefer it over pasting the JSON through chat.
4. Verify: `listSnapshots` shows a snapshot with today's date as its
   generated label, and the app opens on the Summary tab with the user's
   latest report.

## Phase 6 — Before you commit or push anything

- Run `git status` and read every file you are about to send.
- The repo `.gitignore` blocks `*.csv`, `*.html`, and `report_assets/` —
  never remove those rules.
- The repo copy of `seed-data.ts` must still contain only the invented
  sample data.
- Report bugs with **synthetic data only** (`tests/make_synthetic.py`
  generates some). Never attach a real report or CSV to an issue or PR.

## Phase 7 — Removing access (if the user asks)

1. Revoke the application / authorized access in the user's Oura account
   at <https://cloud.ouraring.com>.
2. Delete the `custom.oura` connector (this discards the stored
   credentials).
3. Delete the app (this deletes its stored snapshots).
4. Delete local CSVs and generated reports from the private folder.

---

## 繁體中文簡要說明（給使用者）

這份文件是寫給 AI 助理（Claude、Muse 等）看的安裝手冊，讓助理能一步步
幫你完成安裝。你需要親自做的只有兩件事：

1. **建立 Oura 開發者應用程式**：用你的 Oura 帳號登入
   <https://cloud.ouraring.com>，到 **My Applications**
   （<https://cloud.ouraring.com/oauth/applications>）選擇
   **Create New Application**；Redirect URI 在 Muse 必須正確填寫
   `https://agent.meta.ai/api/hatch/oauth/callback`。建立後會得到
   Client ID 與 Client Secret — Secret 請直接存入密碼管理器或平台的
   安全憑證儲存，**不要貼到聊天室、截圖或任何檔案裡**。
2. **在授權畫面用你自己的 Oura 帳號同意連接**（scopes：
   `daily heartrate spo2`）。

其餘步驟（下載程式碼、建立 App、拉取資料、產生第一份報告）助理會照
本文件與 [`app/INSTALL.md`](app/INSTALL.md) 完成。安全原則：你的健康
資料只留在你自己的帳號與裝置上；repo 裡的 `seed-data.ts` 永遠只能是
範例假資料；你的 CSV、報告與截圖絕不 commit 或 push 到任何地方。
