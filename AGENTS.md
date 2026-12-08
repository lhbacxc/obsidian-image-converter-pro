# Image Converter Pro 项目指令

## 阅读入口

- 日常开发从[项目入门指南](./docs/project/index.md)开始，按修改位置索引找对应源码和测试。
- 同步上游前，按[上游升级说明](./AI升级说明.md)核对四项自定义能力、合并流程和 Windows 验证基线。
- 本地 `./.codegraph/` 索引可用时优先用它定位实现和调用链。按索引的新鲜度提示补读源码。

## 开发约定

- 这是 TypeScript Obsidian 插件。插件 ID 为 `image-converter`，测试库安装目录按 `./manifest.json` 中的 ID 命名。
- TypeScript 功能模块沿用现有命名，类和主要模块使用 PascalCase，方法、函数和变量使用 camelCase。测试文件使用 `*.test.ts`。
- 修改设置时同步检查默认值、设置界面和 `loadSettings()` 对旧配置的读取。使用 Obsidian 的 `loadData()` 和 `saveData()` 持久化插件设置。
- 修改 UI 时考虑实时预览、阅读模式和独立窗口。用节点的 `ownerDocument` 或 Obsidian 的 `activeDocument` 获取文档，把短生命周期的菜单监听注册到 `Menu` 实例。
- 修改图片导入时同时检查拖放、粘贴和 `vault.on('create')` 三条入口，保留插件自身写入的去重标记。修改附件路径时检查同名冲突、Windows 路径校验和笔记引用。
- 新增文档使用中文，文件路径使用相对路径。遵循 `./.editorconfig`，文本用 UTF-8，新文件用 LF。单次写入工具调用最多 300 行、12,000 字符。
- 本地命令使用 PowerShell，优先 `pwsh`。PowerShell 脚本开头设置控制台和默认读写编码为 UTF-8，并设置 `$ErrorActionPreference = 'Stop'`。文本读写显式指定 `-Encoding UTF8`。

## 构建与验证

- 在仓库根目录使用 `npm ci` 安装锁定依赖，使用 `npm run dev` 监听开发构建，使用 `npm run build` 做生产构建和 TypeScript 检查。
- 用 `npm test --` 加测试文件的相对路径验证受影响模块。运行全量 `npm test` 和 `npm run lint` 时，对照升级说明里的 Windows 基线报告差异。
- 用独立测试库验证 Obsidian 内的交互或文件写回。`npm run build:copy` 会重建目标插件目录，目录中原有的设置数据也会被移除。

## 文档维护

- 架构、环境、构建、测试或目录职责变化时，先更新项目入门指南。fork 行为、上游适配步骤或已验证基线变化时，同步上游升级说明。
- 本文件维护项目级执行规则和文档入口。把已经核实的详细事实写到对应文档，保留已有有效规则和人工维护内容。
