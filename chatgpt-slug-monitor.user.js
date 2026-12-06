// ==UserScript==
// @name            ChatGPT Slug Monitor + Model Lock
// @name:ru         Монитор подмены модели ChatGPT + Локер
// @name:zh         ChatGPT 模型替换监控 + 锁定
// @namespace       https://github.com/igorsaevets/chatgpt-slug-monitor
// @version         0.5.9
// @description     Shows which model REALLY answered each ChatGPT message (model_slug + reasoning effort), read from the actual send request and the reply itself. Warns when a message was sent with a model or effort other than your target, and when the picker silently resets to the default. Brain icon / Ctrl+Alt+M applies the preset (target model / max effort / Web search). Rolling log of the last 50 sends with one-click copy.
// @description:ru  Показывает, какая модель РЕАЛЬНО ответила на каждое сообщение ChatGPT (model_slug + уровень рассуждения): берёт данные из самого запроса отправки и из ответа. Предупреждает, если сообщение ушло не той моделью или не на максимуме, и если пикер молча сбросился на модель по умолчанию. Иконка мозга / Ctrl+Alt+M ставит пресет (целевая модель / максимум усилия / Поиск в сети). Лог последних 50 отправок, копирование одним кликом.
// @description:zh  显示每条 ChatGPT 消息实际由哪个模型回答 (model_slug + 推理强度)，数据来自真实的发送请求和回复本身。当消息以非目标模型或非最高强度发送、或选择器悄悄重置为默认模型时发出警告。大脑图标 / Ctrl+Alt+M 一键应用预设 (目标模型 / 最高推理 / 网络搜索)。最近 50 次发送的日志，一键复制。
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
Full changelog: CHANGELOG.md in the repository.

v0.5.9 (2026-12-06) - out of the way of ChatGPT's own top-right buttons:
  - The banner used to sit at top:12 right:12 and overlap "Персонализация",
    the account icon and the Share button of the chat. Moved to right:200
    so it is clear of the top-right menu on a 1280+ wide viewport. Logic
    unchanged.

v0.5.8 (2026-12-05) - the log says what it means:
  - "project_default" is gone from the log (also from old entries): it was
    ChatGPT's default model for the NEXT message (default_model_slug, here
    gpt-6-2-thinking), not a model that answered, and it was read as a switch.
    Who answered is "models_in_turn".
  - "thought_seconds": how long the model reasoned in this turn
    (reasoning_end_time - reasoning_start_time from the answer's metadata).
  - "actual_effort": "not recorded by ChatGPT" when the answer carries no
    thinking_effort (seen in a Project chat with connectors); the banner then
    shows the effort as sent, marked "(as sent)".

v0.5.7 (2026-12-04) - detection rebuilt on the real send:
  - "Requested" now comes from the actual send (POST /backend-api/f/conversation),
    not from /f/conversation/prepare: ChatGPT fires prepare on every composer
    change (preset, Web search toggle) and right after each send to pre-warm the
    next turn, so the old hook reported stale models and polled at wrong times.
  - "Actual" is read for THIS message by its id (messages[0].id of the request)
    once the reply stream ends - no time windows, no 15-minute polling.
  - Every send is logged (also unconfirmed ones), with requested/actual effort.
  - Preset: the effort slider is taken from the picker's own menu
    (aria-controls), never document.querySelector('[role=slider]') - answers
    with interactive widgets contain sliders of their own.
  - Preset status is verified (model radio checked + slider at max).
  - Warns when a send goes out with a model/effort other than the target,
    and when the picker resets to the default after a new chat or reload.
*/

(function () {
  'use strict';
  const VERSION = 'v0.5.9';
  if (window.__slugMonVersion) {
    console.log('[slug-mon]', VERSION, 'not started:', window.__slugMonVersion, 'is already running in this tab');
    return;
  }
  window.__slugMonVersion = VERSION;
  const DBG = (...a) => console.log('[slug-mon]', ...a);
  DBG('loaded', VERSION, 'on', location.href);

  // ===== SMALL HELPERS =====
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { DBG('storage err', k, e); return false; } };
  const isVisible = el => !!el && (typeof el.checkVisibility === 'function'
    ? el.checkVisibility()
    : !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  const firstLine = el => ((el.innerText || el.textContent || '').split('\n').map(s => s.trim()).filter(Boolean)[0]) || '';
  const uniq = a => a.filter((x, i) => x && a.indexOf(x) === i);

  // ===== TARGET MODEL (user-configurable, persisted) =====
  const TARGET_KEY = '__slug_monitor_target';
  const TARGET_DEFAULT = 'GPT-5.6';
  const MAXEFF_KEY = '__slug_monitor_max_effort';   // learned from a verified preset: "max" (Business), "high" (standard)
  const PRESET_WEB_SEARCH = true;

  // A model name is the FIRST line of a picker radio ("GPT-5.6"). The radio also
  // carries a subtitle ("Будет недоступна с 23 декабря"); v0.5.4-0.5.6 saved
  // textContent, which glues both: "GPT-5.6Будет недоступна с 23 декабря".
  function cleanName(s) {
    s = String(s || '').split('\n')[0].trim();
    const glued = s.match(/^(GPT-\d+(?:\.\d+)?)(?=[^\s\d.])/i);
    return glued ? glued[1] : s;
  }
  function getTarget() { return cleanName(lsGet(TARGET_KEY, TARGET_DEFAULT)) || TARGET_DEFAULT; }
  function setTarget(name) { const n = cleanName(name); lsSet(TARGET_KEY, n); DBG('target set to:', n); }
  (() => {
    const raw = lsGet(TARGET_KEY, null);
    if (raw && raw !== cleanName(raw)) { lsSet(TARGET_KEY, cleanName(raw)); DBG('target migrated:', raw, '->', cleanName(raw)); }
  })();
  // "GPT-5.6" -> "gpt-5-6"; names without a version ("Последняя", "Pro") -> null
  function namePrefix(name) {
    const m = cleanName(name).match(/^GPT-(\d+)(?:\.(\d+))?/i);
    return m ? 'gpt-' + m[1] + (m[2] ? '-' + m[2] : '') : null;
  }
  function nameVersion(name) {
    const m = cleanName(name).match(/^GPT-(\d+(?:\.\d+)?)/i);
    return m ? m[1] : null;
  }
  // true / false, or null when the name carries no version to judge by.
  // "gpt-5-6-thinking" is GPT-5.6; "gpt-6-2-thinking" is NOT GPT-6.
  function slugMatchesName(slug, name) {
    const p = namePrefix(name);
    if (!p || !slug) return null;
    if (slug === p) return true;
    if (!slug.startsWith(p + '-')) return false;
    return !/^\d/.test(slug.slice(p.length + 1));
  }
  function matchTargetIdx(names, target) {
    let i = names.indexOf(target);
    if (i !== -1) return i;
    let best = -1;
    names.forEach((n, j) => { if (n && target.startsWith(n) && (best === -1 || n.length > names[best].length)) best = j; });
    if (best !== -1) return best;
    return names.findIndex(n => n && n.includes(target));
  }
  window.__slugMonTarget = getTarget;
  window.__slugMonSetTarget = setTarget;

  // ===== ROLLING LOG =====
  const LOG_KEY = '__slug_monitor_log';
  const LOG_MAX = 50;
  // v0.5.7 logged the chat's default_model_slug as "project_default". It is ChatGPT's
  // default for the NEXT message, not a model that answered, and it was read as a
  // switch to that model - old entries are shown without it.
  function dropStaleFields(e) {
    if (!e || typeof e !== 'object' || !('project_default' in e)) return e;
    const c = Object.assign({}, e);
    delete c.project_default;
    return c;
  }
  function readLog() {
    try { const v = JSON.parse(lsGet(LOG_KEY, '[]')); return Array.isArray(v) ? v.map(dropStaleFields) : []; }
    catch { return []; }
  }
  function pushLog(entry) {
    const log = readLog();
    log.push(entry);
    while (log.length > LOG_MAX) log.shift();
    if (lsSet(LOG_KEY, JSON.stringify(log))) DBG('log +', entry.requested, '->', entry.actual, '(' + log.length + '/' + LOG_MAX + ')');
  }
  async function copyLogToClipboard() {
    const log = readLog();
    try {
      await navigator.clipboard.writeText(JSON.stringify(log, null, 2));
      return { ok: true, n: log.length };
    } catch (e) {
      DBG('clipboard err', e);
      return { ok: false, err: e.message };
    }
  }
  window.__slugMonLog = readLog;
  window.__slugMonLogCopy = copyLogToClipboard;
  window.__slugMonLogClear = () => { try { localStorage.removeItem(LOG_KEY); } catch {} return 'cleared'; };

  // ===== PICKER (model + effort menu in the composer) =====
  function pickerButton() {
    const cands = [...document.querySelectorAll('button[data-selected-reasoning-effort], button[aria-label="Выбрать модель ChatGPT"], button[aria-label="Select ChatGPT model"]')];
    return cands.find(isVisible) || null;
  }
  function pickerMenu(pk) {
    const id = pk && pk.getAttribute('aria-controls');
    const m = id && document.getElementById(id);
    if (m && isVisible(m)) return m;
    return [...document.querySelectorAll('[role="menu"]')].find(isVisible) || null;
  }
  function closeMenu() {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true }));
  }
  async function openPickerMenu() {
    const pk = pickerButton();
    if (!pk) return { err: 'no-picker' };
    if (pk.getAttribute('aria-expanded') !== 'true') fireFullClick(pk);
    for (let i = 0; i < 15; i++) {
      await sleep(100);
      const menu = pk.getAttribute('aria-expanded') === 'true' && pickerMenu(pk);
      if (menu) return { pk, menu };
    }
    return { err: 'picker-not-open' };
  }
  function menuRadios(menu) {
    return [...menu.querySelectorAll('[role="menuitemradio"]')].filter(isVisible)
      .map(el => ({ el, name: cleanName(firstLine(el)) }));
  }
  function pressKey(el, key, code) {
    const o = { key, code: key, keyCode: code, which: code, bubbles: true, cancelable: true };
    el.dispatchEvent(new KeyboardEvent('keydown', o));
    el.dispatchEvent(new KeyboardEvent('keyup', o));
  }

  // What "Последняя" (Latest) stands for: the first versioned radio of the
  // picker ("GPT-6.2"), remembered whenever the script reads the menu. NOT the
  // models cache: its defaultModelSlug is "gpt-5-6" (Instant), measured 2026-12-04.
  const LATEST_KEY = '__slug_monitor_latest';
  function rememberLatest(names) {
    const latest = names.find(n => /^GPT-\d/i.test(n));
    if (latest && latest !== lsGet(LATEST_KEY, null)) { lsSet(LATEST_KEY, latest); DBG('latest model is', latest); }
  }

  // Is the picker on the target right now? modelOk / effOk: true, false or null (cannot judge).
  function pickerState() {
    const pk = pickerButton();
    if (!pk) return null;
    const label = (pk.innerText || '').trim();
    const eff = pk.getAttribute('data-selected-reasoning-effort');
    const target = getTarget();
    const ver = nameVersion(target);
    const labelVer = (label.match(/\b\d+(?:\.\d+)?\b/) || [])[0] || null;
    let modelOk;
    if (labelVer) modelOk = ver ? labelVer === ver : false;   // label shows "5.6 Extra High" for a picked model
    else {                                                    // no version in the label = "Последняя" (Latest)
      const latest = lsGet(LATEST_KEY, null);
      modelOk = ver ? (latest ? latest === target : null) : true;
    }
    const maxEff = lsGet(MAXEFF_KEY, null);
    const effOk = maxEff && eff ? eff === maxEff : null;
    return { label, eff, modelOk, effOk, maxEff };
  }

  // ===== BANNER =====
  const BANNER_ID = '__slug_monitor_banner_v6';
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

  function injectStyles() {
    if (document.getElementById(BANNER_ID + '_style')) return;
    const style = document.createElement('style');
    style.id = BANNER_ID + '_style';
    style.textContent = `
      #${BANNER_ID} {
        /* right:200 keeps the banner clear of ChatGPT's own top-right menu
           (Персонализация / account / Share) on a 1280+ wide viewport. */
        position: fixed; top: 12px; right: 200px; z-index: 9999999;
        box-sizing: border-box; max-width: 360px;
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
      #${BANNER_ID}:hover, #${BANNER_ID}[data-expanded="true"] { opacity: 1; }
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
        flex: 0 0 auto; user-select: none; color: inherit;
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
      #${BANNER_ID} button.sm-apply svg.sm-brain { display: block; width: 16px; height: 16px; }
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
      #${BANNER_ID} .sm-content {
        display: none; flex: 1 1 auto;
        white-space: pre-wrap; font-size: 11px; opacity: 0.85;
      }
      #${BANNER_ID}:hover .sm-content,
      #${BANNER_ID}[data-expanded="true"] .sm-content { display: block; }
      #${BANNER_ID} .sm-head { font-weight: 600; font-size: 10px; opacity: 0.55; margin-bottom: 2px; }
      /* ok -> dashed green outline (no fill); err -> red fill; warn -> amber fill; wait -> blue fill */
      #${BANNER_ID}[data-state="ok"]   { border: 2px dashed rgba(34,197,94,.95) !important; }
      #${BANNER_ID}[data-state="err"]  { background-color: rgba(239,68,68,.30) !important; }
      #${BANNER_ID}[data-state="warn"] { background-color: rgba(245,158,11,.35) !important; }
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
      '<button class="sm-apply" type="button" title="Apply preset (Ctrl+Alt+M)">' + BRAIN_SVG + '</button>' +
      '<button class="sm-copy" type="button" title="Copy log to clipboard">📋</button>' +
      '<button class="sm-settings" type="button" title="Pick target model">⚙️</button>' +
      '<div class="sm-content">' +
        '<div class="sm-head">Slug Monitor ' + VERSION + '</div>' +
        '<div class="sm-text"></div>' +
      '</div>';
    el.querySelector('.sm-text').textContent = 'Target: ' + getTarget() + '\nCtrl+Alt+M · 📋 log · ⚙️ pick model';
    document.body.appendChild(el);
    el.querySelector('.sm-apply').addEventListener('click', e => {
      e.stopPropagation(); e.preventDefault();
      applyPreset('button');
    });
    el.querySelector('.sm-copy').addEventListener('click', async e => {
      e.stopPropagation(); e.preventDefault();
      const r = await copyLogToClipboard();
      if (!r.ok) status(['📋 Clipboard err: ' + r.err, 'Use F12 → __slugMonLog()'], 'err');
      else if (r.n === 0) status(['📋 Log is empty', 'Entries appear after the next send'], 'warn');
      else status(['📋 Copied ' + r.n + ' log entries', 'Paste into chat / report'], 'ok');
    });
    el.querySelector('.sm-settings').addEventListener('click', async e => {
      e.stopPropagation(); e.preventDefault();
      await openModelChooser();
    });
    return el;
  }

  let collapseTimer = null;
  let lastStatusAt = 0;
  let lastStatusState = '';
  let pickerWarnOn = false;
  function status(lines, state, holdMs) {
    const el = ensureBanner();
    if (!el) return;
    lastStatusAt = Date.now();
    lastStatusState = state || '';
    pickerWarnOn = false;
    const txt = el.querySelector('.sm-text');
    if (txt) txt.textContent = Array.isArray(lines) ? lines.filter(x => x !== null && x !== undefined && x !== '').join('\n') : String(lines);
    const head = el.querySelector('.sm-head');
    if (head) head.textContent = 'Slug Monitor ' + VERSION;
    el.setAttribute('data-state', state || '');
    el.setAttribute('data-expanded', 'true');
    clearTimeout(collapseTimer);
    const hold = holdMs || (state === 'err' || state === 'warn' ? 12000 : 4500);
    collapseTimer = setTimeout(() => el.setAttribute('data-expanded', 'false'), hold);
  }

  // ===== MODEL CHOOSER (⚙️) =====
  async function openModelChooser() {
    status(['⚙️ Reading models from picker...'], 'wait');
    const o = await openPickerMenu();
    if (o.err) {
      status(['⚙️ ' + (o.err === 'no-picker' ? 'No model picker on this page' : 'Picker did not open'), 'Open a chat first'], 'err');
      return;
    }
    const names = uniq(menuRadios(o.menu).map(r => r.name));
    DBG('chooser models:', names);
    rememberLatest(names);
    closeMenu();
    await sleep(200);
    const el = ensureBanner();
    if (!el) return;
    const current = getTarget();
    const content = el.querySelector('.sm-content');
    const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    content.innerHTML = '<div class="sm-head">Pick target (' + names.length + ')</div><div class="sm-text">' +
      names.map(n => '<button class="sm-opt' + (n === current ? ' sm-current' : '') + '" type="button" data-name="' + esc(n) + '">' + esc(n) + '</button>').join('') +
      '</div>';
    el.setAttribute('data-state', '');
    el.setAttribute('data-expanded', 'true');
    clearTimeout(collapseTimer);
    [...content.querySelectorAll('.sm-opt')].forEach(btn => {
      btn.addEventListener('click', ev => {
        ev.stopPropagation(); ev.preventDefault();
        setTarget(btn.getAttribute('data-name'));
        content.innerHTML = '<div class="sm-head"></div><div class="sm-text"></div>';
        status(['Target: ' + getTarget(), '✓ saved · 🧠 / Ctrl+Alt+M to apply'], 'ok', 3500);
      });
    });
  }

  // ===== SEND TRACKING =====
  // The REAL send is POST /backend-api/f/conversation. ChatGPT also POSTs
  // /f/conversation/prepare on every composer change and right after each send
  // (to pre-warm the next turn) - that one is NOT a send and is ignored here.
  const SEND_RE = /^\/backend-api\/f\/conversation(?:\?|$)/;
  const origFetch = window.fetch.bind(window);
  let sendSeq = 0;
  let activeTracker = null;

  function judgeSent(tr) {
    const issues = [];
    if (slugMatchesName(tr.model, tr.target) === false) issues.push('model ' + tr.model + ' is not ' + tr.target);
    if (tr.maxEff && (tr.effort || 'default') !== tr.maxEff) issues.push('effort ' + (tr.effort || 'default') + ' is not ' + tr.maxEff);
    return issues;
  }

  function onSend(init) {
    if (!init || typeof init.body !== 'string') return null;
    const b = JSON.parse(init.body);
    const pk = pickerButton();
    const tr = {
      id: ++sendSeq,
      at: Date.now(),
      action: b.action || '?',
      model: b.model || '?',
      effort: b.thinking_effort || null,
      hints: b.system_hints || [],
      convo: b.conversation_id || null,
      anchorId: (b.messages && b.messages[0] && b.messages[0].id) || b.parent_message_id || null,
      target: getTarget(),
      maxEff: lsGet(MAXEFF_KEY, null),
      picker: pk ? (pk.innerText || '').trim() : null,
      temporary: /temporary-chat=true/.test(location.search),
      streamEnded: false, done: false, checking: false, recheck: false,
      actual: null, actualEffort: null, resolved: null, models: [], thoughtSec: null,
    };
    tr.issues = judgeSent(tr);
    activeTracker = tr;
    DBG('send #' + tr.id, { model: tr.model, effort: tr.effort, action: tr.action, convo: tr.convo, anchor: tr.anchorId, picker: tr.picker, issues: tr.issues });
    status([
      '→ Sent: ' + tr.model + ' · ' + (tr.effort || 'default effort'),
      tr.issues.length ? '⚠ ' + tr.issues.join('; ') : 'Target ' + tr.target + ' ✓',
      'Waiting for the answer...',
    ], tr.issues.length ? 'warn' : 'wait');
    // One early look while a long answer is still being written (thinking models: 30-120 s)
    setTimeout(() => { if (!tr.done && !tr.streamEnded) checkActual(tr, -1); }, 20000);
    return tr;
  }

  async function watchStream(tr, resp) {
    tr.httpStatus = resp.status;
    if (!resp.ok) {
      tr.streamEnded = true;
      return finish(tr, 'send failed: HTTP ' + resp.status);
    }
    try {
      const reader = resp.clone().body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!tr.convo) {
          const m = dec.decode(value, { stream: true }).match(/"conversation_id"\s*:\s*"([0-9a-f]{8}-[0-9a-f-]{27,})"/);
          if (m) tr.convo = m[1];
        }
      }
    } catch (e) {
      // ChatGPT aborts its own request once the reply is complete; the clone then throws here. Expected.
    }
    tr.streamEnded = true;
    DBG('send #' + tr.id + ' stream ended after', Math.round((Date.now() - tr.at) / 1000) + 's', 'convo', tr.convo);
    checkActual(tr, 0);
  }

  window.fetch = function (input, init) {
    let tr = null;
    try {
      const url = typeof input === 'string' ? input : (input instanceof URL ? input.href : (input && input.url) || '');
      const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      if (method === 'POST' && SEND_RE.test(url.replace(/^https?:\/\/[^/]+/, ''))) tr = onSend(init);
    } catch (e) { DBG('hook err', e); }
    const p = origFetch(input, init);
    if (tr) p.then(resp => watchStream(tr, resp), e => { tr.streamEnded = true; finish(tr, 'send failed: ' + e.message); });
    return p;
  };

  // ===== READING THE ANSWER (by message id, not by time) =====
  // Session token: cached 10 min, dropped on 401/403.
  let cachedSession = null;
  let cachedSessionAt = 0;
  const SESSION_TTL_MS = 10 * 60 * 1000;
  async function getSession() {
    if (cachedSession && Date.now() - cachedSessionAt < SESSION_TTL_MS) return cachedSession;
    const r = await origFetch('/api/auth/session', { credentials: 'include' });
    const j = await r.json();
    cachedSession = {
      token: j.accessToken,
      accountId: (j.account && (j.account.id || (j.account.account && j.account.account.account_id))) || null,
    };
    cachedSessionAt = Date.now();
    DBG('session (re)fetched, workspace header:', !!cachedSession.accountId);
    return cachedSession;
  }
  function invalidateSession() { cachedSession = null; cachedSessionAt = 0; }

  function convoIdFromUrl() {
    const m = location.pathname.match(/\/c\/([0-9a-f-]{20,})/);
    return m ? m[1] : null;
  }

  // Messages of THIS turn: everything below the user message the request sent.
  // For a regenerate ("variant") only the newest branch under the anchor counts.
  function turnNodes(mapping, anchorId, action) {
    const anchor = mapping[anchorId];
    if (!anchor) return null;
    let roots = (anchor.children || []).slice();
    if (action !== 'next' && roots.length > 1) {
      const ct = id => (mapping[id] && mapping[id].message && mapping[id].message.create_time) || 0;
      roots = [roots.sort((a, b) => ct(a) - ct(b)).pop()];
    }
    const out = [];
    const stack = roots;
    while (stack.length) {
      const n = mapping[stack.pop()];
      if (!n) continue;
      if (n.message) out.push(n);
      (n.children || []).forEach(c => stack.push(c));
    }
    return out;
  }
  function turnComplete(nodes) {
    const leaves = nodes.filter(n => !(n.children && n.children.length));
    if (!leaves.length) return false;
    const last = leaves.sort((a, b) => (a.message.create_time || 0) - (b.message.create_time || 0)).pop().message;
    return !!(last.author && last.author.role === 'assistant' && (!last.recipient || last.recipient === 'all') && last.status === 'finished_successfully');
  }
  // Effort and reasoning time of a turn, from its assistant messages (oldest first).
  // ChatGPT does not always record thinking_effort: a Project chat with connectors
  // (2026-12-05, 25 messages) had none, while temporary chats carry it on the answer.
  function turnFacts(asst) {
    let effort = null, start = null, end = null;
    asst.forEach(m => {
      const md = (m && m.metadata) || {};
      if (md.thinking_effort) effort = md.thinking_effort;
      if (typeof md.reasoning_start_time === 'number' && (start === null || md.reasoning_start_time < start)) start = md.reasoning_start_time;
      if (typeof md.reasoning_end_time === 'number' && (end === null || md.reasoning_end_time > end)) end = md.reasoning_end_time;
    });
    return { effort, thoughtSec: start !== null && end !== null && end >= start ? Math.round(end - start) : null };
  }
  function fmtDur(sec) {
    if (typeof sec !== 'number' || sec < 0) return '';
    return sec < 60 ? sec + 's' : Math.floor(sec / 60) + 'm' + String(sec % 60).padStart(2, '0') + 's';
  }

  const CHECK_DELAYS_MS = [1500, 5000, 10000, 20000, 30000, 60000, 60000, 120000, 120000];   // ~7 min after the stream ends

  function retry(tr, attempt, why) {
    if (attempt < 0) return;                             // the early look never retries; the stream end will check again
    if (attempt + 1 < CHECK_DELAYS_MS.length) {
      const d = CHECK_DELAYS_MS[attempt + 1];
      DBG('send #' + tr.id, 'check', attempt + 1, 'in', d + 'ms:', why);
      if (tr === activeTracker) status(['⏳ ' + why, 'Sent: ' + tr.model + ' · ' + (tr.effort || 'default'), 'Next check in ' + Math.round(d / 1000) + 's'], 'wait');
      setTimeout(() => checkActual(tr, attempt + 1), d);
    } else {
      finish(tr, why);
    }
  }

  async function checkActual(tr, attempt) {
    if (tr.done) return;
    if (tr.checking) { tr.recheck = true; return; }
    tr.checking = true;
    try {
      const convo = tr.convo || convoIdFromUrl();
      if (!convo) return retry(tr, attempt, 'No conversation id yet');
      tr.convo = convo;
      const s = await getSession();
      const r = await origFetch('/backend-api/conversation/' + convo, {
        credentials: 'include',
        headers: Object.assign({ Authorization: 'Bearer ' + s.token, accept: '*/*' }, s.accountId ? { 'ChatGPT-Account-Id': s.accountId } : {}),
      });
      if (r.status === 401 || r.status === 403) { invalidateSession(); return retry(tr, attempt, 'Auth ' + r.status + ', refreshing session'); }
      if (r.status === 429) return retry(tr, attempt, 'ChatGPT rate limit (429), backing off');
      if (r.status === 404) return retry(tr, attempt, 'Conversation not saved yet');
      if (!r.ok) return retry(tr, attempt, 'Backend HTTP ' + r.status);
      const body = await r.json();
      const nodes = turnNodes(body.mapping || {}, tr.anchorId, tr.action);
      if (!nodes) return retry(tr, attempt, 'Message not in the conversation yet');
      const asst = nodes.map(n => n.message)
        .filter(m => m.author && m.author.role === 'assistant' && m.metadata && m.metadata.model_slug)
        .sort((a, b) => (a.create_time || 0) - (b.create_time || 0));
      if (!asst.length) return retry(tr, attempt, 'No answer yet');
      const last = asst[asst.length - 1];
      tr.actual = last.metadata.model_slug;
      tr.resolved = last.metadata.resolved_model_slug || null;
      const facts = turnFacts(asst);
      tr.actualEffort = facts.effort;
      tr.thoughtSec = facts.thoughtSec;
      tr.models = uniq(asst.map(m => m.metadata.model_slug));
      if (turnComplete(nodes)) return finish(tr, null);
      if (tr === activeTracker) {
        const same = tr.actual === tr.model;
        status([
          (same ? '⏳ Answering: ' : '❌ Answering with ') + tr.actual + ' · ' + (tr.actualEffort || tr.effort || 'default'),
          same ? 'Same model as sent · still writing' : 'Sent: ' + tr.model + ' · still writing',
          tr.issues.length ? '⚠ ' + tr.issues.join('; ') : null,
        ], same ? (tr.issues.length ? 'warn' : 'wait') : 'err');
      }
      if (tr.streamEnded) return retry(tr, attempt, 'Answer still in progress');
    } catch (e) {
      DBG('check err', e);
      return retry(tr, attempt, 'Check error: ' + e.message);
    } finally {
      tr.checking = false;
      if (tr.recheck && !tr.done) { tr.recheck = false; setTimeout(() => checkActual(tr, 0), 1000); }
    }
  }

  function finish(tr, problem) {
    if (tr.done) return;
    tr.done = true;
    const served = tr.actual ? (tr.model === 'auto' || tr.actual === tr.model) : null;
    pushLog({
      t: new Date(tr.at).toISOString(),
      convo: tr.convo,
      msg: tr.anchorId,
      action: tr.action,
      target: tr.target,
      picker: tr.picker,
      requested: tr.model,
      requested_effort: tr.effort,
      actual: tr.actual,
      actual_effort: tr.actual ? (tr.actualEffort || 'not recorded by ChatGPT') : null,
      resolved: tr.resolved,
      models_in_turn: tr.models,
      match: served,
      on_target: tr.issues.length === 0,
      issues: tr.issues,
      problem: problem || null,
      thought_seconds: tr.thoughtSec,
      temporary: tr.temporary,
      seconds: Math.round((Date.now() - tr.at) / 1000),
    });
    DBG('send #' + tr.id, 'done:', { requested: tr.model, actual: tr.actual, effort: tr.actualEffort, thought: tr.thoughtSec, served, issues: tr.issues, problem });
    if (tr !== activeTracker) return;                      // a newer send owns the banner
    // No recorded effort: show the effort the message was SENT with, marked as such;
    // for a substituted answer the sent effort says nothing about the other model.
    const eff = tr.actualEffort || (served ? (tr.effort || 'default') + ' (as sent)' : 'effort not recorded');
    const thought = typeof tr.thoughtSec === 'number' ? ' · thought ' + fmtDur(tr.thoughtSec) : '';
    const more = tr.models.length > 1 ? 'Models in this turn: ' + tr.models.join(', ') : null;
    const res = tr.resolved && tr.resolved !== tr.actual ? ' (resolved: ' + tr.resolved + ')' : '';
    if (!tr.actual) {
      status(['⚠ Could not confirm the model', problem || '?', 'Sent: ' + tr.model + ' · ' + (tr.effort || 'default')], 'warn');
    } else if (served === false) {
      status(['❌ SUBSTITUTED', 'Sent: ' + tr.model + ' · ' + (tr.effort || 'default'), 'Answered: ' + tr.actual + ' · ' + eff + thought + res, more], 'err', 20000);
    } else if (tr.issues.length) {
      status(['⚠ Answered as sent, but not your target', 'Model: ' + tr.actual + ' · ' + eff + thought + res, '⚠ ' + tr.issues.join('; '), 'Press 🧠 before the next message', more], 'warn', 20000);
    } else {
      status(['✓ ' + tr.actual + ' · ' + eff + thought + res, 'Sent = answered · target ' + tr.target, more], 'ok', 6000);
    }
  }

  // ===== CLICK HELPERS =====
  function fireFullClick(el) {
    if (!el) return;
    el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, button: 0, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerType: 'mouse', pointerId: 1 };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.dispatchEvent(new MouseEvent('click', opts));
  }

  // ===== PRESET =====
  async function ensureModelAndEffort() {
    const target = getTarget();
    let o = await openPickerMenu();
    if (o.err) return { ok: false, reason: o.err };
    let radios = menuRadios(o.menu);
    const names = radios.map(r => r.name);
    DBG('picker models:', names);
    rememberLatest(names);
    const idx = matchTargetIdx(names, target);
    if (idx < 0) { closeMenu(); return { ok: false, reason: 'model-not-found', available: names }; }
    const name = names[idx];
    if (name !== target) setTarget(name);                    // normalizes a legacy glued name
    if (radios[idx].el.getAttribute('aria-checked') !== 'true') {
      fireFullClick(radios[idx].el);
      await sleep(350);
      o = await openPickerMenu();                            // the menu may close after a radio pick
      if (o.err) return { ok: false, reason: 'reopen ' + o.err };
      radios = menuRadios(o.menu);
    }
    const again = radios.find(r => r.name === name);
    const modelOk = !!again && again.el.getAttribute('aria-checked') === 'true';

    // The effort slider lives INSIDE the picker menu. Never query the whole
    // document: answers with interactive widgets contain sliders of their own.
    const slider = o.menu.querySelector('[role="slider"]');
    let effort = 'no-slider';
    let effortText = null;
    if (slider) {
      const max = parseInt(slider.getAttribute('aria-valuemax'), 10);
      let now = parseInt(slider.getAttribute('aria-valuenow'), 10);
      if (!isNaN(max) && now !== max) {
        slider.focus();
        pressKey(slider, 'End', 35);
        await sleep(200);
        now = parseInt(slider.getAttribute('aria-valuenow'), 10);
        for (let i = 0; i < 8 && now < max; i++) {
          pressKey(slider, 'ArrowRight', 39);
          await sleep(120);
          now = parseInt(slider.getAttribute('aria-valuenow'), 10);
        }
      }
      effort = now === max ? 'max' : (now + '/' + max);
      const st = o.menu.querySelector('[role="status"]');
      effortText = st ? (st.innerText || '').trim() : null;
    }
    closeMenu();
    await sleep(300);
    const pk = pickerButton();
    const label = pk ? (pk.innerText || '').trim() : '?';
    const eff = pk ? pk.getAttribute('data-selected-reasoning-effort') : null;
    if (effort === 'max' && eff) lsSet(MAXEFF_KEY, eff);
    DBG('preset result:', { name, modelOk, effort, effortText, label, eff });
    return { ok: modelOk && effort === 'max', modelOk, effort, effortText, label, eff, name };
  }

  function webSearchChipPresent() {
    return [...document.querySelectorAll('div,span,button')].some(e => {
      const t = (e.textContent || '').trim();
      return (t.startsWith('Поиск в сети') || t.startsWith('Web search')) && t.length < 50 && e.getBoundingClientRect().width > 0 && !e.closest('#' + BANNER_ID);
    });
  }

  async function ensureWebSearch() {
    if (webSearchChipPresent()) return 'already';
    const plus = [...document.querySelectorAll('button')].find(b => {
      const a = b.getAttribute('aria-label') || '';
      return isVisible(b) && (a === 'Добавить файлы и другое' || a === 'Add photos & files' || a === 'Add files and more');
    });
    if (!plus) return 'no-plus';
    fireFullClick(plus);
    await sleep(600);
    const web = [...document.querySelectorAll('button,[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"]')]
      .find(b => isVisible(b) && /Поиск в сети|Web search/.test((b.textContent || '').trim()));
    if (!web) { closeMenu(); return 'no-web-item'; }
    fireFullClick(web);
    await sleep(400);
    return 'applied';
  }

  let presetBusy = false;
  async function applyPreset(trigger) {
    if (presetBusy) return;
    presetBusy = true;
    DBG('applyPreset trigger=' + trigger);
    status(['⏳ Applying ' + getTarget() + ' · max... (' + trigger + ')'], 'wait');
    try {
      const r1 = await ensureModelAndEffort();
      const r2 = PRESET_WEB_SEARCH ? await ensureWebSearch() : 'skipped';
      const search = webSearchChipPresent() ? 'ON' : 'OFF';
      if (r1.reason === 'model-not-found') {
        status(['❌ ' + getTarget() + ' is not in the picker', 'Available: ' + (r1.available || []).join(' | '), '⚙️ to pick another target'], 'err');
      } else if (r1.reason) {
        status(['❌ Preset failed: ' + r1.reason, 'Open a chat and try again'], 'err');
      } else {
        status([
          (r1.ok ? '✓ Applied: ' : '⚠ Partly applied: ') + r1.name + ' · ' + (r1.effortText || r1.eff || r1.effort),
          'Picker: ' + r1.label + (r1.eff ? ' (' + r1.eff + ')' : ''),
          r1.modelOk ? null : '⚠ model radio not checked',
          r1.effort === 'max' ? null : '⚠ effort not at max: ' + r1.effort,
          'Search: ' + search + ' (' + r2 + ')',
        ], r1.ok ? 'ok' : 'warn');
      }
    } catch (err) {
      DBG('applyPreset err', err);
      status(['❌ Preset error: ' + err.message], 'err');
    } finally {
      presetBusy = false;
    }
  }

  // ===== PICKER WATCHER =====
  // ChatGPT resets the picker to the default model ("Последняя") and Medium
  // effort on every new chat and reload. Warn BEFORE the next message goes out.
  function watchPicker() {
    const st = pickerState();
    if (!st) return;
    const bad = st.modelOk === false || st.effOk === false;
    const quietMs = lastStatusState === 'err' || lastStatusState === 'warn' ? 20000 : 6000;   // never hide a fresh verdict
    const busy = presetBusy || (activeTracker && !activeTracker.done) || Date.now() - lastStatusAt < quietMs;
    if (bad && !pickerWarnOn && !busy) {
      const want = getTarget() + (st.maxEff ? ' · ' + st.maxEff : '');
      status(['⚠ Picker: ' + st.label + (st.eff ? ' (' + st.eff + ')' : ''), 'Not your preset (' + want + ')', 'Press 🧠 or Ctrl+Alt+M before sending'], 'warn', 8000);
      pickerWarnOn = true;
    } else if (!bad && pickerWarnOn) {
      pickerWarnOn = false;
      const el = document.getElementById(BANNER_ID);
      if (el && el.getAttribute('data-state') === 'warn') el.setAttribute('data-state', '');
    }
  }

  window.__slugMonState = () => ({ version: VERSION, target: getTarget(), maxEffort: lsGet(MAXEFF_KEY, null), picker: pickerState(), latest: lsGet(LATEST_KEY, null), active: activeTracker && Object.assign({}, activeTracker) });

  // ===== BOOTSTRAP =====
  function init() {
    ensureBanner();
    status(['Target: ' + getTarget(), '🧠 / Ctrl+Alt+M · 📋 log · ⚙️ pick model'], '');
    if (document.body) {
      const mo = new MutationObserver(() => {
        if (!document.getElementById(BANNER_ID)) ensureBanner();
      });
      mo.observe(document.body, { childList: true, subtree: false });
    }
    setInterval(watchPicker, 2000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
  DBG('ready');
})();
