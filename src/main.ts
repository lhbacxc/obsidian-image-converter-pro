import {
    Plugin,
    Editor,
    Platform,
    Notice,
    TFile,
    TFolder,
    EditorPosition,
    MarkdownView
} from "obsidian";
import { SupportedImageFormats } from "./SupportedImageFormats";
import { FolderAndFilenameManagement } from "./FolderAndFilenameManagement";
import { ImageProcessor } from "./ImageProcessor";
import { VariableProcessor } from "./VariableProcessor";
import { LinkFormatPreset } from "./LinkFormatSettings";
import { LinkFormatter } from "./LinkFormatter";
import { NonDestructiveResizePreset } from "./NonDestructiveResizeSettings";
import { ContextMenu } from "./ContextMenu";
// import { ImageAlignment } from './ImageAlignment';
import { ImageAlignmentManager } from './ImageAlignmentManager';
import { ImageResizer } from "./ImageResizer";
import { BatchImageProcessor } from "./BatchImageProcessor";
import { ProcessSingleImageModal } from "./ProcessSingleImageModal";
import { ProcessFolderModal } from "./ProcessFolderModal";
import { ProcessCurrentNote } from "./ProcessCurrentNote";
import { ProcessAllVaultModal } from "./ProcessAllVaultModal"
import { ImageCaptionManager } from "./ImageCaptionManager"

// Settings tab and all DEFAULTS
import {
    ImageConverterSettings,
    DEFAULT_SETTINGS,
    ImageConverterSettingTab,
    ConversionPreset,
    FilenamePreset,
    FolderPreset,
    ConfirmDialog
} from "./ImageConverterSettings";

import { PresetSelectionModal } from "./PresetSelectionModal";

export default class ImageConverterPlugin extends Plugin {
    settings!: ImageConverterSettings;

    // Check supported image formats
    supportedImageFormats!: SupportedImageFormats;
    // Handle image management
    folderAndFilenameManagement!: FolderAndFilenameManagement;
    // Handle image processing
    imageProcessor!: ImageProcessor;
    // Handle variable processing
    variableProcessor!: VariableProcessor;
    // linkFormatSettings: LinkFormatSettings;     // Link format - it is initialised via ImageConverterSettings
    // Link formatter
    linkFormatter!: LinkFormatter;
    // Context menu
    contextMenu: ContextMenu | null = null;
    // Alignment
    // imageAlignment: ImageAlignment | null = null;
    ImageAlignmentManager: ImageAlignmentManager | null = null;
    // drag-resize
    imageResizer: ImageResizer | null = null;
    // batch processing
    batchImageProcessor!: BatchImageProcessor;
    // Single Image Modal
    processSingleImageModal?: ProcessSingleImageModal;
    // Process whole fodler
    processFolderModal?: ProcessFolderModal;
    // Processcurrent note/canvas
    processCurrentNote?: ProcessCurrentNote;
    // ProcessAllVault
    processAllVaultModal?: ProcessAllVaultModal;
    // captions
    captionManager?: ImageCaptionManager;
    
    // 插件自身通过 createBinary 创建的文件路径集合，用于 vault.on('create') 过滤，
    // 避免 create 兜底重复处理插件自己走 drop/paste 路径创建的文件。
    private selfCreatedPaths: Set<string> = new Set();
    // 正在处理中的文件路径集合，防止并发重复触发同一文件的 create 处理。
    private processingPaths: Set<string> = new Set();

    private updateBodyStateClasses() {
        activeDocument.body.classList.toggle(
            'image-converter-disable-native-image-selection',
            this.settings.disableObsidianImageSelectionOnClick
        );
    }

    private attachImageResizerToMarkdownView(markdownView: MarkdownView, refreshLayout = false) {
        if (
            (!this.settings.isImageResizeEnbaled && !this.settings.enableImageClickZoom) ||
            !this.imageResizer
        ) return;

        if (refreshLayout) {
            this.imageResizer.onLayoutChange(markdownView);
            return;
        }

        this.imageResizer.onActiveViewChange(markdownView);
    }

    private attachImageResizerToActiveView(refreshLayout = false) {
        if (
            (!this.settings.isImageResizeEnbaled && !this.settings.enableImageClickZoom) ||
            !this.imageResizer
        ) return;

        const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (activeView) {
            this.attachImageResizerToMarkdownView(activeView, refreshLayout);
            return;
        }

        this.imageResizer.detachView();
    }

    private registerImageResizerWorkspaceEvents() {
        if (!this.settings.isImageResizeEnbaled && !this.settings.enableImageClickZoom) return;

        this.registerEvent(
            this.app.workspace.on('file-open', (file) => {
                if (!file) {
                    this.imageResizer?.detachView();
                    return;
                }

                this.attachImageResizerToActiveView();
            })
        );

        this.registerEvent(
            this.app.workspace.on('active-leaf-change', (leaf: { view?: unknown } | null) => {
                const markdownView = leaf?.view instanceof MarkdownView
                    ? leaf.view
                    : this.app.workspace.getActiveViewOfType(MarkdownView);

                if (markdownView) {
                    this.attachImageResizerToMarkdownView(markdownView);
                    return;
                }

                this.imageResizer?.detachView();
            })
        );
    }

    async onload() {
        await this.loadSettings();
        this.updateBodyStateClasses();
        this.addSettingTab(new ImageConverterSettingTab(this.app, this));

        // Initialize core components immediately
        this.supportedImageFormats = new SupportedImageFormats(this.app);

        // Captions are time-sensitive
        if (this.settings.enableImageCaptions) {
            this.captionManager = new ImageCaptionManager(this);
            this.register(() => this.captionManager?.cleanup());
        }


        // Initialize ImageAlignment early since it's time-sensitive
        if (this.settings.isImageAlignmentEnabled) {
            this.ImageAlignmentManager = new ImageAlignmentManager(
                this.app,
                this,
                this.supportedImageFormats,
            );
            await this.ImageAlignmentManager.initialize();

            // This helps when opening into note with alignments set and fires less often than e.g. active-leaf-change
            this.registerEvent(
                this.app.workspace.on('file-open', (file) => {
                    if (file) {
                        this.ImageAlignmentManager?.applyAlignmentsToNote(file.path)
                            .catch((err) => {
                                const errorMessage = err instanceof Error ? err.message : String(err);
                                console.error('Failed to apply alignments on file-open:', errorMessage);
                            });

                        if (this.settings.enableImageCaptions) {
                            this.captionManager?.refresh();
                        }
                    }
                })
            );
        }



        // Wait for layout to be ready before initializing view-dependent components
        this.app.workspace.onLayoutReady(() => {
            this.initializeComponents().catch((err) => {
                console.error('Failed to initialize components:', err);
                //eslint-disable-next-line
                new Notice('Image Converter: Failed to initialize. Check console for details.');
            });

            this.registerImageResizerWorkspaceEvents();

            // Apply Image Alignment and Resizing when switching Live to Reading mode etc.
            if (
                this.settings.isImageAlignmentEnabled ||
                this.settings.isImageResizeEnbaled ||
                this.settings.enableImageClickZoom
            ) {
                this.registerEvent(
                    this.app.workspace.on('layout-change', () => {
                        if (this.settings.isImageAlignmentEnabled) {
                            const currentFile = this.app.workspace.getActiveFile();
                            if (currentFile) {
                                this.ImageAlignmentManager?.applyAlignmentsToNote(currentFile.path)
                                    .catch((err) => {
                                        const errorMessage = err instanceof Error ? err.message : String(err);
                                        console.error('Failed to apply alignments on layout-change:', errorMessage);
                                    });
                            }
                        }

                        if (this.settings.isImageResizeEnbaled || this.settings.enableImageClickZoom) {
                            this.attachImageResizerToActiveView(true);
                        }

                        if (this.settings.enableImageCaptions) {
                            this.captionManager?.refresh();
                        }
                        
                    })
                );
            }
            
            // // Prevent link from showing up
            // const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
            // if (!activeView) return;

            // this.registerDomEvent(activeView.contentEl, 'click', (evt: MouseEvent) => {
            //     const target = evt.target as HTMLElement;
            //     if (target.tagName === 'IMG') {
            //         evt.preventDefault();
            //         evt.stopPropagation();
            //     }
            // }, true);

        });
    }

    async initializeComponents() {

        // Initialize base components first
        this.variableProcessor = new VariableProcessor(this.app, this.settings);
        this.linkFormatter = new LinkFormatter(this.app);
        this.imageProcessor = new ImageProcessor(this.supportedImageFormats);

        if (this.settings.isImageResizeEnbaled || this.settings.enableImageClickZoom) {
            this.imageResizer = new ImageResizer(this);
            this.addChild(this.imageResizer);
            this.attachImageResizerToActiveView();
        }

        // Initialize components that depend on others
        this.folderAndFilenameManagement = new FolderAndFilenameManagement(
            this.app,
            this.settings,
            this.supportedImageFormats,
            this.variableProcessor
        );

        this.batchImageProcessor = new BatchImageProcessor(
            this.app,
            this,
            this.imageProcessor,
            this.folderAndFilenameManagement
        );

        // Initialize context menu if enabled
        if (this.settings.enableContextMenu) {
            this.contextMenu = new ContextMenu(
                this.app,
                this,
                this.folderAndFilenameManagement,
                this.variableProcessor
            );
            this.addChild(this.contextMenu);
        }

        // REDUNDANT as it is already initialized inside ImageConverterSettings %%Initialize NonDestructiveResizeSettings if needed%%
        // if (!this.settings.nonDestructiveResizeSettings) {
        //     this.settings.nonDestructiveResizeSettings = new NonDestructiveResizeSettings();
        // }

        // Register PASTE/DROP events
        this.dropPasteRegisterEvents();

        // Register vault.create fallback handler (desktop + mobile)
        this.registerVaultCreateHandler();

        // Register file menu events
        this.registerEvent(
            this.app.workspace.on("file-menu", (menu, file) => {
                if (file instanceof TFile && this.supportedImageFormats.isSupported(undefined, file.name)) {
                    menu.addItem((item) => {
                        item.setTitle("Process image")
                            .setIcon("cog")
                            .onClick(() => {
                                new ProcessSingleImageModal(this.app, this, file).open();
                            });
                    });
                } else if (file instanceof TFolder) {
                    menu.addItem((item) => {
                        // eslint-disable-next-line obsidianmd/ui/sentence-case
                        item.setTitle("Process all images in Folder")
                            .setIcon("cog")
                            .onClick(() => {
                                new ProcessFolderModal(this.app, this, file.path, this.batchImageProcessor).open();
                            });
                    });
                } else if (file instanceof TFile && (file.extension === 'md' || file.extension === 'canvas')) {
                    menu.addItem((item) => {
                        item.setTitle(`Process all images in ${file.extension === 'md' ? 'note' : 'canvas'}`)
                            .setIcon("cog")
                            .onClick(() => {
                                new ProcessCurrentNote(this.app, this, file, this.batchImageProcessor).open();
                            });
                    });
                }
            })
        );

        // Register commands
        this.addCommand({
            id: 'process-all-vault-images',
            name: 'Process all vault images',
            callback: () => {
                new ProcessAllVaultModal(this.app, this, this.batchImageProcessor).open();
            }
        });

        this.addCommand({
            id: 'process-all-images-current-note',
            name: 'Process all images in current note',
            callback: () => {
                const activeFile = this.app.workspace.getActiveFile();
                if (activeFile) {
                    new ProcessCurrentNote(this.app, this, activeFile, this.batchImageProcessor).open();
                } else {
                    new Notice('No active file detected');
                }
            }
        });

        this.addCommand({
            // eslint-disable-next-line obsidianmd/commands/no-plugin-id-in-command-id -- not to break bindings
            id: 'open-image-converter-settings',
            // eslint-disable-next-line obsidianmd/commands/no-plugin-name-in-command-name, obsidianmd/ui/sentence-case -- not to break bindings
            name: 'Open Image Converter Settings',
            callback: () => this.commandOpenSettingsTab()
        });

        this.addReloadCommand();
    }


    // eslint-disable-next-line @typescript-eslint/no-misused-promises
    async onunload() {
        // Clean up alignment related components first
        if (this.ImageAlignmentManager) {
            this.ImageAlignmentManager.onunload();
            this.ImageAlignmentManager = null;
        }

        if (this.imageResizer) {
            const { imageResizer } = this;
            this.imageResizer = null;
            this.removeChild(imageResizer);
        }

        // Clean up UI components registered as child components so their registerDomEvent() disposers run now.
        if (this.contextMenu) {
            const { contextMenu } = this;
            this.contextMenu = null;
            this.removeChild(contextMenu);
        }

        // Clean up any open modals
        [
            this.processSingleImageModal,
            this.processFolderModal,
            this.processCurrentNote,
            this.processAllVaultModal
        ].forEach(modal => {
            if (modal?.close) modal.close();
        });

        this.processSingleImageModal = undefined;
        this.processFolderModal = undefined;
        this.processCurrentNote = undefined;
        this.processAllVaultModal = undefined;

        if (this.captionManager) {
            this.captionManager.cleanup();
            this.captionManager = undefined;
        }

        activeDocument.body.classList.remove('image-captions-enabled');
        activeDocument.body.classList.remove('image-converter-disable-native-image-selection');
    }


    // Load settings method
    async loadSettings() {
        const loadedSettings = (await this.loadData()) as Partial<ImageConverterSettings> | null;
        this.settings = Object.assign({}, DEFAULT_SETTINGS, loadedSettings ?? {}) as ImageConverterSettings;

        const isFreshInstall = !loadedSettings || Object.keys(loadedSettings).length === 0;
        if (isFreshInstall) {
            const defaultGlobalPreset = this.settings.globalPresets.find((preset) => preset.name === "WebP 75");
            if (defaultGlobalPreset) {
                this.settings.selectedGlobalPreset = defaultGlobalPreset.name;
                this.settings.selectedFolderPreset = defaultGlobalPreset.folderPreset;
                this.settings.selectedFilenamePreset = defaultGlobalPreset.filenamePreset;
                this.settings.selectedConversionPreset = defaultGlobalPreset.conversionPreset;
                this.settings.linkFormatSettings.selectedLinkFormatPreset = defaultGlobalPreset.linkFormatPreset;
                this.settings.nonDestructiveResizeSettings.selectedResizePreset = defaultGlobalPreset.resizePreset;
            }
        }

        // eslint-disable-next-line obsidianmd/hardcoded-config-path -- legacy stored value for migration
        const legacyCacheLocation = ".obsidian";
        if ((this.settings.imageAlignmentCacheLocation as string) === legacyCacheLocation) {
            this.settings.imageAlignmentCacheLocation = "config";
            await this.saveSettings();
        }
    }

    // Save settings method
    async saveSettings() {
        await this.saveData(this.settings);
        this.updateBodyStateClasses();
    }

    // Command to open settings tab
    async commandOpenSettingsTab() {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access -- Obsidian internal API
        const setting = (this.app as any).setting as { open: () => Promise<void>; openTabById: (id: string) => void } | undefined;
        if (setting) {
            await setting.open();
            setting.openTabById(this.manifest.id);
        } else {
            new Notice('Unable to open settings. Please check if the settings plugin is enabled.');
        }
    }

    addReloadCommand() {

        this.addCommand({
            id: 'reload-plugin',
            name: 'Reload plugin',
            callback: async () => {
                // eslint-disable-next-line obsidianmd/ui/sentence-case
                new Notice('Reloading Image Converter...');
                // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access -- Obsidian internal API
                const plugins = (this.app as any).plugins as { disablePlugin: (id: string) => Promise<void>; enablePlugin: (id: string) => Promise<void> } | undefined;

                try {
                    // 1. Disable the plugin
                    if (plugins?.disablePlugin) {
                        await plugins.disablePlugin(this.manifest.id);
                    } else {
                        console.error("Plugins API is not accessible.");
                        new Notice('Failed to reload: plugins API unavailable');
                        return;
                    }

                    // add some delay as disabling takes some time.
                    await new Promise(resolve => window.setTimeout(resolve, 500)); // even 100ms would be enough.

                    // 2. Re-enable the plugin
                    if (plugins?.enablePlugin) {
                        await plugins.enablePlugin(this.manifest.id);
                    } else {
                        console.error("Plugins API is not accessible.");
                        new Notice('Failed to reload: plugins API unavailable');
                        return;
                    }

                    // eslint-disable-next-line obsidianmd/ui/sentence-case
                    new Notice('Image Converter reloaded!');
                } catch (error) {
                    console.error("Error reloading plugin:", error);
                    new Notice('Failed to reload plugin, see console');
                }
            },
        });
    }

    private validateAttachmentPath(vaultPath: string): boolean {
        const violation = this.folderAndFilenameManagement.getWindowsPathLengthViolation(vaultPath);
        if (!violation) {
            return true;
        }
        new Notice(
            `Image not added: the destination path is too long for Windows (${violation.length} characters). Paths must be shorter than ${violation.limit} characters. Shorten the destination folder or filename.\n${violation.absolutePath}`,
            15000
        );
        return false;
    }

    /**
     * 注册 vault.create 兜底监听（桌面 + 移动都注册）。
     * 用于捕获命令面板「插入附件」等不会触发 editor-drop/editor-paste 的文件创建路径。
     */
    private registerVaultCreateHandler() {
        this.registerEvent(
            this.app.vault.on("create", async (file) => {
                // vault.on('create') 回调参数为 TAbstractFile，过滤出 TFile 再处理
                if (file instanceof TFile) {
                    await this.handleFileCreated(file);
                }
            })
        );
    }

    private shouldImportAttachment(filename: string): boolean {
        // Obsidian creates its own notes, canvases and bases through the same Vault event.
        return !/\.(md|canvas|base)$/i.test(filename) &&
            !this.folderAndFilenameManagement.matchesPatterns(filename, this.settings.neverProcessFilenames);
    }

    /**
     * create 事件主入口：四重过滤 → 链接证据确认 → 共享管道处理 → 重命名/写回。
     */
    private async handleFileCreated(file: TFile) {
        try {
            // 过滤1：排除 Obsidian 文档及全局排除项，其他附件可进入重命名流程。
            if (!(file instanceof TFile) || !this.shouldImportAttachment(file.name)) return;

            // 过滤2：排除同步工具（git/syncthing/remotely-save 等）创建的文件
            if (this.isSyncPath(file.path)) return;

            // 过滤3：排除插件自身 createBinary 创建的文件（drop/paste 路径已处理）
            if (this.selfCreatedPaths.has(file.path)) {
                this.selfCreatedPaths.delete(file.path);
                return;
            }

            // 防并发：同一文件处理中则跳过
            const originalPath = file.path;
            if (this.processingPaths.has(originalPath)) return;
            this.processingPaths.add(originalPath);
            try {
                // 过滤4（链接证据）：当前活动笔记是否引用该文件？
                // 只有"用户主动插入"才会在笔记中出现指向新文件的链接，
                // 外部同步等场景不会有此链接，直接忽略。
                // 注意：create 事件先于 Obsidian 插入链接触发，metadataCache 更新有延迟，
                // 因此需要轮询等待（最长 3 秒），而不是固定延迟。
                const activeFile = this.app.workspace.getActiveFile();
                if (!activeFile || activeFile.extension !== "md") return;

                let hasRef = false;
                const deadline = Date.now() + 3000;
                while (Date.now() < deadline) {
                    hasRef = this.noteReferencesFile(activeFile, file);
                    if (hasRef) break;
                    await new Promise((resolve) => window.setTimeout(resolve, 150));
                }
                if (!hasRef) return;

                // 交互：与拖拽行为一致（modalBehavior 弹窗/默认预设）
                const {
                    selectedConversionPreset,
                    selectedFilenamePreset,
                    selectedFolderPreset
                } = await this.getSelectedPresets();

                if (this.folderAndFilenameManagement.shouldSkipRename(file.name, selectedFilenamePreset)) return;

                // 读取原始字节供文件名模板和转换使用。
                const fileBuffer = await this.app.vault.readBinary(file);
                const mimeType = this.supportedImageFormats.isSupported(undefined, file.name)
                    ? await this.supportedImageFormats.getMimeTypeFromFile(new Blob([fileBuffer]))
                    : "unknown";
                const fileShell = new File([fileBuffer], file.name, { type: mimeType === "unknown" ? "" : mimeType });

                // 共享管道：determineDestination 计算目标路径与文件名
                let destinationPath: string;
                let newFilename: string;
                try {
                    ({ destinationPath, newFilename } = await this.folderAndFilenameManagement.determineDestination(
                        fileShell,
                        activeFile,
                        selectedConversionPreset,
                        selectedFilenamePreset,
                        selectedFolderPreset
                    ));
                } catch (error) {
                    const errorMessage = error instanceof Error ? error.message : String(error);
                    console.error("Error determining destination for created file:", errorMessage);
                    new Notice(`Failed to determine destination for "${file.name}". Check console for details.`);
                    return;
                }

                const initialPath = this.folderAndFilenameManagement.combinePath(destinationPath, newFilename);
                if (initialPath !== originalPath && selectedFilenamePreset?.conflictResolution === "increment") {
                    newFilename = await this.folderAndFilenameManagement.handleNameConflicts(
                        destinationPath,
                        newFilename,
                        "increment"
                    );
                }
                const finalPath = this.folderAndFilenameManagement.combinePath(destinationPath, newFilename);
                if (finalPath !== originalPath && this.app.vault.getAbstractFileByPath(finalPath)) return;
                if (!this.validateAttachmentPath(finalPath)) return;

                // 目标目录确保存在
                try {
                    await this.folderAndFilenameManagement.ensureFolderExists(destinationPath);
                } catch (error) {
                    const errorMessage = error instanceof Error ? error.message : String(error);
                    if (!errorMessage.startsWith('Folder already exists')) {
                        console.error("Error creating folder:", errorMessage);
                        new Notice(`Failed to create folder "${destinationPath}". Check console for details.`);
                        return;
                    }
                }

                const preserveOriginal = this.folderAndFilenameManagement.shouldPreserveImportedFile(fileShell, selectedConversionPreset);
                const processedImage = preserveOriginal
                    ? null
                    : await this.convertImportedImage(fileShell, selectedConversionPreset);

                if (finalPath !== originalPath) {
                    // 交给 Obsidian 更新笔记中的引用。
                    await this.app.fileManager.renameFile(file, finalPath);
                }
                if (processedImage) {
                    await this.app.vault.modifyBinary(file, processedImage);
                    this.showSizeComparisonNotification(fileBuffer.byteLength, processedImage.byteLength);
                }
            } finally {
                this.processingPaths.delete(originalPath);
            }
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            console.error("Failed to process created file:", errorMessage);
            new Notice(`Failed to process inserted file "${file.name}". Check console for details.`);
        }
    }

    /**
     * 判断文件路径是否属于外部同步工具目录。
     */
    private isSyncPath(path: string): boolean {
        const syncPatterns = [
            '.sync-conflict',
            '.git',
            '.remote.',
            '.sync/',
            // eslint-disable-next-line obsidianmd/hardcoded-config-path -- sync tools install at well-known plugin paths regardless of the vault config dir
            '.obsidian/plugins/remotely-save/',
            // eslint-disable-next-line obsidianmd/hardcoded-config-path -- sync tools install at well-known plugin paths regardless of the vault config dir
            '.obsidian/plugins/syncthing/',
            'sync-index',
            '.obsidian-git'
        ];
        return syncPatterns.some((pattern) => path.includes(pattern));
    }

    /**
     * 检查活动笔记的 metadataCache 中是否出现指向该文件的链接（链接证据过滤）。
     * 先尝试 getFirstLinkpathDest 精确解析（wikilink/markdown 均支持），
     * 对尚未解析的链接，仅用完整文件名或明确的 Vault 路径兜底。
     */
    private noteReferencesFile(note: TFile, file: TFile): boolean {
        const cache = this.app.metadataCache.getFileCache(note);
        if (!cache) return false;
        const candidates = [
            ...(cache.links ?? []),
            ...(cache.embeds ?? [])
        ];
        // 精确解析：getFirstLinkpathDest 能解析出目标文件路径
        return candidates.some((link) => {
            const dest = this.app.metadataCache.getFirstLinkpathDest(link.link, note.path);
            if (dest) return dest.path === file.path;

            const [linkPath] = link.link.split("#", 1);
            if (linkPath === file.name || linkPath === file.path) return true;
            try {
                const decodedPath = decodeURIComponent(linkPath);
                return decodedPath === file.name || decodedPath === file.path;
            } catch {
                return false;
            }
        });
    }

    private dropPasteRegisterEvents() {
        // On mobile DROP events are not supported, but lets still check as a precaution
        if (Platform.isMobile) return;

        // Drop event (Obsidian editor - primary handlers)
        this.registerEvent(
            this.app.workspace.on("editor-drop", async (evt: DragEvent, editor: Editor) => {
                if (evt.defaultPrevented) return;

                if (!evt.dataTransfer) {
                    console.warn("DataTransfer object is null initially. Cannot process drop event.");
                    return;
                }

                if (Array.from(evt.dataTransfer.items ?? []).some(item => item.webkitGetAsEntry?.()?.isDirectory)) return;

                // Get the actual drop position from the mouse event
                const pos = editor.posAtMouse(evt);
                if (!pos) {
                    console.warn("Could not determine drop position");
                    return;
                }

                const fileData: { name: string, type: string, file: File }[] = [];
                for (let i = 0; i < evt.dataTransfer.files.length; i++) {
                    const file = evt.dataTransfer.files[i];
                    fileData.push({ name: file.name, type: file.type, file });
                }

                // Let Obsidian insert the whole drop when it includes an excluded file.
                // The Vault listener still handles eligible attachments once linked.
                const shouldHandleDrop = fileData.length > 0 &&
                    fileData.every(data => this.shouldImportAttachment(data.name));

                if (shouldHandleDrop) {
                    evt.preventDefault(); // Prevent default behavior

                    // We don't need setTimeout anymore since we're using the drop position
                    await this.handleDrop(fileData, editor, evt, pos);
                }
            })
        );

        // --- Paste event handler ---
        this.registerEvent(
            this.app.workspace.on("editor-paste", async (evt: ClipboardEvent, editor: Editor) => {
                if (evt.defaultPrevented) return;

                if (!evt.clipboardData) {
                    console.warn("ClipboardData object is null. Cannot process paste event.");
                    return;
                }

                const cursor = editor.getCursor();

                // Extract Clipboard Item Information
                const itemData: { kind: string, type: string, file: File | null }[] = [];
                for (let i = 0; i < evt.clipboardData.items.length; i++) {
                    const item = evt.clipboardData.items[i];
                    const file = item.kind === "file" ? item.getAsFile() : null;
                    itemData.push({ kind: item.kind, type: item.type, file });
                }

                // Check if we should process these items
                const files = itemData.flatMap(data => data.file ? [data.file] : []);
                const shouldHandlePaste = files.length > 0 &&
                    files.every(file => this.shouldImportAttachment(file.name));

                if (shouldHandlePaste) {
                    evt.preventDefault();
                    await this.handlePaste(itemData, editor, cursor);
                }
            })
        );
    }

    /**
     * 根据 modalBehavior 设置选择转换/文件名/文件夹/链接格式/尺寸预设。
     * 命令插入、拖放和粘贴共用。
     */
    private async getSelectedPresets(): Promise<{
        selectedConversionPreset: ConversionPreset;
        selectedFilenamePreset: FilenamePreset;
        selectedFolderPreset: FolderPreset;
        selectedLinkFormatPreset: LinkFormatPreset;
        selectedResizePreset: NonDestructiveResizePreset;
    }> {
        // Check modal behavior setting
        const { modalBehavior } = this.settings;
        let showModal = modalBehavior === "always";

        if (modalBehavior === "ask") {
            showModal = await new Promise<boolean>((resolve) => {
                new ConfirmDialog(
                    this.app,
                    "Show Preset Selection Modal?",
                    "Do you want to select presets for this image?",
                    "Yes",
                    () => resolve(true)
                ).open();
            });
        }

        if (showModal) {
            // Show the modal and wait for user selection
            return await new Promise<{
                selectedConversionPreset: ConversionPreset;
                selectedFilenamePreset: FilenamePreset;
                selectedFolderPreset: FolderPreset;
                selectedLinkFormatPreset: LinkFormatPreset;
                selectedResizePreset: NonDestructiveResizePreset;
            }>((resolve) => {
                new PresetSelectionModal(
                    this.app,
                    this.settings,
                    (conversionPreset, filenamePreset, folderPreset, linkFormatPreset, resizePreset) => {
                        resolve({
                            selectedConversionPreset: conversionPreset,
                            selectedFilenamePreset: filenamePreset,
                            selectedFolderPreset: folderPreset,
                            selectedLinkFormatPreset: linkFormatPreset,
                            selectedResizePreset: resizePreset,
                        });
                    },
                    this,
                    this.variableProcessor
                ).open();
            });
        }

        // Use default presets from settings using the generic getter
        return {
            selectedConversionPreset: this.getPresetByName(
                this.settings.selectedConversionPreset,
                this.settings.conversionPresets,
                'Conversion'
            ),
            selectedFilenamePreset: this.getPresetByName(
                this.settings.selectedFilenamePreset,
                this.settings.filenamePresets,
                'Filename'
            ),
            selectedFolderPreset: this.getPresetByName(
                this.settings.selectedFolderPreset,
                this.settings.folderPresets,
                'Folder'
            ),
            selectedLinkFormatPreset: this.getPresetByName(
                this.settings.linkFormatSettings.selectedLinkFormatPreset,
                this.settings.linkFormatSettings.linkFormatPresets,
                'Link Format'
            ),
            selectedResizePreset: this.getPresetByName(
                this.settings.nonDestructiveResizeSettings.selectedResizePreset,
                this.settings.nonDestructiveResizeSettings.resizePresets,
                'Resize'
            )
        };
    }

    private async handleDrop(fileData: { name: string; type: string; file: File }[], editor: Editor, _evt: DragEvent, cursor: EditorPosition) {
        await this.importEditorAttachments(fileData.map(data => data.file), editor, cursor);
    }

    private async handlePaste(itemData: { kind: string; type: string; file: File | null }[], editor: Editor, cursor: EditorPosition) {
        const files = itemData.flatMap(data => data.kind === 'file' && data.file ? [data.file] : []);
        await this.importEditorAttachments(files, editor, cursor);
    }

    private async importEditorAttachments(files: File[], editor: Editor, cursor: EditorPosition) {
        const attachments = files.filter(file => this.shouldImportAttachment(file.name));
        if (attachments.length === 0) return;

        const activeFile = this.app.workspace.getActiveFile();
        if (!activeFile) {
            new Notice('No active file detected');
            return;
        }

        // Resolve conflicts against files written earlier in the same batch.
        for (const file of attachments) {
            try {
                const {
                    selectedConversionPreset,
                    selectedFilenamePreset,
                    selectedFolderPreset,
                    selectedLinkFormatPreset,
                    selectedResizePreset
                } = await this.getSelectedPresets();

                const isImage = this.supportedImageFormats.isSupported(file.type, file.name);
                const skipRename = this.folderAndFilenameManagement.shouldSkipRename(file.name, selectedFilenamePreset);
                const preserveOriginal = skipRename || this.folderAndFilenameManagement.shouldPreserveImportedFile(file, selectedConversionPreset);
                const result = await this.folderAndFilenameManagement.determineDestination(
                    file, activeFile, selectedConversionPreset, selectedFilenamePreset, selectedFolderPreset
                );
                const { destinationPath } = result;
                const conflictMode = skipRename ? 'increment' : selectedFilenamePreset?.conflictResolution;
                const newFilename = conflictMode === 'increment'
                    ? await this.folderAndFilenameManagement.handleNameConflicts(destinationPath, result.newFilename, 'increment')
                    : result.newFilename;
                const newPath = this.folderAndFilenameManagement.combinePath(destinationPath, newFilename);
                if (!this.validateAttachmentPath(newPath)) continue;

                const existingFile = this.app.vault.getAbstractFileByPath(newPath);
                if (existingFile instanceof TFile && conflictMode === 'reuse') {
                    await this.insertLinkAtCursorPosition(editor, existingFile.path, cursor, selectedLinkFormatPreset, selectedResizePreset, isImage);
                    continue;
                }

                try {
                    await this.folderAndFilenameManagement.ensureFolderExists(destinationPath);
                } catch (error) {
                    if (!(error instanceof Error) || !error.message.startsWith('Folder already exists')) throw error;
                }

                let bytes: ArrayBuffer;
                if (preserveOriginal) {
                    bytes = await file.arrayBuffer();
                } else {
                    bytes = await this.convertImportedImage(file, selectedConversionPreset);
                    this.showSizeComparisonNotification(file.size, bytes.byteLength);
                    const savings = selectedConversionPreset?.minimumCompressionSavingsInKB ?? this.settings.minimumCompressionSavingsInKB;
                    const minSavingsKB = typeof savings === 'number' && savings >= 0 ? savings : 30;
                    const revertIfLarger = selectedConversionPreset?.revertToOriginalIfLarger ?? this.settings.revertToOriginalIfLarger;
                    if (revertIfLarger && bytes.byteLength + minSavingsKB * 1024 > file.size) {
                        new Notice(`Using original image for "${file.name}" because size reduction was less than ${minSavingsKB} KB.`);
                        bytes = await file.arrayBuffer();
                    }
                }

                const imported = await this.createImportedAttachment(newPath, bytes);
                await this.insertLinkAtCursorPosition(editor, imported.path, cursor, selectedLinkFormatPreset, selectedResizePreset, isImage);
            } catch (error) {
                console.error('Failed to import attachment:', error);
                const message = error instanceof Error ? error.message : String(error);
                new Notice(`Failed to import "${file.name}": ${message}`);
            }
        }

        if (this.settings.enableImageCaptions) {
            this.captionManager?.refresh();
        }
    }

    private convertImportedImage(file: File, preset?: ConversionPreset): Promise<ArrayBuffer> {
        return this.imageProcessor.processImage(
            file,
            preset?.outputFormat ?? this.settings.outputFormat,
            (preset?.quality ?? this.settings.quality) / 100,
            preset?.colorDepth ?? this.settings.colorDepth,
            preset?.resizeMode ?? this.settings.resizeMode,
            preset?.desiredWidth ?? this.settings.desiredWidth,
            preset?.desiredHeight ?? this.settings.desiredHeight,
            preset?.desiredLongestEdge ?? this.settings.desiredLongestEdge,
            preset?.enlargeOrReduce ?? this.settings.enlargeOrReduce,
            preset?.allowLargerFiles ?? this.settings.allowLargerFiles,
            preset,
            this.settings
        );
    }

    private async createImportedAttachment(path: string, data: ArrayBuffer): Promise<TFile> {
        this.selfCreatedPaths.add(path);
        try {
            return await this.app.vault.createBinary(path, data);
        } catch (error) {
            this.selfCreatedPaths.delete(path);
            throw error;
        }
    }

    // Helper function to insert link at the specified cursor position
    private async insertLinkAtCursorPosition(
        editor: Editor,
        linkPath: string,
        cursor: EditorPosition,
        selectedLinkFormatPreset?: LinkFormatPreset,
        selectedResizePreset?: NonDestructiveResizePreset,
        isImage = true
    ) {
        const activeFile = this.app.workspace.getActiveFile();

        // Use the passed presets or fall back to the plugin settings
        const linkFormatPresetToUse = selectedLinkFormatPreset || this.settings.linkFormatSettings.linkFormatPresets.find(
            (preset) => preset.name === this.settings.linkFormatSettings.selectedLinkFormatPreset
        );

        const resizePresetToUse = selectedResizePreset || this.settings.nonDestructiveResizeSettings.resizePresets.find(
            (preset) => preset.name === this.settings.nonDestructiveResizeSettings.selectedResizePreset
        );

        let formattedLink: string;
        try {
            // Await the result of formatLink
            if (!isImage) {
                const attachment = this.app.vault.getAbstractFileByPath(linkPath);
                if (!(attachment instanceof TFile)) throw new Error(`No file found at path: ${linkPath}`);
                formattedLink = this.app.fileManager.generateMarkdownLink(attachment, activeFile?.path ?? "");
                // Keep Obsidian's drag/drop embedding behavior for PDFs and playable media.
                const canEmbed = /^(pdf|flac|m4a|mp3|ogg|wav|webm|3gp|mkv|mov|mp4|ogv)$/i.test(attachment.extension);
                if (canEmbed && !formattedLink.startsWith("!")) {
                    formattedLink = `!${formattedLink}`;
                }
            } else {
                formattedLink = await this.linkFormatter.formatLink(
                    linkPath,
                    linkFormatPresetToUse?.linkFormat || "wikilink",
                    linkFormatPresetToUse?.pathFormat || "shortest",
                    activeFile,
                    resizePresetToUse
                );
            }

            // ----- FRONT or BACK ---------
            // Insert the link at the saved cursor position
            // - FRONT:Keeps the cursor at the front by default (by doing nothing) when cursorLocation is "front"
            editor.replaceRange(formattedLink, cursor);

            // Use positive check for "back"
            // - We have to be carefull not to place it to the back 2 times.
            if (this.settings.dropPasteCursorLocation === "back") {
                editor.setCursor({
                    line: cursor.line,
                    ch: cursor.ch + formattedLink.length,
                });
            }
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            console.error('Failed to insert attachment link:', errorMessage);
            new Notice('Failed to insert attachment link. Check console for details.');
            return;
        }

        // Apply default alignment if enabled
        if (
            isImage &&
            this.settings.isImageAlignmentEnabled &&
            this.settings.imageAlignmentDefaultAlignment &&
            this.settings.imageAlignmentDefaultAlignment !== 'none' &&
            activeFile &&
            this.ImageAlignmentManager
        ) {
            try {
                const defaultAlign = this.settings.imageAlignmentDefaultAlignment;
                const alignmentAdded = await this.ImageAlignmentManager.ensureDefaultAlignment(
                    activeFile.path,
                    linkPath,
                    defaultAlign
                );

                // If alignment was added, refresh the view to apply it
                if (alignmentAdded) {
                    window.setTimeout(() => {
                        const currentFile = this.app.workspace.getActiveFile();
                        if (currentFile?.path === activeFile.path) {
                            this.ImageAlignmentManager?.applyAlignmentsToNote(activeFile.path)
                                .catch((err) => {
                                    const errorMessage = err instanceof Error ? err.message : String(err);
                                    console.error('Failed to apply alignments:', errorMessage);
                                });
                        }
                    }, 0);
                }
            } catch (error) {
                const errorMessage = error instanceof Error ? error.message : String(error);
                console.error('Failed to apply default alignment after insert:', errorMessage);
            }
        }
    }

    private formatFileSize(bytes: number): string {
        if (bytes < 1024) {
            return `${bytes} bytes`;
        }
        if (bytes < 1024 * 1024) {
            return `${(bytes / 1024).toFixed(1)} KB`;
        }
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    showSizeComparisonNotification(originalSize: number, newSize: number) {
        if (!this.settings.showSpaceSavedNotification) return;

        const originalSizeFormatted = this.formatFileSize(originalSize);
        const newSizeFormatted = this.formatFileSize(newSize);

        const percentChange = ((newSize - originalSize) / originalSize * 100).toFixed(1);
        const changeSymbol = newSize > originalSize ? '+' : '';

        const message = `${originalSizeFormatted} → ${newSizeFormatted} (${changeSymbol}${percentChange}%)`;
        new Notice(message);
    }

    getPresetByName<T extends { name: string }>(
        presetName: string,
        presetArray: T[],
        presetType: string
    ): T {
        const preset = presetArray.find(candidate => candidate.name === presetName);
        if (!preset) {
            console.warn(`${presetType} preset "${presetName}" not found, using default`);
            return presetArray[0];
        }
        return preset;
    }

}
