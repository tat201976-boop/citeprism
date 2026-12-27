# 知识棱镜 CitePrism

> **论文太多看不完，注意力却很有限。**  
> CitePrism 是一个免费、本地优先、开箱即用的**通用文献知识网络内核**——帮你把几百篇杂乱文献升维成一张清晰的地图，3 秒看清“先读哪几篇、谁更值得信、新论文 B 相比 A 到底改了什么”。

🌐 **在线直接体验**：https://tat201976-boop.github.io/citeprism/  
（无需登录、无需安装、无需服务器、不填 API Key 即可使用全部核心功能）

## 核心特性

1. **多知识库管理（IndexedDB 本地持久化）**
   - 内置「计算化学示范库」（254 篇 OpenAlex 真实文献，1955–2026）开箱即用。
   - 支持新建空白库、切换、重命名、删除、一键导出/导入 `.json` 共享库包（发给师弟师妹或课题组即导入）。
2. **通用导入中心（支持任意学科）**
   - 拖拽 / 粘贴导入：`.bib` (BibTeX)、`.ris` (Zotero / EndNote / WoS)、`.csv / .tsv`、纯 **DOI / OpenAlex ID 列表**、`.json` 共享库包。
   - **按主题词直连 OpenAlex 建库**：输入任意英文关键词（如 `CRISPR gene editing`、`solid-state battery`、`RAG LLM`），一键拉取经典高引 + 2020–2026 前沿论文并自动聚类。
   - 联网自动补全被引数、FWCI、期刊 `2yr_mean_citedness`（Cited IF 代理）、作者 `h-index` 与 `Author IF`、摘要与真实引用关联边；离线环境下自动回退为本地元数据解析。
3. **三维影响力榜单（抗论文过载）**
   - **关键词 / 被引 IF** · **作者 IF** · **论文 IF**（综合意义分 / 总被引 / 年均被引 / 期刊 IF / 作者 h / 最新 / 最古）。
   - 支持 **`★ 只看必读`** 与每个话题自动生成的 **「💡 先读这 3 篇」**（奠基 / 综述 / 前沿）。
4. **A → B 双视角关注度锚定**
   - 中心论文 **A** 同时连线多个关联话题（词法匹配 + 1-hop 真实引文邻域传播），气泡大小与连线粗细编码关注度。
   - 单击关联论文 **B** 时，默认显示 **B 在原话题 T 的关注度** 与 **零成本结构化增量对比卡（Delta Card）**；双击或点击按钮即可切换为 **B 的相关论文网络**。
5. **全库可编辑 + 个人阅读工作流**
   - 新增/编辑/删除论文、手动钉选所属话题、自定义话题颜色与关键词匹配规则、一键重新聚类。
   - 每篇论文支持阅读状态（`未读` / `★必读` / `精读中` / `已读` / `⚠避坑/存疑`）与自动保存的个人批注。
6. **可选 BYOK 大模型解读**
   - **不填任何 API Key 即可使用 90% 核心功能**。
   - 需要 AI 深度总结（30 秒必读判断 / A→B 增量解读卡）时，可在「设置」自行填写 OpenAI 兼容接口（DeepSeek / OpenAI / Gemini / 本地 Ollama），Key 仅存于本机浏览器 `localStorage`。

## 目录结构

```text
citeprism-kernel/
├── index.html              # 零构建独立单文件版（可直接部署到 GitHub Pages / Cloudflare Pages）
├── src/
│   ├── kernel.js           # 纯领域无关核心引擎（解析器 / OpenAlex 补全 / 自动聚类 / 传播 / IndexedDB）
│   └── template.html       # 交互式前端界面
├── data/
│   └── demo_compchem.json  # 默认内置示范库（OpenAlex 真实数据）
├── build.py                # 打包脚本（修改 src/ 后运行 python3 build.py）
└── README.md
```

## 免费部署（成本 ¥0）

将本目录中的 `index.html` 直接上传至 **GitHub Pages** 或 **Cloudflare Pages** 即可变成在线工具；所有用户数据都在各自浏览器的 `IndexedDB` 中运行，不占用你的服务器和数据库。

## 数据来源与许可

元数据与引文补全默认基于 [OpenAlex](https://openalex.org/)（CC0），请遵守其条款（https://help.openalex.org/）。`2yr_mean_citedness` 用作期刊 Cited IF 与作者 Author IF 代理指标。
