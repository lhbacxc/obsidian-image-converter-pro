# Image Converter Pro 项目入门指南

Image Converter Pro 是运行在 Obsidian 中的图片转换插件，可以压缩、转码、调整尺寸、批量处理和标注笔记图片。本 fork 还扩展了非图片附件菜单、Markdown 相对链接、点击放大预览和命令面板插入图片的处理。插件显示名称和安装 ID `image-converter` 由 [manifest.json](../../manifest.json) 管理。

## 技术栈

- TypeScript 5.9 与 Obsidian API 负责插件生命周期、编辑器和 Vault 操作。图片处理使用 Canvas 和随源码打包的 HEIC、TIFF 解码器，图片标注使用 Fabric.js。
- esbuild 0.25 从 `./src/main.ts` 打包 CommonJS 插件。TypeScript 和打包目标为 ES2024，发布包使用 `main.js`、`manifest.json` 和 `styles.css`。
- Vitest 3.2 在 happy-dom 中运行 `./tests/unit/` 和 `./tests/integration/` 的 `*.test.ts`。测试将 `obsidian` 映射到本地 mock，共用测试初始化与样本工厂。[测试配置](../../vitest.config.ts)

## 开发命令

从仓库根目录运行。发布工作流配置为 Node.js 20。使用 20.x 时选 20.19.0 或更新的 20.x 补丁版，以满足锁定的 Vite 与 Faker 的 Node 版本约束。本次 Windows 复核使用 Node.js 24.14.1 和 npm 11.11.0。[依赖锁文件](../../package-lock.json)

| 任务 | 命令 |
| --- | --- |
| 安装锁定的依赖 | `npm ci` |
| 监听源码并生成开发构建 | `npm run dev` |
| 生产构建 | `npm run build`，先执行 `tsc -noEmit`，再生成 `./build/` |
| 全量测试 | `npm test` |
| 运行单个测试文件 | `npm test -- tests/integration/main/CreateHandler.test.ts` |
| 覆盖率 | `npm run test:coverage`，报告写到 `./coverage/`，阈值见 [vitest.config.ts](../../vitest.config.ts) |
| 源码检查 | `npm run lint`，覆盖 `./src/` 下的 TypeScript |

手动安装时，把 `./build/` 中的 `main.js`、`manifest.json`、`styles.css` 复制到测试库的插件目录，再在 Obsidian 中加载插件。仓库也提供构建并复制命令，下方是相邻测试库的示例。

```powershell
npm run build:copy -- --pluginsDir '../plugin-testing-vault/.obsidian/plugins'
```

复制脚本按 `manifest.json` 的 ID 重建目标插件目录，原有 `data.json` 会随该目录被移除。通过 `--pluginsDir` 指向独立测试库的插件目录。[复制脚本](../../scripts/copy-to-testing-vault.mjs)

## 架构与图片导入流程

1. Obsidian 调用 `ImageConverterPlugin.onload()` 加载设置和设置页。插件在工作区布局就绪后初始化图片处理组件，并注册编辑器、文件菜单和 Vault 事件。[插件入口](../../src/main.ts)
2. 拖放与粘贴共用 `importEditorAttachments()`。命令面板插入附件先由 Obsidian 创建文件，再由 Vault 的 `create` 监听等待当前 Markdown 笔记的引用。含有全局排除项的混合拖放或粘贴交给 Obsidian 导入，其他附件创建成功后仍可走 `create` 兜底。
3. 文件名和目录按各自的预设计算。GIF、非转换支持格式和命中转换排除项的附件保留原始字节、扩展名，并继续应用文件名预设。全局排除项完全交给 Obsidian。需要转换的图片由 `ImageProcessor` 编码，PNGQUANT 和 AVIF 分别依赖 pngquant 和 FFmpeg。
4. 拖放与粘贴用 `createImportedAttachment()` 写入并标记自建路径，图片用 `LinkFormatter` 生成链接，其他附件用 Obsidian 的 `fileManager.generateMarkdownLink()`。命令面板插入附件通过 `fileManager.renameFile()` 更新引用，仅在转换后写回内容。批处理入口以笔记、目录或全库为作用域，也处理 Canvas 引用。

## 修改位置索引

| 任务 | 主要源码 | 测试入口 |
| --- | --- | --- |
| 导入事件、去重、生命周期 | [main.ts](../../src/main.ts) | [integration/main](../../tests/integration/main) |
| 图片格式、压缩和外部编码器 | [ImageProcessor.ts](../../src/ImageProcessor.ts)、[SupportedImageFormats.ts](../../src/SupportedImageFormats.ts) | [unit/image](../../tests/unit/image)、[integration/image](../../tests/integration/image) |
| 文件夹、重命名、模板变量和链接 | [FolderAndFilenameManagement.ts](../../src/FolderAndFilenameManagement.ts)、[VariableProcessor.ts](../../src/VariableProcessor.ts)、[LinkFormatter.ts](../../src/LinkFormatter.ts) | [unit/pathing](../../tests/unit/pathing)、[unit/variables](../../tests/unit/variables)、[unit/links](../../tests/unit/links) |
| 配置字段和预设界面 | [ImageConverterSettings.ts](../../src/ImageConverterSettings.ts)、[PresetSelectionModal.ts](../../src/PresetSelectionModal.ts) | [unit/settings](../../tests/unit/settings)、[integration/modals](../../tests/integration/modals) |
| 右键、缩放、对齐、标注等交互 | [ContextMenu.ts](../../src/ContextMenu.ts)、[ImageResizer.ts](../../src/ImageResizer.ts)、[ImageAlignmentManager.ts](../../src/ImageAlignmentManager.ts)、[ImageAnnotation](../../src/ImageAnnotation)、[styles.css](../../styles.css) | [integration/ui](../../tests/integration/ui) |
| 按笔记、目录或全库批处理 | [BatchImageProcessor.ts](../../src/BatchImageProcessor.ts)、[ProcessCurrentNote.ts](../../src/ProcessCurrentNote.ts)、[ProcessFolderModal.ts](../../src/ProcessFolderModal.ts)、[ProcessAllVaultModal.ts](../../src/ProcessAllVaultModal.ts) | [integration/batch](../../tests/integration/batch)、[integration/scope](../../tests/integration/scope) |

导入和批处理使用 `async/await` 调用 Obsidian API。用户可见的失败通常通过 `Notice` 提示，诊断信息写入控制台。修改时优先复用既有预设、路径和链接规则。[项目指令](../../AGENTS.md)

## 回归与发布

- Windows 全量测试和 lint 的已知失败集中记录在[上游升级说明的验证基线](../../AI升级说明.md#windows-验证基线)。
- 需要验收真实 Obsidian 行为时，在独立测试库检查受影响的交互和文件写回。性能检查脚本通过 Obsidian CLI 运行，在测试库的 `_pi/` 下创建测试数据。[P95 脚本说明](../../scripts/p95/README.md)
- 日常分支为 `main`，跟踪 `origin/main`。同步上游使用 `upstream/main`。近期提交混用简短中文和 `docs:`、`fix:`、`feat:` 等前缀，PR 合并策略待维护者确认。
- 推送版本标签会触发草稿发布构建，发布正式 Release 后再同步版本文件。`npm run pre-release` 会创建并推送版本标签，属于发布操作。[构建草稿](../../.github/workflows/build-draft-release.yml) · [同步版本](../../.github/workflows/sync-manifest.yml)
