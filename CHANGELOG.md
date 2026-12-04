# Changelog

All notable changes to this project follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and use [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
