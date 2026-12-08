import { afterEach, describe, expect, it, vi } from 'vitest';
import { App, Platform } from 'obsidian';
import ImageConverterPlugin from '../../../src/main';
import { fakeApp, fakePluginManifest, fakeTFile, fakeVault } from '../../factories/obsidian';

const originalIsMobile = Platform.isMobile;
const cursor = { line: 0, ch: 0 };
// A looping 1×1 GIF with a black frame and a white frame.
const gif = new Uint8Array([
  0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255,
  0x21, 0xff, 11, 0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30, 3, 1, 0, 0, 0,
  0x21, 0xf9, 4, 0, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0,
  0x21, 0xf9, 4, 0, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x4c, 1, 0,
  0x3b,
]);

async function setup() {
  Platform.isMobile = false;
  const note = fakeTFile({ path: 'Notes/Active.md' });
  const vault = fakeVault({ files: [note] });
  const app = fakeApp({ vault });
  vi.mocked(app.workspace!.getActiveFile).mockReturnValue(note);
  const plugin = new ImageConverterPlugin(app as App, fakePluginManifest({ id: 'image-converter' }));
  vi.spyOn(plugin, 'loadData').mockResolvedValue(undefined);
  await plugin.onload();

  plugin.settings.filenamePresets = [{
    name: 'Rename', customTemplate: 'new-{imagename}', skipRenamePatterns: '', conflictResolution: 'increment',
  }];
  plugin.settings.selectedFilenamePreset = 'Rename';
  plugin.settings.conversionPresets = [{
    ...plugin.settings.conversionPresets[0], outputFormat: 'JPEG', skipConversionPatterns: '',
  }];
  plugin.settings.selectedConversionPreset = plugin.settings.conversionPresets[0].name;
  const convert = vi.spyOn(plugin.imageProcessor, 'processImage');
  const editor = { getCursor: () => cursor, posAtMouse: () => cursor, replaceRange: vi.fn(), setCursor: vi.fn() };

  async function importFiles(entry: 'editor-drop' | 'editor-paste', files: File[]) {
    const registrations = vi.mocked(app.workspace!.on).mock.calls as unknown as [string, (event: object, editor: object) => Promise<void>][];
    const handler = registrations.find(([name]) => name === entry)?.[1];
    if (!handler) throw new Error(`Missing handler for ${entry}`);
    const event = {
      defaultPrevented: false,
      preventDefault: vi.fn(),
      dataTransfer: { files },
      clipboardData: { items: files.map(file => ({ kind: 'file', type: file.type, getAsFile: () => file })) },
    };
    await handler(event, editor);
    return event;
  }

  return { plugin, app, vault, editor, convert, importFiles };
}

afterEach(() => {
  Platform.isMobile = originalIsMobile;
});

describe.each(['editor-drop', 'editor-paste'] as const)('%s preserves original attachments', entry => {
  it.each([
    { filename: 'clip.GIF', mime: '', result: 'new-clip.GIF' },
    { filename: 'clip.gif', mime: 'image/gif', result: 'new-clip.gif' },
    { filename: 'report.pdf', mime: 'application/pdf', result: 'new-report.pdf' },
    { filename: 'archive', mime: '', result: 'new-archive' },
  ])('renames $filename without processing its bytes', async ({ filename, mime, result }) => {
    const { app, vault, editor, convert, importFiles } = await setup();
    const isGif = /\.gif$/i.test(filename);
    const file = new File([isGif ? gif : 'attachment content'], filename, { type: mime });

    const event = await importFiles(entry, [file]);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(vault.createBinary).toHaveBeenCalledWith(`attachments/${result}`, await file.arrayBuffer());
    expect(convert).not.toHaveBeenCalled();
    expect(editor.replaceRange).toHaveBeenCalledOnce();
    if (!isGif) {
      expect(app.fileManager!.generateMarkdownLink).toHaveBeenCalledOnce();
    }
    if (filename === 'report.pdf') {
      expect(editor.replaceRange).toHaveBeenCalledWith(expect.stringMatching(/^!\[\[/), cursor);
    }
  });

  it('leaves a mixed batch to Obsidian when it contains a globally excluded file', async () => {
    const { plugin, vault, importFiles } = await setup();
    plugin.settings.neverProcessFilenames = '*.gif';
    const files = [new File([gif], 'clip.gif'), new File(['report'], 'report.pdf')];

    const event = await importFiles(entry, files);

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(vault.createBinary).not.toHaveBeenCalled();
  });

  it('keeps the original name when the filename preset excludes GIF', async () => {
    const { plugin, vault, convert, importFiles } = await setup();
    plugin.settings.filenamePresets[0].skipRenamePatterns = '*.gif';
    const file = new File([gif], 'original.gif');

    await importFiles(entry, [file]);

    expect(vault.createBinary).toHaveBeenCalledWith('attachments/original.gif', await file.arrayBuffer());
    expect(convert).not.toHaveBeenCalled();
  });

  it('renames a PNG when the conversion preset excludes it', async () => {
    const { plugin, vault, convert, importFiles } = await setup();
    plugin.settings.conversionPresets[0].skipConversionPatterns = '*.png';
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'excluded.png', { type: 'image/png' });

    await importFiles(entry, [file]);

    expect(vault.createBinary).toHaveBeenCalledWith('attachments/new-excluded.png', await file.arrayBuffer());
    expect(convert).not.toHaveBeenCalled();
  });

  it('increments duplicate attachment names within one batch', async () => {
    const { plugin, vault, editor, importFiles } = await setup();
    plugin.settings.filenamePresets[0].customTemplate = '{notename}';
    const first = new File(['first'], 'first.pdf');
    const second = new File(['second'], 'second.pdf');

    await importFiles(entry, [first, second]);

    expect(vault.createBinary).toHaveBeenNthCalledWith(1, 'attachments/Active.pdf', await first.arrayBuffer());
    expect(vault.createBinary).toHaveBeenNthCalledWith(2, 'attachments/Active-1.pdf', await second.arrayBuffer());
    expect(editor.replaceRange).toHaveBeenCalledTimes(2);
  });
});
