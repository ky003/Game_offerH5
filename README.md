# 已读不回：求职大冒险（H5 版）

从原版 Godot 4.8 项目 `已读不回_求职大冒险` 一比一移植的纯静态 HTML5 / CSS / JS 版本。无需构建、无外部依赖，直接打开即可游玩。

## 本地游玩

直接双击打开 `index.html` 即可（支持 `file://` 本地运行，也支持 `https://` 静态托管）。

快捷键：
- `M`：静音 / 取消静音
- `Esc`：关闭当前最顶层弹窗

## 部署到 GitHub Pages

将本文件夹内的全部文件（`index.html`、`styles.css`、`data.js`、`audio.js`、`state.js`、`app.js`、`assets/`）上传到仓库对应子目录即可直接访问游玩。

## 相比原版 Godot Web 导出的轻量优化

- **零构建 / 秒开**：去除了原版约 43 MB 的 `index.wasm` 与 17 MB 的 `NotoSansSC-VF.ttf`，改为系统 CJK 字体栈与纯原生 JS。
- **Web Audio API 合成音效**：实时合成全部 12 种音效，避免本地 `file://` 加载外部音频失败，同时支持静音记忆。
- **自动存档**：使用浏览器 `localStorage`（键名 `read_no_reply_save_v1`）持久化保存历史战绩与图鉴进度。
- **手机竖屏优先 + PC 居中适配**：`max-width: 720px` 绘图桌纸张质感布局，手机端全屏、电脑端自动居中显示。
