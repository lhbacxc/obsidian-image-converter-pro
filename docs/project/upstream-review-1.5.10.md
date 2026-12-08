# 上游 1.5.10 核查记录

核查日期为 **2026-12-08（北京时间）**。本地维护版 `1.4.6.1208` 基于上游 `1.4.6`，仓库根目录的 `manifest.json` 版本为 `1.4.6`。核查时上游最新正式版为 `1.5.10`，于当天 16:30 发布，发布包要求 Obsidian `1.13.6` 或更新版本。以 GitHub 正式 Release 列表和 `1.5.10` 标签源码为准，源码提交为 `0b14ac4df6fbdbaf43865be5904a6b65265918cd`。[上游发布列表](https://github.com/xRyul/obsidian-image-converter/releases)

## 决定暂缓升级

**继续维护当前本地版本。** 这轮上游更新没有本地当前刚需的功能，也尚未完整覆盖日常使用的 fork 扩展。后续有明确需求时，再按[上游升级说明](../../AI升级说明.md)评估同步。

## 1.4.6 之后的 15 个正式版本

| 版本 | 功能变化与 Bug 修复 |
| --- | --- |
| 1.4.7 | WebP、PNG、AVIF 转换可保留 EXIF，可选择移除 GPS 或全部 EXIF。修复 TIFF 旋转方向错误、文件内容与扩展名不符、退回原图时扩展名错误，以及批处理用变大的图片覆盖原图。[发布说明](https://github.com/xRyul/obsidian-image-converter/releases/tag/1.4.7) |
| 1.4.8 | 修复编辑预设后卡片变空、选择卡片时设置页闪烁，以及拖放／粘贴预设记不住所选卡片。[发布说明](https://github.com/xRyul/obsidian-image-converter/releases/tag/1.4.8) |
| 1.4.9 | 修复电子表格单元格粘贴时被当成图片或生成坏链接。更新 HEIC 解码器，修复部分 iPhone 照片转换后出现粉绿方块。[发布说明](https://github.com/xRyul/obsidian-image-converter/releases/tag/1.4.9) |
| 1.4.10 | 修复大型库清理图片对齐缓存时卡死，以及 Windows 上对齐设置被误删。[发布说明](https://github.com/xRyul/obsidian-image-converter/releases/tag/1.4.10) |
| 1.5.0 | 最低 Obsidian 版本提高到 `1.6.6`，更新构建和测试工具，加入 PR 自动检查。[发布说明](https://github.com/xRyul/obsidian-image-converter/releases/tag/1.5.0) |
| 1.5.1 | 标注编辑器新增马赛克。修复重做后无法立即撤销，以及多选对象移动后重做位置错误。[发布说明](https://github.com/xRyul/obsidian-image-converter/releases/tag/1.5.1) |
| 1.5.2 | `{MD5:image}` 按实际图像内容计算，可用于命名及复用相同图片，解决不同截图得到相同哈希的问题。设置内的模板预览改为暂停输入后刷新。[发布说明](https://github.com/xRyul/obsidian-image-converter/releases/tag/1.5.2) |
| 1.5.3 | 桌面端库内图片右键新增「使用系统默认应用打开」。[发布说明](https://github.com/xRyul/obsidian-image-converter/releases/tag/1.5.3) |
| 1.5.4 | 标注、裁剪或同格式压缩保存后只刷新目标图片，修复长笔记跳到顶部。转换格式时需改写链接，仍可能跳动。[发布说明](https://github.com/xRyul/obsidian-image-converter/releases/tag/1.5.4) |
| 1.5.5 | 裁剪新增四角透视校正，默认附件目录兼容 Custom Attachment Location 等插件。修复标注预设颜色边框残留。`{platform}` 改用操作系统名称，移除 `{useragent}`。[发布说明](https://github.com/xRyul/obsidian-image-converter/releases/tag/1.5.5) |
| 1.5.6 | 修复图片对齐在滚动、笔记移动或部分主题下失效，以及文字环绕挡住点击、窄窗口缩放变形、编辑时页面跳动。修复独立窗口中的裁剪和标注交互，以及 Obsidian `1.15` 下标注窗口关不掉的问题。[发布说明](https://github.com/xRyul/obsidian-image-converter/releases/tag/1.5.6) |
| 1.5.7 | 重做设置页，支持设置搜索和关闭拖放／粘贴接管，处理弹窗独立保存原图回退选项。修复单张转换参数串改导入预设、手动转换被跳过规则拦住。最低 Obsidian 版本提高到 `1.13.6`。[发布说明](https://github.com/xRyul/obsidian-image-converter/releases/tag/1.5.7) |
| 1.5.8 | 修复标注时首次按空格拖动误画选框，以及隐藏图片说明时误删 `alt` 文本。跳过说明的扩展名设置即时生效。[发布说明](https://github.com/xRyul/obsidian-image-converter/releases/tag/1.5.8) |
| 1.5.9 | 恢复 `{directory}`，可按笔记所在目录组织附件。修复一级子目录中 `{grandparentfolder}` 报错导致无法保存，以及目录预览多出斜杠。[发布说明](https://github.com/xRyul/obsidian-image-converter/releases/tag/1.5.9) |
| 1.5.10 | 修复右键修改说明或尺寸时误改同一行其他图片、Markdown/Wiki 混用或相似文件名时匹配错图，以及阅读模式下改动不保存。修复剪切或删除后残留链接、误删相邻正文。带 `./` 的同一条 Markdown 链接也不再重复计数。[发布说明](https://github.com/xRyul/obsidian-image-converter/releases/tag/1.5.10) |

## 与本地扩展的对照

| 本地扩展 | 上游 `1.5.10` 的覆盖情况 |
| --- | --- |
| 非图片附件右键菜单 | **未覆盖。** 上游右键增强针对图片。PDF、音频、视频附件的重命名、复制文件、定位及删除菜单仍由 fork 提供。[上游菜单实现](https://github.com/xRyul/obsidian-image-converter/blob/1.5.10/src/ContextMenu.ts) |
| Markdown 相对路径去掉 `./` | **未覆盖。** 上游仍为同级或子目录生成带 `./` 的相对路径。`1.5.10` 修复的是右键编辑时的链接重复计数。[上游链接格式实现](https://github.com/xRyul/obsidian-image-converter/blob/1.5.10/src/LinkFormatter.ts) |
| 左键点击图片放大预览 | **未覆盖。** 上游有笔记内缩放和在新窗口打开。本地的遮罩预览可独立开关，滚轮缩放和拖动平移只改变预览。[上游缩放实现](https://github.com/xRyul/obsidian-image-converter/blob/1.5.10/src/ImageResizer.ts) |
| 命令面板插入附件后自动命名／压缩 | **未覆盖。** 上游自动导入走编辑器拖放和粘贴事件，无本地 `vault.on('create')` 兜底。`1.5.5` 更新的是拖贴图片的保存目录兼容性。[上游导入实现](https://github.com/xRyul/obsidian-image-converter/blob/1.5.10/src/main.ts) |
| GIF、PDF 等保留原始内容与扩展名，按预设命名 | **部分重合。** 上游 `1.4.6` 已可通过转换预设的 `Skip Patterns` 跳过受支持图片的转换并继续命名，可手动配置 `*.gif`。自动保留 GIF 原样、给 PDF 等非图片按预设命名，仍由 fork 提供。[1.4.6 导入实现](https://github.com/xRyul/obsidian-image-converter/blob/1.4.6/src/main.ts) · [1.5.10 导入实现](https://github.com/xRyul/obsidian-image-converter/blob/1.5.10/src/main.ts) |

若以后同步此版本，附件导入需要同时验证本地的三条入口、GIF／非图片命名，以及上游的表格粘贴放行、原图回退和 EXIF 处理。点击放大的独立开关需适配 `1.5.7` 拆分后的上游设置模块，并验证关闭笔记内缩放时仍能预览。
