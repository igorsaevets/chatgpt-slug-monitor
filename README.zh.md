# ChatGPT Slug Monitor + Model Lock

> 识别 ChatGPT 静默降级：每条回复后显示实际使用的 `model_slug`。
> 一键或 `Ctrl+Alt+M` 恢复预设（5.6 / 高推理 / 网络搜索）。

[![版本](https://img.shields.io/badge/version-0.5.7-blue)](https://github.com/igorsaevets/chatgpt-slug-monitor/releases)
[![许可证](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Tampermonkey](https://img.shields.io/badge/Tampermonkey-就绪-00485b)](https://www.tampermonkey.net/)

**语言:** [English](README.md) · [Русский](README.ru.md) · 中文

---

## 问题

您付费使用 ChatGPT Plus / Pro / Business，并在模型选择器中选择
**GPT-5.6 + 高推理强度**。您期望该会话中的每条消息都由这个模型来回答。

但 OpenAI 会静默将部分对话路由到更便宜的模型
（[社区讨论
#1324627](https://community.openai.com/t/ctrl-pop-up-is-a-bug-not-a-feature/1324627)
以及许多其他案例）。界面依然显示"5.6 高"，但后端返回的是
`"model_slug": "gpt-5-6-auto"` 或更低的等级。回答质量下降，
但是不打开浏览器开发工具查看 JSON 就无从知晓。

三个具体痛点：

1. **静默降级。** 您永远看不到实际是哪个模型在回答。选择器在撒谎，
   只有后端的响应才说真话。
2. **选择器重置。** 切换对话、点击链接、重新打开标签页 —— 选择器都会
   回到账号默认值。每次重要提问之前都要重新选择模型、滑块和网络搜索。
3. **没有审计。** 如果您要向同事证明 GPT 在对话中途被切换到便宜的模型，
   只能靠 DevTools 截图。内置没有任何指示器。

## 解决方案

一个用户脚本（约 40 KB，无依赖），做两件事：

**1. 显示真相。**
每次发送后，脚本读取 ChatGPT 自己的后端响应，告诉您：

- 您**请求了什么**（`gpt-5-6-thinking` / high），
- 您**得到了什么**（助手消息 metadata 中的 `model_slug`），
- 两者是否一致（**✓ Match** —— 绿色虚线轮廓；**❌ SUBSTITUTED** —— 红色填充）。

折叠状态下是右上角 40 × 40 的半透明图标，几乎看不见。
悬停或发送后展开为小型状态面板。

**2. 一键恢复预设。**
点击大脑图标或按 `Ctrl+Alt+M`，脚本会：

- 打开模型选择器，
- 选择 **GPT-5.6**，
- 将推理强度滑块移动到**最大（高）**，
- 开启**网络搜索**。

就这些。不追踪、不收集遥测、不建立额外连接 —— 一切都在您的浏览器中
对着 ChatGPT 自己的接口运行。

## 功能

- **紧凑的半透明横幅。** 折叠 40 × 40 px，展开约 200 × 170。
  Opacity 0.45 折叠 → 1 悬停。`backdrop-filter: blur(12px)` 磨砂玻璃效果，
  不遮挡页面。
- **主题自适应。** 自动识别 `html[data-theme="dark"]` /
  `html[data-theme="light"]`（当前 ChatGPT），回退到 `html.dark` 和
  `prefers-color-scheme`。两种主题下显示效果都正常。
- **大脑图标触发器。** 内联线条艺术 SVG（Lucide 风格），无 emoji，
  无外部资源。继承主题颜色。
- **成功时显示绿色虚线轮廓**，而非背景填充。不打扰的视觉确认。
- **可用的热键。** 在 `document-start` 阶段，以 capture phase + 
  `stopImmediatePropagation()` 方式在 `window` 上注册 `Ctrl+Alt+M` —— 
  在 ChatGPT 自己的键盘处理器之前触发。
- **模型替换检测。** 从 `/backend-api/conversation/<id>` 读取
  `message.metadata.model_slug` 和 `resolved_model_slug`。

## 安装

### Tampermonkey（推荐，两次点击）

1. 为您的浏览器安装 [Tampermonkey](https://www.tampermonkey.net/)
   （Chrome / Firefox / Edge / Safari / Opera）。
2. 在 Chrome 138+ 中还需要启用**"允许用户脚本"**：
   右键 Tampermonkey 图标 → 管理扩展 → 打开开关
   （[Tampermonkey FAQ Q209](https://www.tampermonkey.net/faq.php?locale=en&q=Q209)）。
3. 打开安装链接：
   [chatgpt-slug-monitor.user.js](https://raw.githubusercontent.com/igorsaevets/chatgpt-slug-monitor/main/chatgpt-slug-monitor.user.js)
4. Tampermonkey 显示安装对话框 → **Install**。
5. 打开 `chatgpt.com` —— 右上角出现一个半透明的大脑图标。

自动更新通过 `@updateURL` / `@downloadURL` 指向 GitHub raw URL
（Tampermonkey 每天最多检查一次）。

### Yandex 浏览器（需要 Tampermonkey Legacy MV2）

Yandex 没有"允许用户脚本"开关，所以常规 Tampermonkey MV3 安装脚本但无法运行
（[Tampermonkey #2128](https://github.com/Tampermonkey/tampermonkey/issues/2128)）。

改为安装 **Tampermonkey Legacy (MV2)**：
<https://chrome.google.com/webstore/detail/tampermonkey-legacy/gcalenpjmijncebpfijmoaglllgpjagf>

然后使用上面相同的安装链接。

### 手动安装

1. 复制 `chatgpt-slug-monitor.user.js` 的原始内容。
2. Tampermonkey Dashboard → **+** → 粘贴 → **Ctrl+S**。

## 使用

- **每次发送后：** 图标点亮 4.5 秒显示结果
  （绿色虚线轮廓 = `model_slug` 匹配；红色填充 = 被替换；
  蓝色填充 = 等待中）。
- **点击大脑图标：** 应用预设（5.6 / 高 / 网络搜索）。
- **`Ctrl+Alt+M`：** 从键盘执行同样操作。
- **悬停图标：** 展开面板，悬停期间保持展开。
- **DevTools → Console：** 所有操作都记录在 `[slug-mon]` 前缀下。

## 工作原理

1. **`document-start` 启动。** 脚本在**任何 ChatGPT 脚本运行之前**
   使用 `{capture: true}` 在 `window.keydown` 上注册，让热键抢在
   ChatGPT 自己的处理器之前触发。
2. **Fetch 钩子。** 包装 `window.fetch`。当浏览器 POST 真正的发送请求
   `/backend-api/f/conversation` 时，脚本记录 `model`、`thinking_effort`
   和新消息的 id。（`/f/conversation/prepare` 是 ChatGPT 在输入框每次变化时
   发出的预热请求，会被忽略。）
3. **回答检查。** 回复流结束后，使用用户的会话 token 请求一次
   `/backend-api/conversation/<convoId>`（与页面相同的 credentials），
   读取该消息 id 之下的 assistant 消息的 `metadata.model_slug` /
   `thinking_effort`。
4. **比较。** 匹配 → 绿色虚线轮廓。不匹配 → 红色填充 + 两个 slug。
5. **预设。** 预设函数点击选择器、按文本选择模型单选框、用键盘箭头
   将效力滑块移到 `aria-valuemax`、关闭选择器、点击"网络搜索"芯片。

没有远程调用和第三方域名 —— 只访问 ChatGPT 自己的接口。

## 隐私

- 无遥测、无分析、无外部主机连接。
- 不读写 cookies。`localStorage` 只保存目标模型、学到的最高推理强度和最新模型名，
  以及最近 50 次发送的日志（`__slug_monitor_*` 键）；`__slugMonLogClear()` 清除日志。
- 源码 MIT 许可，约 800 行，可自行审计。

## 兼容性

| 浏览器 | 状态 |
|---|---|
| Chrome 138+ 与 Tampermonkey (MV3) + "允许用户脚本"开启 | ✅ 已测试 |
| Firefox 与 Tampermonkey / Violentmonkey | ✅ 预期可用（标准 API） |
| Edge 与 Tampermonkey | ✅ 预期可用 |
| Yandex 浏览器 | ⚠️ 需要 Tampermonkey Legacy (MV2) |
| Safari | ⚠️ 未测试（Tampermonkey Safari 存在） |

## 更新日志

见 [CHANGELOG.md](CHANGELOG.md)（英文）。

## 许可证

MIT —— 见 [LICENSE](LICENSE)。大脑图标改编自
[Lucide](https://lucide.dev/)（ISC）。

## 贡献

欢迎 Issue 和 PR：
<https://github.com/igorsaevets/chatgpt-slug-monitor/issues>

如果 OpenAI 更改后端路由（`/backend-api/f/conversation/prepare`、
assistant 消息的 metadata 结构、选择器 ARIA 标签），修复通常只需要
一行选择器更改。
