// ==UserScript==
// @name            ChatGPT Slug Monitor + Model Lock
// @name:ru         Монитор подмены модели ChatGPT + Локер
// @name:zh         ChatGPT 模型替换监控 + 锁定
// @namespace       https://github.com/igorsaevets/chatgpt-slug-monitor
// @version         0.5.6
// @description     Detects ChatGPT model_slug substitution per message. Compact translucent brain-icon banner + Ctrl+Alt+M hotkey to apply the preset (target model / max effort / Web search). Picks max effort automatically (High on standard plans, Extra high on Business). Target model is user-configurable from the picker. Rolling log of last 50 replies with one-click copy to clipboard.
// @description:ru  Показывает реальный model_slug после каждого ответа ChatGPT. Компактный полупрозрачный баннер с иконкой-мозгом + хоткей Ctrl+Alt+M для фиксации пресета (выбранная модель / максимум усилия / Поиск в сети). Усилие берётся на максимум автоматически (High на обычных тарифах, Extra high на Business). Выбор целевой модели — через ⚙️, список читается из пикера твоего аккаунта. История последних 50 ответов + копирование в буфер одним кликом.
// @description:zh  在每次发送后显示 ChatGPT 实际使用的 model_slug，检测模型替换。紧凑半透明大脑图标横幅 + Ctrl+Alt+M 热键一键锁定预设 (目标模型 / 最高推理 / 网络搜索)。推理强度自动取最大值 (标准套餐 High，Business Extra high)。通过 ⚙️ 可从账户选择器读取并选择目标模型。最近 50 条回复的历史记录，一键复制到剪贴板。
// @author          Igor Saevets
// @homepageURL     https://github.com/igorsaevets/chatgpt-slug-monitor
// @supportURL      https://github.com/igorsaevets/chatgpt-slug-monitor/issues
// @updateURL       https://raw.githubusercontent.com/igorsaevets/chatgpt-slug-monitor/main/chatgpt-slug-monitor.user.js
// @downloadURL     https://raw.githubusercontent.com/igorsaevets/chatgpt-slug-monitor/main/chatgpt-slug-monitor.user.js
// @license         MIT
// @match           https://chatgpt.com/*
// @match           https://chat.openai.com/*
// @run-at          document-start
// @grant           none
// ==/UserScript==

/*
Changelog (English, newest first):

v0.5.6 (2026-12-04)
  Changed:
    - POLL_INTERVAL_MS 5 s -> 30 s. GPT-6.2 Thinking answers in 30-120 s
      anyway, and polling every 5 s only burns requests for nothing.
      At 30 s the total window is 30 tries × 30 s = 15 minutes, which
      comfortably covers even the longest thinking sessions, and the
      request rate is 6× lower — much less chance of tripping the 429
      throttle we had to add exponential backoff for in v0.5.5.
    - First poll still fires 2.5 s after send (that catches fast
      non-thinking replies); only the retry cadence changed.

v0.5.5 (2026-12-04)
  Fixed:
    - "poll err: backend 429" killed the polling on the first rate-limit
      response. On a 429 the banner now shows "⏳ Rate limit, backing off
      Ns" and keeps trying with exponential backoff (5 s + 2 s per try,
      capped at 20 s). Only after all MAX_POLLS attempts are rate-limited
      does it give up — and it says the limit is ChatGPT-side, not ours.
    - Session token was re-fetched on EVERY poll (30 extra GETs to
      /api/auth/session per send, 60 req / 90 s total — tripled chances
      of hitting the API throttle). Now cached for 10 minutes; dropped
      on 401/403 so a fresh token is fetched on the next send.
    - POLL_INTERVAL_MS raised 3 s -> 5 s for the non-429 path too. GPT-6.2
      Thinking rarely answers in under 30 s anyway, and the gentler cadence
      is far less likely to trip ChatGPT's abuse protection.
    - On 401/403 the cached session is dropped and the error is explicit:
      "auth 401 (session refresh needed)" — no silent indefinite retries
      with a dead token.

v0.5.4 (2026-12-04)
  Added:
    - User-configurable TARGET MODEL via new ⚙️ button in the banner.
      One click opens ChatGPT's own model picker, reads every radio text
      (exactly what you see in the UI: "GPT-5.6 Thinking", "GPT-6.2 Thinking",
      "GPT-6.2 Astra", etc.), closes the picker, and shows them as a small
      list inside the banner. Pick one — it is saved under
      localStorage["__slug_monitor_target"] and used by the preset and
      hotkey from now on. Survives tab reload.
    - Fallback: if nothing was ever picked, target defaults to "GPT-5.6"
      (same behaviour as v0.5.2+).
    - Matching is exact-first (txt === target), then substring
      (txt.includes(target)), so a saved "GPT-5.6" still matches
      "GPT-5.6 Thinking" if the wording in the picker changes slightly.
    - Max effort is taken from the slider's aria-valuemax — automatically
      "High" (3) on standard ChatGPT and "Extra high" (4+) on Business /
      Enterprise, no code change needed when changing plans.

v0.5.3 (2026-12-04)
  Added:
    - Rolling log of the last 50 replies, kept in localStorage under
      "__slug_monitor_log". Every confirmed fresh assistant (isFresh)
      pushes an entry: { t, convo, requested, actual, resolved, match,
      project_default }. Survives tab reload; cleared only on explicit
      request.
    - Copy button (📋) next to the brain icon in the banner. One click
      copies the entire log as pretty-printed JSON to the clipboard,
      ready to paste into a report or chat.
    - F12 Console helpers (callable from DevTools):
        __slugMonLog()         // read log as JSON array
        __slugMonLogCopy()     // copy log to clipboard, returns status
        __slugMonLogClear()    // wipe the log
    - Each saved entry also prints "[slug-mon] log + <slug> (N/50)" to
      the console so you can see the log growing live.

v0.5.2 (2026-12-04)
  Fixed:
    - Preset switched to GPT-6.2 instead of the requested GPT-5.6.
      v0.5.1 modelRegex was an OR over 5 patterns, and findRadioByText
      returned the FIRST matching radio in DOM order, where GPT-6.2
      appears before GPT-5.6 in ChatGPT's picker. Reverted to the
      strict /GPT-5\.6/ regex (same as v0.5.0): the preset now locks
      GPT-5.6 only, as originally intended by the Model Lock feature.
  Added:
    - Diagnostic: on preset apply, all available model names in the
      picker are listed in the F12 console under "[slug-mon] picker
      models:". If the target (GPT-5.6) is not in the picker, the
      banner shows "❌ Model not in picker" + the available list head
      instead of silently skipping the radio click.

v0.5.1 (2026-12-04)
  Fixed:
    - "⏳ No response" after 20 s even when the reply arrived: thinking models
      (GPT-6.2 Thinking, GPT-6 Thinking) can take 60-120 s to finish. Poll
      window raised to 30 tries × 3 s = 90 s, with live progress "(N/30, X.Xs)"
      in the banner so you can see it is still working.
    - "default: gpt-6-2-thinking" was body.default_model_slug — the chat's
      DEFAULT model, not the model that answered. Renamed everywhere to
      "Project default:" so the field reads as context, not as the result.
  Changed:
    - Stale-result fallback: if a fresh assistant message is not found within
      90 s but an older one exists for this conversation, show its slug as
      "⚠ Stale (last known)" instead of giving up blank.
    - Diagnostic lines in the banner when nothing was found: mapping size,
      message count, assistant count — so you see WHY it could not confirm.
      Full mapping dumped to console as [slug-mon] no asst.
    - Preset modelRegex updated for the GPT-6.2 era (released 2026-11-17):
      matches "GPT-6.2 Thinking", "GPT-6 Thinking", "GPT-5.6 Thinking",
      "GPT-6.2", "GPT-5.6" — picks whichever is in your account's picker.

v0.5.0 (2026-12-03)
  Added:
    - Brain icon (inline line-art SVG, Lucide-style) replaces the padlock emoji trigger.
    - Metadata: @homepageURL, @supportURL, @updateURL, @downloadURL, @license, multi-lang
      @name:ru, @name:zh, @description:ru, @description:zh for Tampermonkey listing.
    - Published source: https://github.com/igorsaevets/chatgpt-slug-monitor
  Changed:
    - Success state no longer fills the banner with green. It draws a dashed green outline
      instead (border: 2px dashed), per request "не заливай, а сделай пунктирную линию".
    - Base border width is now 2px (was 1px) so the dashed success outline does not jolt
      the banner size when it appears.

v0.4.1 (2026-12-02)
  Changed:
    - @run-at document-start: hotkey listener registers BEFORE page scripts.
    - Hotkey: window + capture phase + stopImmediatePropagation (bypasses ChatGPT handlers).
    - Compact banner: trigger button always visible; content revealed on hover / after status.
    - Opacity 0.45 collapsed -> 1 on hover; backdrop-filter blur for see-through look.
    - Theme detection: html[data-theme="dark"] (current ChatGPT) + html.dark fallback + prefers-color-scheme.
    - Status cue via data-state attribute (ok / err / wait).
  Fixed:
    - Chrome bug where transition:width on fixed-position element doesn't apply:
      swapped width transitions for display:none/block on the content area.

v0.3 (previous baseline)
    - fetch hook on /backend-api/f/conversation/prepare captures model + effort + hints.
    - Poll /backend-api/conversation/<id> after each send to read actual model_slug.
    - Manual preset: pick GPT-5.6, slider max, enable web search.
    - Hotkey Ctrl+Alt+M (bubble phase; did not fire in current ChatGPT).
*/

(function () {
  'use strict';
  const VERSION = 'v0.5.6';
  const DBG = (...a) => console.log('[slug-mon]', ...a);
  DBG('loaded', VERSION, 'on', location.href);

  // ===== TARGET MODEL (user-configurable, persisted) =====
  const TARGET_KEY = '__slug_monitor_target';
  const TARGET_DEFAULT = 'GPT-5.6';
  function getTarget() {
    try { return localStorage.getItem(TARGET_KEY) || TARGET_DEFAULT; }
    catch { return TARGET_DEFAULT; }
  }
  function setTarget(name) {
    try { localStorage.setItem(TARGET_KEY, name); DBG('target set to:', name); }
    catch (e) { DBG('target save err', e); }
  }
  function matchTarget(radioTexts) {
    const target = getTarget();
    const exact = radioTexts.indexOf(target);
    if (exact !== -1) return exact;
    for (let i = 0; i < radioTexts.length; i++) {
      if (radioTexts[i].includes(target)) return i;
    }
    return -1;
  }
  window.__slugMonTarget = getTarget;
  window.__slugMonSetTarget = setTarget;

  // ===== ROLLING LOG =====
  const LOG_KEY = '__slug_monitor_log';
  const LOG_MAX = 50;
  function readLog() {
    try { return JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); }
    catch { return []; }
  }
  function pushLog(entry) {
    try {
      const log = readLog();
      log.push(entry);
      while (log.length > LOG_MAX) log.shift();
      localStorage.setItem(LOG_KEY, JSON.stringify(log));
      DBG('log +', entry.actual, '(' + log.length + '/' + LOG_MAX + ')');
    } catch (e) { DBG('log save err', e); }
  }
  async function copyLogToClipboard() {
    const log = readLog();
    const text = JSON.stringify(log, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      return { ok: true, n: log.length };
    } catch (e) {
      DBG('clipboard err', e);
      return { ok: false, err: e.message };
    }
  }
  window.__slugMonLog = readLog;
  window.__slugMonLogCopy = copyLogToClipboard;
  window.__slugMonLogClear = () => { localStorage.removeItem(LOG_KEY); return 'cleared'; };

  const PRESET = {
    modelRegex: /GPT-5\.6/,
    sliderTarget: 'max',
    webSearch: true,
  };

  const BANNER_ID = '__slug_monitor_banner_v5';
  const origFetch = window.fetch.bind(window);

  const BRAIN_SVG =
    '<svg class="sm-brain" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/>' +
    '<path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/>' +
    '<path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4"/>' +
    '<path d="M17.599 6.5a3 3 0 0 0 .399-1.375"/>' +
    '<path d="M6.003 5.125A3 3 0 0 0 6.401 6.5"/>' +
    '<path d="M3.477 10.896a4 4 0 0 1 .585-.396"/>' +
    '<path d="M19.938 10.5a4 4 0 0 1 .585.396"/>' +
    '<path d="M6 18a4 4 0 0 1-1.967-.516"/>' +
    '<path d="M19.967 17.484A4 4 0 0 1 18 18"/>' +
    '</svg>';

  // ===== CAPTURE-PHASE HOTKEY (registers at document-start, BEFORE page scripts) =====
  window.addEventListener('keydown', function (e) {
    if (e.code !== 'KeyM') return;
    if (!e.ctrlKey || !e.altKey) return;
    if (e.shiftKey || e.metaKey) return;
    if (e.repeat) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    DBG('hotkey Ctrl+Alt+M fired (capture)');
    applyPreset('hotkey');
  }, true);

  // ===== BANNER =====
  function injectStyles() {
    if (document.getElementById(BANNER_ID + '_style')) return;
    const style = document.createElement('style');
    style.id = BANNER_ID + '_style';
    style.textContent = `
      #${BANNER_ID} {
        position: fixed; top: 12px; right: 12px; z-index: 9999999;
        box-sizing: border-box;
        display: flex; align-items: flex-start; gap: 8px;
        padding: 6px 10px; border-radius: 12px;
        font: 11px/1.4 ui-monospace, Menlo, Consolas, monospace;
        transition: opacity .2s, background-color .2s, border-color .2s;
        opacity: 0.45;
        background: rgba(20,20,20,.55); color: rgba(255,255,255,.82);
        border: 2px solid rgba(255,255,255,.08);
        -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px);
        box-shadow: 0 4px 16px rgba(0,0,0,.18);
        pointer-events: auto;
      }
      #${BANNER_ID}:hover { opacity: 1; }
      /* Light theme: ChatGPT uses data-theme="light"; fallback to .light / no-dark-media */
      html[data-theme="light"] #${BANNER_ID}, html.light #${BANNER_ID} {
        background: rgba(255,255,255,.60); color: rgba(0,0,0,.75);
        border-color: rgba(0,0,0,.06);
        box-shadow: 0 4px 16px rgba(0,0,0,.08);
      }
      @media (prefers-color-scheme: light) {
        html:not([data-theme="dark"]):not(.dark) #${BANNER_ID} {
          background: rgba(255,255,255,.60); color: rgba(0,0,0,.75);
          border-color: rgba(0,0,0,.06);
        }
      }
      #${BANNER_ID} button.sm-apply,
      #${BANNER_ID} button.sm-copy,
      #${BANNER_ID} button.sm-settings {
        all: unset; cursor: pointer; padding: 3px 5px;
        display: inline-flex; align-items: center; justify-content: center;
        border-radius: 6px; background: transparent; transition: background .15s, opacity .15s;
        flex: 0 0 auto; user-select: none;
        color: inherit;
      }
      #${BANNER_ID} button.sm-copy,
      #${BANNER_ID} button.sm-settings { font-size: 12px; opacity: 0.55; }
      #${BANNER_ID} button.sm-apply:hover,
      #${BANNER_ID} button.sm-copy:hover,
      #${BANNER_ID} button.sm-settings:hover { background: rgba(255,255,255,.12); opacity: 1; }
      html[data-theme="light"] #${BANNER_ID} button.sm-apply:hover,
      html.light #${BANNER_ID} button.sm-apply:hover,
      html[data-theme="light"] #${BANNER_ID} button.sm-copy:hover,
      html.light #${BANNER_ID} button.sm-copy:hover,
      html[data-theme="light"] #${BANNER_ID} button.sm-settings:hover,
      html.light #${BANNER_ID} button.sm-settings:hover { background: rgba(0,0,0,.08); }
      #${BANNER_ID} button.sm-apply svg.sm-brain {
        display: block; width: 16px; height: 16px;
      }
      #${BANNER_ID} button.sm-opt {
        all: unset; cursor: pointer; padding: 3px 8px;
        display: block; width: 100%; box-sizing: border-box;
        text-align: left; font-size: 11px; margin: 2px 0;
        border-radius: 4px; background: rgba(255,255,255,.06); color: inherit;
        transition: background .15s;
      }
      #${BANNER_ID} button.sm-opt:hover { background: rgba(255,255,255,.18); }
      #${BANNER_ID} button.sm-opt.sm-current { background: rgba(34,197,94,.30); }
      html[data-theme="light"] #${BANNER_ID} button.sm-opt,
      html.light #${BANNER_ID} button.sm-opt { background: rgba(0,0,0,.05); }
      html[data-theme="light"] #${BANNER_ID} button.sm-opt:hover,
      html.light #${BANNER_ID} button.sm-opt:hover { background: rgba(0,0,0,.12); }
      /* Content: hidden collapsed, shown on hover or [data-expanded="true"] */
      #${BANNER_ID} .sm-content {
        display: none; flex: 1 1 auto;
        white-space: pre-wrap; font-size: 11px; opacity: 0.85;
      }
      #${BANNER_ID}:hover .sm-content,
      #${BANNER_ID}[data-expanded="true"] .sm-content {
        display: block;
      }
      #${BANNER_ID} .sm-head {
        font-weight: 600; font-size: 10px; opacity: 0.55; margin-bottom: 2px;
      }
      /* Status cues.
         ok   -> dashed green outline, NO green fill (per request).
         err  -> red fill (as before).
         wait -> blue fill (as before). */
      #${BANNER_ID}[data-state="ok"]   {
        border: 2px dashed rgba(34,197,94,.95) !important;
      }
      #${BANNER_ID}[data-state="err"]  { background-color: rgba(239,68,68,.30) !important; }
      #${BANNER_ID}[data-state="wait"] { background-color: rgba(59,130,246,.30) !important; }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function ensureBanner() {
    if (!document.body) return null;
    let el = document.getElementById(BANNER_ID);
    if (el) return el;
    injectStyles();
    el = document.createElement('div');
    el.id = BANNER_ID;
    el.setAttribute('data-expanded', 'false');
    el.innerHTML =
      '<button class="sm-apply" type="button" title="Apply preset (Ctrl+Alt+M)">' +
      BRAIN_SVG +
      '</button>' +
      '<button class="sm-copy" type="button" title="Copy log to clipboard">📋</button>' +
      '<button class="sm-settings" type="button" title="Pick target model">⚙️</button>' +
      '<div class="sm-content">' +
        '<div class="sm-head">Slug Monitor ' + VERSION + '</div>' +
        '<div class="sm-text">Target: ' + getTarget() + '\nCtrl+Alt+M · 📋 log · ⚙️ pick model</div>' +
      '</div>';
    document.body.appendChild(el);
    el.querySelector('.sm-apply').addEventListener('click', e => {
      e.stopPropagation(); e.preventDefault();
      applyPreset('button');
    });
    el.querySelector('.sm-copy').addEventListener('click', async e => {
      e.stopPropagation(); e.preventDefault();
      const r = await copyLogToClipboard();
      if (r.ok) {
        status(['📋 Copied ' + r.n + ' log entries', 'Paste into chat / report', 'F12 → __slugMonLog()'], 'ok');
      } else {
        status(['📋 Clipboard err: ' + r.err, 'Use F12 → __slugMonLog()'], 'err');
      }
    });
    el.querySelector('.sm-settings').addEventListener('click', async e => {
      e.stopPropagation(); e.preventDefault();
      await openModelChooser();
    });
    return el;
  }

  // ===== MODEL CHOOSER (⚙️) =====
  async function openModelChooser() {
    status(['⚙️ Reading models from picker...'], 'wait');
    const picker = [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Выбрать модель ChatGPT' || b.getAttribute('aria-label') === 'Select ChatGPT model');
    if (!picker) {
      status(['⚙️ No picker on this page', 'Open a chat first'], 'err');
      return;
    }
    fireFullClick(picker);
    await sleep(500);
    if (picker.getAttribute('aria-expanded') !== 'true') {
      status(['⚙️ Picker did not open'], 'err');
      return;
    }
    const allRadios = [...document.querySelectorAll('[role="menuitemradio"]')];
    const radioTexts = allRadios.map(r => (r.textContent || '').trim()).filter(t => t);
    DBG('chooser models:', radioTexts);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
    await sleep(200);

    const el = ensureBanner();
    if (!el) return;
    const current = getTarget();
    const headHtml = '<div class="sm-head">Pick target (' + radioTexts.length + ')</div>';
    const optsHtml = radioTexts.map(n => {
      const isCur = n === current || n.includes(current) || current.includes(n);
      const safe = n.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      return '<button class="sm-opt' + (isCur ? ' sm-current' : '') + '" type="button" data-name="' + safe + '">' + safe + '</button>';
    }).join('');
    const content = el.querySelector('.sm-content');
    content.innerHTML = headHtml + '<div class="sm-text">' + optsHtml + '</div>';
    el.setAttribute('data-state', '');
    el.setAttribute('data-expanded', 'true');
    clearTimeout(collapseTimer);
    [...content.querySelectorAll('.sm-opt')].forEach(btn => {
      btn.addEventListener('click', ev => {
        ev.stopPropagation(); ev.preventDefault();
        const name = btn.getAttribute('data-name');
        setTarget(name);
        content.innerHTML =
          '<div class="sm-head">Slug Monitor ' + VERSION + '</div>' +
          '<div class="sm-text">Target: ' + name + '\n✓ saved · Ctrl+Alt+M to apply</div>';
        el.setAttribute('data-state', 'ok');
        clearTimeout(collapseTimer);
        collapseTimer = setTimeout(() => el.setAttribute('data-expanded', 'false'), 3500);
      });
    });
  }

  let collapseTimer = null;
  function status(lines, state) {
    const el = ensureBanner();
    if (!el) return;
    const txt = el.querySelector('.sm-text');
    if (txt) txt.textContent = Array.isArray(lines) ? lines.join('\n') : String(lines);
    el.setAttribute('data-state', state || '');
    el.setAttribute('data-expanded', 'true');
    clearTimeout(collapseTimer);
    collapseTimer = setTimeout(() => el.setAttribute('data-expanded', 'false'), 4500);
  }

  // ===== FETCH HOOK =====
  const lastSend = { model: null, effort: null, hints: null, override: null, at: 0 };

  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const method = (init && init.method) || (input && input.method) || 'GET';
    try {
      if (method === 'POST' && /\/backend-api\/f?\/?conversation\/prepare\b/.test(url) && init && typeof init.body === 'string') {
        const body = JSON.parse(init.body);
        lastSend.model = body.model || null;
        lastSend.effort = body.thinking_effort || null;
        lastSend.hints = body.system_hints || [];
        lastSend.override = !!body.one_off_model_override;
        lastSend.at = Date.now();
        DBG('sent', lastSend);
        status([
          '→ ' + (lastSend.model || '?') + ' / ' + (lastSend.effort || '?'),
          'tools: ' + ((lastSend.hints || []).join(',') || '-'),
          lastSend.override ? '(one-off override)' : '(default)',
          'Waiting response...',
        ], 'wait');
        setTimeout(() => pollActual(0), 2500);
      }
    } catch (e) { DBG('hook err', e); }
    return origFetch(input, init);
  };

  // Session token cache: ChatGPT throttles /api/auth/session fast if we
  // hit it 30 times per 90 s window. Re-fetch only every 10 min, or
  // right after 401/403 (invalidated on demand).
  let cachedSession = null;
  let cachedSessionAt = 0;
  const SESSION_TTL_MS = 10 * 60 * 1000;
  async function getSessionToken() {
    const now = Date.now();
    if (cachedSession && now - cachedSessionAt < SESSION_TTL_MS) return cachedSession;
    const r = await origFetch('/api/auth/session', { credentials: 'include' });
    const j = await r.json();
    cachedSession = { token: j.accessToken, accountId: j.account && j.account.account && j.account.account.account_id };
    cachedSessionAt = now;
    DBG('session token (re)fetched');
    return cachedSession;
  }
  function invalidateSession() { cachedSession = null; cachedSessionAt = 0; }

  function convoIdFromUrl() {
    const m = location.pathname.match(/\/c\/([a-f0-9-]+)/);
    return m ? m[1] : null;
  }

  const MAX_POLLS = 30;
  const POLL_INTERVAL_MS = 30000;
  const RATE_LIMIT_BASE_MS = 5000;
  const RATE_LIMIT_STEP_MS = 2000;
  const RATE_LIMIT_CAP_MS = 20000;

  async function pollActual(tries) {
    const convoId = convoIdFromUrl();
    if (!convoId) {
      if (tries < 5) return setTimeout(() => pollActual(tries + 1), 1500);
      status(['no convo id in url', 'open a chat first'], 'err');
      return;
    }
    try {
      const { token, accountId } = await getSessionToken();
      const r = await origFetch('/backend-api/conversation/' + convoId, {
        credentials: 'include',
        headers: Object.assign(
          { Authorization: 'Bearer ' + token, accept: '*/*' },
          accountId ? { 'ChatGPT-Account-Id': accountId } : {}
        ),
      });
      if (r.status === 429) {
        const elapsedSec = Math.round(((Date.now() - lastSend.at) / 1000) * 10) / 10;
        if (tries < MAX_POLLS) {
          const backoff = Math.min(RATE_LIMIT_BASE_MS + tries * RATE_LIMIT_STEP_MS, RATE_LIMIT_CAP_MS);
          DBG('rate limit 429, backing off', backoff + 'ms', 'try', tries + 1, '/', MAX_POLLS);
          status([
            '⏳ Rate limit, backing off ' + Math.round(backoff / 1000) + 's',
            'try ' + (tries + 1) + '/' + MAX_POLLS + ' · ' + elapsedSec + 's elapsed',
            'ChatGPT throttle, not our script',
          ], 'wait');
          return setTimeout(() => pollActual(tries + 1), backoff);
        }
        status([
          '⏳ Rate limited by ChatGPT',
          'All ' + MAX_POLLS + ' tries hit 429',
          'Wait ~1 min then Ctrl+Alt+M',
        ], 'err');
        return;
      }
      if (r.status === 401 || r.status === 403) {
        invalidateSession();
        throw new Error('auth ' + r.status + ' (session refresh needed)');
      }
      if (!r.ok) throw new Error('backend ' + r.status);
      const body = await r.json();
      const projDefault = body.default_model_slug || '?';
      const allMessages = Object.values(body.mapping || {})
        .map(n => n.message)
        .filter(m => m && m.author);
      const assistants = allMessages
        .filter(m => m.author && m.author.role === 'assistant' && m.create_time)
        .sort((a, b) => (a.create_time || 0) - (b.create_time || 0));
      const windowFloorSec = lastSend.at / 1000 - 2;
      const fresh = assistants.filter(m => m.create_time >= windowFloorSec);
      const asst = fresh[fresh.length - 1] || assistants[assistants.length - 1];
      const elapsedSec = Math.round(((Date.now() - lastSend.at) / 1000) * 10) / 10;

      if (!asst) {
        if (tries < MAX_POLLS) {
          status([
            '⏳ Waiting response (' + (tries + 1) + '/' + MAX_POLLS + ', ' + elapsedSec + 's)',
            'messages: ' + allMessages.length + ' · asst: ' + assistants.length,
            'Project default: ' + projDefault,
          ], 'wait');
          return setTimeout(() => pollActual(tries + 1), POLL_INTERVAL_MS);
        }
        DBG('no asst after', tries, 'polls; mapping=', body.mapping);
        status([
          '⏳ No assistant message found',
          'after ' + tries + ' polls / ' + elapsedSec + 's',
          'mapping: ' + Object.keys(body.mapping || {}).length + ' · msgs: ' + allMessages.length,
          'Project default: ' + projDefault,
          'F12 → [slug-mon] for details',
        ], 'err');
        return;
      }

      const actual = (asst.metadata && asst.metadata.model_slug) || '?';
      const resolved = (asst.metadata && asst.metadata.resolved_model_slug) || actual;
      const requested = lastSend.model || '?';
      const match = actual === requested;
      const isFresh = fresh.length > 0;
      DBG('actual', actual, 'resolved', resolved, 'match', match, 'fresh', isFresh, 'elapsed', elapsedSec + 's');

      if (!isFresh) {
        if (tries < MAX_POLLS) {
          status([
            '⏳ Waiting response (' + (tries + 1) + '/' + MAX_POLLS + ', ' + elapsedSec + 's)',
            'last known: ' + actual,
            'Project default: ' + projDefault,
          ], 'wait');
          return setTimeout(() => pollActual(tries + 1), POLL_INTERVAL_MS);
        }
        status([
          '⚠ Stale (last known)',
          'Requested: ' + requested,
          'Last Actual: ' + actual + (resolved !== actual ? ' (res: ' + resolved + ')' : ''),
          'Project default: ' + projDefault,
        ], 'wait');
        return;
      }

      pushLog({
        t: new Date().toISOString(),
        convo: convoId,
        requested: requested,
        actual: actual,
        resolved: resolved,
        match: match,
        project_default: projDefault,
      });

      status([
        match ? '✓ Match' : '❌ SUBSTITUTED',
        'Requested: ' + requested,
        'Actual: ' + actual + (resolved !== actual ? ' (res: ' + resolved + ')' : ''),
        'Project default: ' + projDefault,
      ], match ? 'ok' : 'err');
    } catch (e) {
      DBG('poll err', e);
      status(['poll err: ' + e.message, 'F12 → [slug-mon]'], 'err');
    }
  }

  // ===== CLICK HELPERS =====
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function fireFullClick(el) {
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, button: 0, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerType: 'mouse', pointerId: 1 };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.dispatchEvent(new MouseEvent('click', opts));
  }

  function findBtnByText(regex) {
    return [...document.querySelectorAll('button')].find(b => regex.test((b.textContent || '').trim()));
  }
  function findRadioByText(regex) {
    return [...document.querySelectorAll('[role="menuitemradio"]')].find(e => regex.test((e.textContent || '').trim()));
  }

  async function ensureModelAndEffort() {
    const picker = [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Выбрать модель ChatGPT' || b.getAttribute('aria-label') === 'Select ChatGPT model');
    if (!picker) { DBG('no picker'); return 'no-picker'; }
    DBG('picker now:', (picker.textContent || '').trim(), 'effort=' + picker.getAttribute('data-selected-reasoning-effort'));

    fireFullClick(picker);
    await sleep(500);
    if (picker.getAttribute('aria-expanded') !== 'true') {
      DBG('picker did not open');
      return 'picker-not-open';
    }

    const allRadios = [...document.querySelectorAll('[role="menuitemradio"]')];
    const radioTexts = allRadios.map(r => (r.textContent || '').trim());
    DBG('picker models:', radioTexts);

    const idx = matchTarget(radioTexts);
    const radio = idx >= 0 ? allRadios[idx] : null;
    DBG('radio for target "' + getTarget() + '":', radio && 'found text="' + radioTexts[idx] + '" checked=' + radio.getAttribute('aria-checked'));
    if (!radio) {
      DBG('target "' + getTarget() + '" not in picker; available:', radioTexts);
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
      return 'model-not-found:' + radioTexts.slice(0, 3).join(' | ');
    }
    if (radio.getAttribute('aria-checked') !== 'true') {
      fireFullClick(radio);
      await sleep(400);
    }

    const slider = document.querySelector('[role="slider"]');
    if (slider) {
      const sr = slider.getBoundingClientRect();
      const sopts = { bubbles: true, cancelable: true, button: 0, clientX: sr.x + sr.width / 2, clientY: sr.y + sr.height / 2, pointerType: 'mouse', pointerId: 1 };
      slider.dispatchEvent(new PointerEvent('pointerdown', sopts));
      slider.dispatchEvent(new MouseEvent('mousedown', sopts));
      slider.dispatchEvent(new PointerEvent('pointerup', sopts));
      slider.dispatchEvent(new MouseEvent('mouseup', sopts));
      slider.focus();
      await sleep(200);

      const target = PRESET.sliderTarget === 'max'
        ? parseInt(slider.getAttribute('aria-valuemax') || '3', 10)
        : parseInt(PRESET.sliderTarget, 10);
      let now = parseInt(slider.getAttribute('aria-valuenow') || '0', 10);
      DBG('slider before:', now, '→ target', target);
      let presses = 0;
      while (now !== target && presses < 8) {
        const forward = target > now;
        const key = forward ? 'ArrowRight' : 'ArrowLeft';
        const kc = forward ? 39 : 37;
        slider.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, keyCode: kc, which: kc, bubbles: true, cancelable: true }));
        slider.dispatchEvent(new KeyboardEvent('keyup', { key, code: key, keyCode: kc, which: kc, bubbles: true, cancelable: true }));
        await sleep(100);
        now = parseInt(slider.getAttribute('aria-valuenow') || '0', 10);
        presses++;
      }
      DBG('slider after:', now, 'after', presses, 'presses');
    } else {
      DBG('no slider found');
    }

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
    await sleep(200);

    const after = [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Выбрать модель ChatGPT' || b.getAttribute('aria-label') === 'Select ChatGPT model');
    DBG('picker after:', after && (after.textContent || '').trim(), 'effort=' + (after && after.getAttribute('data-selected-reasoning-effort')));
    return 'applied';
  }

  async function ensureWebSearch() {
    const chipPresent = [...document.querySelectorAll('div,span')].some(e => {
      const t = (e.textContent || '').trim();
      return (t.startsWith('Поиск в сети') || t.startsWith('Web search')) && t.length < 50 && e.getBoundingClientRect().width > 0;
    });
    if (chipPresent) { DBG('web search already on'); return 'already'; }

    const plus = [...document.querySelectorAll('button')].find(b => {
      const a = b.getAttribute('aria-label') || '';
      return a === 'Добавить файлы и другое' || a === 'Add photos & files' || a === 'Add files and more';
    });
    if (!plus) { DBG('no plus btn'); return 'no-plus'; }
    fireFullClick(plus);
    await sleep(600);

    const web = findBtnByText(/Поиск в сети|Web search/);
    DBG('web btn', web && (web.textContent || '').trim().slice(0, 40));
    if (!web) return 'no-web-btn';
    fireFullClick(web);
    await sleep(400);
    return 'applied';
  }

  async function applyPreset(trigger) {
    DBG('applyPreset trigger=' + trigger);
    status(['⏳ Applying... (' + trigger + ')'], 'wait');
    try {
      const r1 = await ensureModelAndEffort();
      const r2 = PRESET.webSearch ? await ensureWebSearch() : 'skipped';
      const picker = [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Выбрать модель ChatGPT' || b.getAttribute('aria-label') === 'Select ChatGPT model');
      const chip = [...document.querySelectorAll('div,span')].find(e => {
        const t = (e.textContent || '').trim();
        return (t.startsWith('Поиск в сети') || t.startsWith('Web search')) && t.length < 50 && e.getBoundingClientRect().width > 0;
      });
      const ok = r1 === 'applied' || r1 === 'already';
      const modelMissing = typeof r1 === 'string' && r1.startsWith('model-not-found');
      if (modelMissing) {
        status([
          '❌ Model not in picker',
          'Target: GPT-5.6',
          'Picker now: ' + (picker ? (picker.textContent || '').trim() : '?'),
          'Available: ' + r1.slice('model-not-found:'.length),
          'F12 → [slug-mon] picker models',
        ], 'err');
      } else {
        status([
          ok ? '✓ Applied' : '⚠ Partial: ' + r1,
          'Picker: ' + (picker ? (picker.textContent || '').trim() : '?'),
          'Search: ' + (chip ? 'ON' : 'OFF') + ' (' + r2 + ')',
        ], ok ? 'ok' : 'err');
      }
    } catch (err) {
      DBG('applyPreset err', err);
      status(['err: ' + err.message], 'err');
    }
  }

  // ===== BOOTSTRAP =====
  function init() {
    ensureBanner();
    status([
      'Slug Monitor ' + VERSION,
      'Click brain icon or Ctrl+Alt+M',
      'F12 → [slug-mon]',
    ], 'wait');

    if (document.body) {
      const mo = new MutationObserver(() => {
        if (!document.getElementById(BANNER_ID)) {
          ensureBanner();
          status([VERSION, '(re-attached)'], 'wait');
        }
      });
      mo.observe(document.body, { childList: true, subtree: false });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  DBG('ready');
})();
