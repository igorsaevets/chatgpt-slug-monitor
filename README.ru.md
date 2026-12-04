# ChatGPT Slug Monitor + Model Lock

> Ловит подмену модели в ChatGPT. После каждого ответа показывает реальный
> `model_slug`. Один клик или `Ctrl+Alt+M` возвращает ваш пресет
> (5.6 / Очень высокий / Поиск в сети).

[![Версия](https://img.shields.io/badge/version-0.5.2-blue)](https://github.com/igorsaevets/chatgpt-slug-monitor/releases)
[![Лицензия](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Tampermonkey](https://img.shields.io/badge/Tampermonkey-готов-00485b)](https://www.tampermonkey.net/)

**Языки:** [English](README.md) · Русский · [中文](README.zh.md)

---

## Проблема

Вы платите за ChatGPT Plus / Pro / Business и в пикере выбираете
**GPT-5.6 с режимом рассуждения «Очень высокий»**. Вы ожидаете, что
каждое сообщение в этом чате ответит именно эта модель.

На практике OpenAI тихо переключает часть диалогов на модель
попроще ([тред сообщества
#1324627](https://community.openai.com/t/ctrl-pop-up-is-a-bug-not-a-feature/1324627)
и многие другие). В интерфейсе написано «5.6 Очень высокий», а бэкенд возвращает
`"model_slug": "gpt-5-6-auto"` или вообще младший тариф. Ответ получается
хуже, а узнать об этом без DevTools и чтения JSON невозможно.

Три конкретные боли:

1. **Тихий даунгрейд.** Вы никогда не видите, какая модель на самом деле
   ответила. Пикер врёт — правду говорит только бэкенд.
2. **Сброс пикера.** Сменил чат, кликнул по ссылке, переоткрыл вкладку — пикер
   сбрасывается на дефолт аккаунта. Приходится перед каждым важным вопросом
   заново выбирать модель, слайдер и поиск в сети.
3. **Нет аудита.** Если нужно доказать коллеге, что GPT был переведён на
   модель подешевле посреди диалога — только скриншоты DevTools. Встроенного
   индикатора нет.

## Решение

Один userscript (~16 КБ, без зависимостей), который делает две вещи:

**1. Показывает правду.**
После каждого send скрипт читает ответ бэкенда ChatGPT и говорит:

- что вы **запросили** (`gpt-5-6-thinking` / high),
- что **получили** (`model_slug` из metadata сообщения ассистента),
- совпало или нет (**✓ Match** — зелёная пунктирная обводка, или **❌ SUBSTITUTED** — красная заливка).

Свёрнутый — это полупрозрачный значок 40 × 40 в правом верхнем углу, еле
заметный. На hover и после send раскрывается в небольшую панель статуса.

**2. Возвращает ваш пресет в один клик.**
Кликаете по иконке мозга или жмёте `Ctrl+Alt+M`, и скрипт:

- открывает пикер модели,
- выбирает **GPT-5.6**,
- двигает слайдер рассуждения на **максимум (Очень высокий)**,
- включает **Поиск в сети**.

Всё. Без трекинга, без телеметрии, без лишних соединений — всё работает в
вашем браузере против собственных эндпоинтов ChatGPT.

## Возможности

- **Компактный полупрозрачный баннер.** 40 × 40 px свёрнутый, ~200 × 170
  раскрытый. Opacity 0.45 свёрнутый → 1 на hover. `backdrop-filter: blur(12px)`
  — эффект матового стекла, не мешает смотреть в страницу.
- **Автодетект темы.** Определяет `html[data-theme="dark"]` /
  `html[data-theme="light"]` (текущий ChatGPT), fallback на `html.dark` и
  `prefers-color-scheme`. Выглядит нормально в обеих темах.
- **Иконка мозга.** Inline SVG line-art (в стиле Lucide), без эмодзи и
  внешних ресурсов. Наследует цвет темы.
- **Зелёная пунктирная обводка при успехе** вместо заливки фона.
  Ненавязчивая визуальная обратная связь.
- **Рабочий хоткей.** `Ctrl+Alt+M` на `window` в capture-фазе с
  `stopImmediatePropagation()`, регистрируется на `document-start` —
  срабатывает ДО того, как ChatGPT проглотит нажатие.
- **Детект подмены модели.** Читает `message.metadata.model_slug` и
  `resolved_model_slug` из `/backend-api/conversation/<id>`.

## Установка

### Tampermonkey (рекомендую, 2 клика)

1. Поставь [Tampermonkey](https://www.tampermonkey.net/) для своего браузера
   (Chrome / Firefox / Edge / Safari / Opera).
2. В Chrome 138+ дополнительно включи **«Разрешить пользовательские скрипты»**:
   правый клик по иконке Tampermonkey → Manage Extension → переключатель ON
   ([Tampermonkey FAQ Q209](https://www.tampermonkey.net/faq.php?locale=en&q=Q209)).
3. Открой ссылку:
   [chatgpt-slug-monitor.user.js](https://raw.githubusercontent.com/igorsaevets/chatgpt-slug-monitor/main/chatgpt-slug-monitor.user.js)
4. Tampermonkey покажет диалог установки → **Install**.
5. Открой `chatgpt.com` — справа сверху появится полупрозрачная иконка мозга.

Автообновление настроено через `@updateURL` / `@downloadURL` на GitHub raw
(Tampermonkey проверяет не чаще раза в сутки).

### Яндекс.Браузер (нужен Tampermonkey Legacy MV2)

В Яндексе нет переключателя «Разрешить пользовательские скрипты», поэтому
обычный Tampermonkey MV3 устанавливает скрипт, но не запускает его
([Tampermonkey #2128](https://github.com/Tampermonkey/tampermonkey/issues/2128)).

Поставь **Tampermonkey Legacy (MV2)**:
<https://chrome.google.com/webstore/detail/tampermonkey-legacy/gcalenpjmijncebpfijmoaglllgpjagf>

Дальше тот же install URL, что и выше.

### Руками

1. Скопируй содержимое `chatgpt-slug-monitor.user.js`.
2. Tampermonkey Dashboard → **+** → вставь → **Ctrl+S**.

## Как пользоваться

- **После каждого send:** chip загорается на 4.5 секунды с результатом
  (зелёная пунктирная обводка — `model_slug` совпал; красная заливка —
  подмена; синяя заливка — ждём).
- **Клик по иконке мозга:** применяет пресет (5.6 / Очень высокий / Поиск).
- **`Ctrl+Alt+M`:** то же самое с клавиатуры.
- **Hover по chip:** раскрывает панель и держит её открытой пока наведено.
- **DevTools → Console:** все действия пишутся под префиксом `[slug-mon]`.

## Как это работает

1. **Загрузка на `document-start`.** Скрипт регистрирует `window.keydown` с
   `{capture: true}` **до** любого скрипта ChatGPT, поэтому хоткей опережает
   обработчики ChatGPT.
2. **Хук на fetch.** Оборачивает `window.fetch`. Когда браузер POST'ит
   `/backend-api/f/conversation/prepare` с `body.model`, скрипт запоминает,
   что было запрошено.
3. **Опрос бэкенда.** Через 2.5 секунды после send скрипт идёт на
   `/backend-api/conversation/<convoId>` с session-токеном пользователя
   (те же credentials, что у страницы), находит последнее assistant-сообщение
   и читает `metadata.model_slug` / `resolved_model_slug`.
4. **Сверка.** Совпало → зелёная пунктирная обводка. Не совпало → красная
   заливка + оба slug'а.
5. **Пресет.** Функция пресета кликает по пикеру, выбирает радио модели по
   тексту, стрелками двигает слайдер effort до `aria-valuemax`, закрывает
   пикер, кликает chip «Поиск в сети».

Никаких внешних соединений, сторонних доменов и хранилищ — всё в памяти
вкладки.

## Приватность

- Нет телеметрии, аналитики, внешних хостов.
- Нет записи в localStorage / cookies.
- Всё состояние — в памяти страницы, живёт до F5.
- Исходник под MIT, аудит ~380 строк занимает 5 минут.

## Совместимость

| Браузер | Статус |
|---|---|
| Chrome 138+ с Tampermonkey (MV3) + «Разрешить пользовательские скрипты» ON | ✅ Протестирован |
| Firefox с Tampermonkey / Violentmonkey | ✅ Ожидается (стандартные API) |
| Edge с Tampermonkey | ✅ Ожидается |
| Яндекс.Браузер | ⚠️ Только через Tampermonkey Legacy (MV2) |
| Safari | ⚠️ Не тестировался (Tampermonkey Safari существует) |

## История изменений

См. [CHANGELOG.md](CHANGELOG.md) (на английском).

## Лицензия

MIT — см. [LICENSE](LICENSE). Иконка мозга — адаптация из
[Lucide](https://lucide.dev/) (ISC).

## Вклад

Issues и PR приветствуются:
<https://github.com/igorsaevets/chatgpt-slug-monitor/issues>

Если OpenAI сменит бэкенд-маршрут (`/backend-api/f/conversation/prepare`,
форму metadata, ARIA-лейблы пикера) — фикс обычно это одна строка селектора.
