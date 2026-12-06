# Changelog

All notable changes to this project follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and use [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.5.9] – 2026-12-06

### Changed
- **Moved out of the way of ChatGPT's own top-right buttons.** The banner used
  to sit at `top: 12; right: 12` and overlapped «Персонализация», the account
  icon and the chat's Share button. It now sits at `right: 200`, which keeps
  it clear of the top-right menu on any viewport ≥ 1280 px wide. Logic
  unchanged; purely a CSS position tweak.

## [0.5.8] – 2026-12-05

### Fixed
- **The log no longer suggests a switch that did not happen.** v0.5.7 logged
  the conversation's `default_model_slug` as `project_default`. That field is
  ChatGPT's default for the *next* message (here `gpt-6-2-thinking`, the
  "Latest" model), not a model that answered, and it was read as "5.6 planned,
  then 6.2 did the work" — while all 25 assistant messages of that turn
  carried `model_slug: gpt-5-6-thinking`. The field is dropped, also from old
  log entries when they are read or copied. Who answered is `models_in_turn`.
- **`actual_effort: null` read as "effort lost".** ChatGPT does not always
  record `thinking_effort` on the answer (a Project chat with connectors had it
  on none of its 25 messages; temporary chats carry it). The log now says
  `"not recorded by ChatGPT"`, the effort is taken from any message of the
  turn, and the banner shows the effort the message was sent with, marked
  `(as sent)`.

### Added
- `thought_seconds` in the log and `thought 9m32s` in the banner: reasoning
  time of the turn (`reasoning_end_time − reasoning_start_time` from the
  answer's metadata).

## [0.5.7] – 2026-12-04

### Fixed
- **"Requested" showed the wrong model and the log stayed empty.** The script
  treated `POST /backend-api/f/conversation/prepare` as a send. ChatGPT fires
  `prepare` on every composer change (preset, Web search toggle) and again
  ~3 s after each real send to pre-warm the next turn, so "requested" was
  whatever the composer held at that moment and the polls ran against the
  wrong time window. The real send is `POST /backend-api/f/conversation`;
  v0.5.7 reads `model` / `thinking_effort` from it.
- **"Actual" is read for this exact message.** The request's
  `messages[0].id` is the user message id in the conversation mapping. When
  the reply stream ends the script fetches the conversation once and reads
  `model_slug` / `thinking_effort` of the assistant messages below that id:
  no time windows, no 15-minute polling, one or two requests per send.
- **Preset left the effort at Medium in some chats.** It moved the first
  `[role=slider]` of the page, and answers with interactive widgets carry
  sliders of their own (seen: two widget sliders at 80/80 and 15/100). The
  effort slider is now taken from the picker's own menu (`aria-controls`),
  set with `End`, and the result is verified (radio checked, slider at max,
  `data-selected-reasoning-effort`).
- **Saved target name** carried the radio subtitle
  (`GPT-5.6Будет недоступна с 23 декабря`); it is cleaned and migrated.
- **Workspace header:** the account id is `session.account.id`; the old path
  never sent `ChatGPT-Account-Id`.

### Added
- **Send-time check:** the banner turns amber right after a send that went
  out with a model or effort other than the target
  (`⚠ model gpt-6-2-thinking is not GPT-5.6; effort default is not max`).
- **Picker reset warning:** ChatGPT resets the picker to "Последняя"
  (Latest) / Medium on every new chat and reload; the banner turns amber
  before you send.
- Every send is logged, also unconfirmed ones, with requested and actual
  effort, the picker label at send time and `on_target`.
- Amber `warn` state; `__slugMonState()` console helper.

## [0.5.6] – 2026-12-04

### Changed
- **`POLL_INTERVAL_MS` 5 s → 30 s.** GPT-6.2 Thinking answers in 30–120 s
  anyway, so polling every 5 s was burning requests for nothing. At 30 s
  the total poll window is 30 tries × 30 s = **15 minutes**, which
  comfortably covers even the longest thinking sessions, and the
  request rate is 6× lower — much less likely to trip ChatGPT's 429
  throttle we had to add exponential backoff for in v0.5.5.
- First poll still fires **2.5 s after send** (that catches fast
  non-thinking replies); only the retry cadence changed.

## [0.5.5] – 2026-12-04

### Fixed
- **`poll err: backend 429` killed polling on the first rate-limit hit.**
  Now on 429 the banner shows `⏳ Rate limit, backing off Ns` and keeps
  trying with **exponential backoff** (5 s base + 2 s per try, capped at
  20 s). Only after all `MAX_POLLS` attempts come back 429 does it give
  up — and it says the throttle is ChatGPT-side, not ours.
- **Session token was re-fetched on every poll** — 30 extra GETs to
  `/api/auth/session` per message, 60 requests / 90 s total. That tripled
  the chance of tripping ChatGPT's abuse protection. Now **cached for 10
  minutes**; dropped automatically on `401`/`403` so the next send pulls
  a fresh token.
- **`POLL_INTERVAL_MS` raised 3 s → 5 s** for the non-429 path too.
  GPT-6.2 Thinking rarely answers in under 30 s anyway, and the gentler
  cadence is far less likely to trip the abuse filter.
- **On `401`/`403`** the cached session is dropped and the error is
  explicit: `auth 401 (session refresh needed)` — no silent indefinite
  retries with a dead token.

## [0.5.4] – 2026-12-04

### Added
- **User-configurable target model** via a new **⚙️ button** in the banner.
  One click opens ChatGPT's own model picker, reads every radio text
  (exactly what you see in the UI: `GPT-5.6 Thinking`, `GPT-6.2 Thinking`,
  `GPT-6.2 Astra`, etc.), closes the picker, and shows the list inside the
  banner. Clicking a row saves it as the target under
  `localStorage["__slug_monitor_target"]`. The preset and the `Ctrl+Alt+M`
  hotkey use it from now on; survives tab reload.
- **Fallback:** if nothing was ever picked, target defaults to `GPT-5.6`.
- **Matching** is exact-first (`txt === target`), then substring
  (`txt.includes(target)`), so a saved short name like `GPT-5.6` still
  matches `GPT-5.6 Thinking` if the wording in the picker changes slightly.
- **Max effort** keeps coming from the slider's `aria-valuemax` — so it is
  automatically **High** (3) on standard ChatGPT and **Extra high** (4+)
  on Business / Enterprise plans. No code change needed when switching
  workspaces.
- F12 Console helpers: `__slugMonTarget()` (read current target),
  `__slugMonSetTarget(name)` (set it).

## [0.5.3] – 2026-12-04

### Added
- **Rolling log** of the last 50 replies, kept in `localStorage` under
  `__slug_monitor_log`. Every confirmed fresh assistant pushes an entry
  of the form:
  ```json
  { "t": "2026-12-04T10:52:11.321Z",
    "convo": "abc123-...",
    "requested": "gpt-5-6-thinking",
    "actual": "gpt-6-2-thinking",
    "resolved": "gpt-6-2-thinking",
    "match": false,
    "project_default": "gpt-6-2-thinking" }
  ```
  The log survives tab reload; it is cleared only on explicit request.
- **Copy button (📋)** next to the brain icon in the banner. One click
  copies the entire log as pretty-printed JSON to the clipboard, ready
  to paste into a chat or a report.
- **F12 Console helpers** (call from DevTools):
  ```js
  __slugMonLog()         // return the log as a JS array
  __slugMonLogCopy()     // copy the log to clipboard, returns { ok, n }
  __slugMonLogClear()    // wipe the log
  ```
- Each saved entry also prints `[slug-mon] log + <slug> (N/50)` to the
  console, so you can watch the log grow in real time.

## [0.5.2] – 2026-12-04

### Fixed
- Preset switched to **GPT-6.2** instead of the requested **GPT-5.6**.
  v0.5.1 broadened `PRESET.modelRegex` to an OR of five patterns
  (`GPT-6.2 Thinking | GPT-6 Thinking | GPT-5.6 Thinking | GPT-6.2 | GPT-5.6`)
  and `findRadioByText` returned the FIRST radio matching that OR in DOM
  order. In ChatGPT's picker GPT-6.2 appears before GPT-5.6, so the preset
  always landed on GPT-6.2. Reverted to the strict `/GPT-5\.6/` regex (same
  as v0.5.0): the preset now locks GPT-5.6 only, as the Model Lock feature
  was originally designed for.

### Added
- Diagnostic in the F12 console: every time the preset applies, all
  available model names are logged under `[slug-mon] picker models:`,
  and if the target model is not in the picker, the banner shows
  `❌ Model not in picker` + the first 3 names available, instead of
  silently skipping the radio click and reporting `✓ Applied`.

## [0.5.1] – 2026-12-04

### Fixed
- `⏳ No response` banner after 20 s even when the reply did arrive.
  Thinking models (GPT-6.2 Thinking, released 2026-11-17) can take
  60-120 s to finish, so the old 10 × 2 s = 20 s window was too short.
  Poll window raised to 30 × 3 s = **90 s**, with a live progress
  counter `(N/30, X.Xs)` in the banner so you can see it is still
  working, not stalled.
- `default: gpt-6-2-thinking` was `body.default_model_slug` — the
  chat's **default** model, not the model that answered. Renamed to
  **Project default:** everywhere so the field no longer looks like
  the result line.

### Changed
- Stale-result fallback: if no fresh assistant appears within 90 s but
  an older one exists for this conversation, the banner shows it as
  `⚠ Stale (last known)` with its slug, instead of giving up blank.
- Diagnostic lines when nothing was found: mapping size, message
  count, assistant count — so you can see WHY the check could not
  confirm. Full mapping is dumped to console as `[slug-mon] no asst`.
- `PRESET.modelRegex` updated for the GPT-6.2 era: matches
  `GPT-6.2 Thinking` / `GPT-6 Thinking` / `GPT-5.6 Thinking` /
  `GPT-6.2` / `GPT-5.6`, so the preset still works whichever name
  your account's picker shows.

## [0.5.0] – 2026-12-03

### Added
- Brain icon (inline line-art SVG, Lucide-style) replaces the padlock emoji
  on the trigger button. Inherits theme color via `stroke="currentColor"`.
- Userscript metadata: `@homepageURL`, `@supportURL`, `@updateURL`,
  `@downloadURL`, `@license`.
- Multi-language `@name` and `@description` entries (`:ru`, `:zh`) for
  Tampermonkey listing.
- Published source repository:
  <https://github.com/igorsaevets/chatgpt-slug-monitor>
- Three README files: English (main), Russian, Chinese.

### Changed
- Success state no longer fills the banner background with green.
  It draws a **dashed green outline** (`border: 2px dashed rgba(34,197,94,.95)`)
  instead. Non-intrusive visual confirmation per user request
  («не заливай, сделай пунктирную контурную линию»).
- Base border width increased from 1px to 2px so the dashed success outline
  does not cause a 1px size jolt when the state changes.
- Banner transition now also animates `border-color` (for a smoother
  fade between states).
- User-facing banner text switched to English (`Click brain icon or Ctrl+Alt+M`,
  `Applying...`, `✓ Match`, `❌ SUBSTITUTED`, `Picker:`, `Search:`).
- ARIA-label selectors now accept both Russian (`Выбрать модель ChatGPT`,
  `Добавить файлы и другое`, `Поиск в сети`) and English (`Select ChatGPT model`,
  `Add photos & files` / `Add files and more`, `Web search`) labels, so the
  script works on both locale UIs.
- Banner element id is now `__slug_monitor_banner_v5` (was `_v4`) so v0.5.0
  cleanly replaces an older banner without DOM collision.

## [0.4.1] – 2026-12-02

### Changed
- `@run-at document-start` (was `document-idle`): the hotkey listener now
  registers BEFORE any ChatGPT script runs.
- Hotkey handler moved from `document` + bubble phase to `window` + capture
  phase with `stopImmediatePropagation()`, which bypasses ChatGPT's own
  `keydown` listeners that previously swallowed `Ctrl+Alt+M`.
- Compact banner design: trigger button always visible; content revealed on
  hover or after a status update. Opacity 0.45 collapsed → 1 on hover.
- `backdrop-filter: blur(12px)` for a frosted-glass translucent look that
  doesn't occlude the underlying page.
- Theme detection now reads `html[data-theme="dark"]` (which current ChatGPT
  uses) with fallback to `html.dark` and `@media (prefers-color-scheme)`.
- Status cue switched from text-only to `data-state` attribute driving
  background colour (`ok`, `err`, `wait`).

### Fixed
- Chrome bug where `transition: width` on a fixed-position element doesn't
  apply (the computed width stays at the minimum regardless of the inline
  value). Swapped width transitions for `display: none` / `display: block`
  on the content area, which works reliably.

## [0.3] – initial baseline

### Added
- Fetch hook on `/backend-api/f/conversation/prepare` captures the requested
  model, reasoning effort, and tool hints.
- Poll `/backend-api/conversation/<convoId>` 2.5 s after each send to read
  the actual `message.metadata.model_slug` and `resolved_model_slug`.
- Manual preset: pick GPT-5.6, move slider to max, enable web search.
- Hotkey `Ctrl+Alt+M` on `document` in bubble phase (did not fire in current
  ChatGPT; fixed in v0.4.1).
