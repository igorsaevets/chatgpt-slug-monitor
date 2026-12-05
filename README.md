# ChatGPT Slug Monitor + Model Lock

> Catch ChatGPT silently swapping your paid model for a cheaper one. See the
> real `model_slug` after every reply. One click or `Ctrl+Alt+M` restores your
> preset (5.6 / High / Web search).

[![Version](https://img.shields.io/badge/version-0.5.8-blue)](https://github.com/igorsaevets/chatgpt-slug-monitor/releases)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Tampermonkey](https://img.shields.io/badge/Tampermonkey-ready-00485b)](https://www.tampermonkey.net/)

**Languages:** English · [Русский](README.ru.md) · [中文](README.zh.md)

---

## The problem

You pay for ChatGPT Plus / Pro / Business and pick **GPT-5.6 with High reasoning
effort** in the picker. You expect every message in that chat to be answered by
exactly that model.

In practice OpenAI silently reroutes some conversations to a cheaper model
([community thread
#1324627](https://community.openai.com/t/ctrl-pop-up-is-a-bug-not-a-feature/1324627)
and many others). The UI keeps showing "5.6 High", but the backend returns
`"model_slug": "gpt-5-6-auto"` or a lower tier. You get a worse answer and
have no way of knowing without opening the browser dev tools and reading JSON.

Three concrete pain points:

1. **Silent downgrade.** You never see which model actually answered. The
   picker lies; only the backend response tells the truth.
2. **Picker reset.** Changing chats, clicking a link, reopening the tab — the
   picker drops back to the account default. You have to re-pick model, slider,
   and web search before every important question.
3. **No audit trail.** If you want to prove to a teammate that GPT was
   routed to a cheaper model mid-conversation, you need screenshots of DevTools.
   There is no built-in indicator.

## The solution

A single userscript (~40 KB, no dependencies) that does two things:

**1. Shows the truth.**
After every send, the script reads ChatGPT's own backend response and tells you:

- what you **requested** (`gpt-5-6-thinking` / high),
- what you **got** (`model_slug` from the assistant message metadata),
- whether they match (**✓ Match** — dashed green outline) or not (**❌ SUBSTITUTED** — red fill).

Collapsed, it's a 40 × 40 translucent chip in the top-right corner — barely
visible. On hover or after a send it expands to a small status panel.

**2. Restores your preset in one click.**
Click the brain icon or press `Ctrl+Alt+M` and the script:

- opens the model picker,
- selects **GPT-5.6**,
- moves the reasoning effort slider to **max (High)**,
- turns on **Web search**.

That's it. No tracking, no telemetry, no extra connections. Everything runs in
your browser against ChatGPT's own endpoints.

## Features

- **Compact translucent banner.** 40 × 40 px collapsed, ~200 × 170 expanded.
  Opacity 0.45 collapsed → 1 on hover. `backdrop-filter: blur(12px)` for a
  frosted-glass effect that doesn't occlude the page.
- **Theme-aware.** Auto-detects `html[data-theme="dark"]` /
  `html[data-theme="light"]` (current ChatGPT), falls back to `html.dark` and
  `prefers-color-scheme`. Looks right in both themes.
- **Brain icon trigger.** Inline line-art SVG (Lucide-style), no emoji, no
  external asset. Inherits the theme color.
- **Dashed green outline for success**, not a background fill. Non-intrusive
  visual confirmation.
- **Working hotkey.** `Ctrl+Alt+M` on the `window` object in capture phase with
  `stopImmediatePropagation()`, registered at `document-start` — fires BEFORE
  ChatGPT's own key handlers block it.
- **Model substitution detection.** Reads `message.metadata.model_slug` and
  `resolved_model_slug` from `/backend-api/conversation/<id>`.

## Install

### Tampermonkey (recommended, 2 clicks)

1. Install [Tampermonkey](https://www.tampermonkey.net/) for your browser
   (Chrome / Firefox / Edge / Safari / Opera).
2. In Chrome 138+ you must also enable **Allow user scripts**:
   right-click the Tampermonkey icon → Manage Extension → toggle on
   ([Tampermonkey FAQ Q209](https://www.tampermonkey.net/faq.php?locale=en&q=Q209)).
3. Open the install URL:
   [chatgpt-slug-monitor.user.js](https://raw.githubusercontent.com/igorsaevets/chatgpt-slug-monitor/main/chatgpt-slug-monitor.user.js)
4. Tampermonkey shows the install dialog → **Install**.
5. Open `chatgpt.com` — a small translucent brain icon appears top-right.

Auto-update is wired via `@updateURL` / `@downloadURL` to the GitHub raw URL
(Tampermonkey checks at most once per day).

### Yandex.Browser (needs Tampermonkey Legacy MV2)

Yandex has no "Allow user scripts" toggle, so Tampermonkey MV3 installs
scripts but never runs them ([Tampermonkey
#2128](https://github.com/Tampermonkey/tampermonkey/issues/2128)).

Install **Tampermonkey Legacy (MV2)** instead:
<https://chrome.google.com/webstore/detail/tampermonkey-legacy/gcalenpjmijncebpfijmoaglllgpjagf>

Then follow the same install URL as above.

### Manual

1. Copy the raw contents of `chatgpt-slug-monitor.user.js`.
2. Tampermonkey Dashboard → **+** → paste → **Ctrl+S**.

## Usage

- **After every send:** the chip lights up for 4.5 s with the result
  (dashed green outline = `model_slug` matched; red fill = substituted;
  blue fill = waiting).
- **Click the brain icon:** applies the preset (5.6 / High / Web search).
- **`Ctrl+Alt+M`:** same as the click, from the keyboard.
- **Hover the chip:** expands the panel and holds it open while hovered.
- **DevTools → Console:** every action logs under `[slug-mon]`.

## How it works

1. **`document-start` boot.** The script registers on `window.keydown` with
   `{capture: true}` **before** any ChatGPT script runs, so the hotkey beats
   ChatGPT's own handlers.
2. **Fetch hook.** Wraps `window.fetch`. When the browser POSTs the real
   send, `/backend-api/f/conversation`, the script records `model`,
   `thinking_effort` and the new message id. (`/f/conversation/prepare` is a
   pre-warm ChatGPT fires on every composer change; it is ignored.)
3. **Answer check.** When the reply stream ends, it fetches
   `/backend-api/conversation/<convoId>` once with the user's session token
   (same credentials the page uses) and reads `metadata.model_slug` /
   `thinking_effort` of the assistant messages below that message id.
4. **Compare.** Match → dashed green outline. Mismatch → red fill + both slugs.
5. **Preset.** The preset function clicks the picker, picks the model radio by
   text, keyboard-arrows the effort slider to `aria-valuemax`, closes the
   picker, and clicks the "Web search" chip.

No remote calls, no third-party domains: only ChatGPT's own endpoints.

## Privacy

- No telemetry, no analytics, no external hosts contacted.
- No cookies read or written. `localStorage` keeps only the target model,
  the learned max effort and latest model name, and the log of the last 50
  sends (`__slug_monitor_*` keys); `__slugMonLogClear()` wipes the log.
- Source is MIT-licensed; audit the ~800 lines yourself.

## Compatibility

| Browser | Status |
|---|---|
| Chrome 138+ with Tampermonkey (MV3) + "Allow user scripts" ON | ✅ Tested |
| Firefox with Tampermonkey / Violentmonkey | ✅ Expected (standard APIs) |
| Edge with Tampermonkey | ✅ Expected |
| Yandex.Browser | ⚠️ Needs Tampermonkey Legacy (MV2) |
| Safari | ⚠️ Untested (Tampermonkey Safari exists) |

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## License

MIT — see [LICENSE](LICENSE). Brain icon adapted from
[Lucide](https://lucide.dev/) (ISC).

## Contributing

Issues and PRs welcome:
<https://github.com/igorsaevets/chatgpt-slug-monitor/issues>

If OpenAI changes the backend route (`/backend-api/f/conversation/prepare`,
assistant message metadata shape, picker ARIA labels), the fix is usually a
one-line selector change.
