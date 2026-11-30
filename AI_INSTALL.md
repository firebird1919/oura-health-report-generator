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
   (TypeScript Space). Building it as-is requires Muse. If you are
   **Claude**, follow **Phase 4B** instead: the same report can be
   installed as a Claude Artifact. Other assistants without app support
   can still complete Phases 1–3 and the HTML path in Phase 5.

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
- **No third-party aggregators.** Do not route the user's Oura data
  through a hosted middleman service — for example AthleteData, freddy,
  or any hosted MCP connector that signs the user in through *its own*
  Oura app and stores/serves their health data from its servers. That
  trades away the privacy this project is built on (and usually adds a
  subscription fee). The connection must be **direct**: the user's own
  application against `api.ouraring.com`, or a self-hosted MCP server on
  the user's own machine using their own application (Phase 4C). If your
  environment cannot do that, say so and use the Phase 4B file-upload
  path — never substitute an aggregator silently.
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

## Phase 4B — If you are Claude: install as a Claude Artifact

Claude cannot build the Muse app in `app/`, hold the user's Oura OAuth
credentials, or call the Oura API — but Claude Artifacts can host the
same report as a single self-contained page. Build that instead.
(Exception: if you are running in a persistent environment such as
Claude Code, you *can* hold credentials and call the API — follow
Phase 4C for the data connection and daily updates, and use this phase
only for the display layer.)

1. **Get the user's data as a file.** Ask the user to produce a snapshot
   payload JSON locally (Phases 3 and 5: `build_csvs.py`, then the
   report/payload build) and upload that file — or upload the CSV folder
   from an Oura Membership Hub export. Never ask the user to paste a
   client secret or access token into the chat; Claude has nowhere safe
   to keep one.
2. **Shape the data.** The payload must match
   `app/server/src/report-schema.ts`; the sample seed in
   `app/server/src/seed-data.ts` shows the exact shape. If the user
   uploaded CSVs, compute the same sections the generator computes
   (14-day report sections, comparison, bands, charts, recommendations,
   resilience estimate, `periodViews`, `dailySeries`) and tell the user
   plainly, in your reply, that you computed them. The invented sample
   numbers must never survive into the user's artifact.
3. **Build one self-contained Artifact** (single HTML file; React and
   Tailwind from CDN are fine) mirroring the app's UI:
   - Tabs in order: **Summary → Resilience → Comparison → Trends →
     Notes → Actions**, opening on Summary (score rings, vitals with
     risk dots, Needs Attention, Stress & Recovery card, top-2 actions).
   - **Period dropdowns** (Latest / All data / Week N) on Summary,
     Comparison, Trends, and Resilience, driven by the payload's
     `periodViews` and `resilience.dailySeries`.
   - **Notes tab language toggle**: 繁體中文 / English.
   - Embed the payload as a JavaScript constant in the artifact. Keep a
     history strip so several dated snapshots can be embedded and
     switched between.
   - End the Actions tab with the full disclaimer text from
     `DISCLAIMER.md`.
4. **Privacy warnings you must give the user:**
   - The artifact and everything uploaded to build it live in the user's
     Claude account — unlike the Muse install, the data leaves the
     user's own devices/accounts. If that matters to them, they should
     use a personal (not shared or team) workspace, or choose the Muse
     install or the local HTML report instead.
   - **Never publish or share the artifact.** Claude Artifacts are
     private until shared, and this one contains the user's health
     report. Do not create a public link, and remind the user not to.
   - There is **no live connection and no automatic refresh**: updating
     means the user brings a new snapshot file and you edit the
     artifact's embedded data.
5. **Verify before you finish:** the artifact renders, Summary opens by
   default, the Period dropdowns actually switch values, the Notes
   toggle switches languages, and no sample/placeholder numbers remain.

## Phase 4C — Persistent Claude (e.g. Claude Code): direct read + daily update

If you run in a persistent environment — Claude Code on the user's own
machine, or a server the user controls — do not settle for file uploads
or an aggregator. Read the data the direct way, the same way the
reference Muse install does:

**The read path**

1. The user's **own** Oura developer application (Phase 1) and the
   Phase 2 OAuth2 parameters — nothing else. No third-party account, no
   middleman server, no aggregator subscription.
2. Store the client secret and the OAuth refresh token in local secure
   storage on the user's machine (OS keychain, or a secrets file outside
   every repo with owner-only permissions). Never in the repo, never in
   chat.
3. Call `api.ouraring.com` directly — either with this repo's
   `build_csvs.py`, or through a **self-hosted** Oura MCP server running
   on the user's machine and configured with the user's own client
   ID/secret. (An active Oura Membership is required for API access on
   Gen3+ rings.)
4. Keep a local archive folder of CSVs outside the repo. Pulls merge
   into it by day (heart rate by timestamp); the archive only grows —
   never truncate it, and never let a failed or empty pull overwrite
   good data.

**The daily update task**

Create a scheduled task (Claude Code scheduled task, or the OS
scheduler — cron / launchd / Task Scheduler) that runs **once a day at
about 00:00 in the user's timezone** and does, quietly:

1. Pull the last 60 days from the Oura API into a staging folder.
2. Merge staging into the local archive (rule 4 above).
3. Regenerate the HTML report from the archive.
4. Rebuild the snapshot payload from the archive (14-day report
   sections, resilience estimate, full-archive `dailySeries`,
   `periodViews`, and the Traditional Chinese insight lines), and update
   the deliverable: the local app/artifact data, or the embedded data of
   the Phase 4B artifact at the user's next session if the artifact
   lives in claude.ai where a background task cannot edit it.
5. Verify the newest snapshot's generated label is today's date.
6. On success, finish silently — the fresh report in the morning is the
   result. If the connection fails (e.g. a 401), leave the existing
   report and data untouched, retry at most once, and note the failure
   briefly, with no health values.

**Honest limit:** claude.ai chat and Artifacts alone cannot hold OAuth
credentials or run background jobs. Daily automation needs the
persistent environment above, on a machine that is on at the scheduled
time. If that is unavailable, tell the user and fall back to Phase 4B
manual refreshes — do not reach for a hosted aggregator to fake it.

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

補充：如果你用的是 **Claude**，它無法建立 Muse 的 App，但可以照本
文件的 **Phase 4B** 把同一份報告做成 Claude Artifact（資料內嵌在
Artifact 裡、由你上傳快照檔案更新）。注意 Artifact 與上傳的檔案會存
在你的 Claude 帳號中，且該 Artifact 含有你的健康報告，**切勿公開或
分享連結**。
