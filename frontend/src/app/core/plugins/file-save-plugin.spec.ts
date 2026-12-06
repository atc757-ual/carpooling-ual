import { TestBed } from '@angular/core/testing';
import { Capacitor } from '@capacitor/core';
import { vi } from 'vitest';
import { FileSavePlugin, TextFile } from './file-save-plugin';

const FILE: TextFile = {
  fileName: 'carpooling-ual-mis-datos-2026-11-30.json',
  content: '{"@type":"DataExport"}',
  mimeType: 'application/json',
  shareTitle: 'Descargar mis datos',
};
const CACHE_URI = 'file:///data/cache/carpooling-ual-mis-datos-2026-11-30.json';

describe('FileSavePlugin', () => {
  let fileSave: FileSavePlugin;
  let writeToCache: ReturnType<typeof vi.spyOn>;
  let openShareSheet: ReturnType<typeof vi.spyOn>;

  function start(isNative: boolean): void {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(isNative);
    fileSave = TestBed.inject(FileSavePlugin);
    writeToCache = vi.spyOn(fileSave, 'writeToCache').mockResolvedValue(CACHE_URI);
    openShareSheet = vi.spyOn(fileSave, 'openShareSheet').mockResolvedValue(undefined);
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('downloads the file with a temporary link in the browser', async () => {
    start(false);
    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:file');
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue(undefined);

    await fileSave.save(FILE);

    const blob = createObjectURL.mock.calls[0][0] as Blob;
    expect(blob.type).toBe('application/json');
    expect(await blob.text()).toBe(FILE.content);
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toBe(FILE.fileName);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:file');
    expect(writeToCache).not.toHaveBeenCalled();
  });

  it('writes the file to the cache and opens the share sheet in the Android app', async () => {
    start(true);

    await fileSave.save(FILE);

    expect(writeToCache).toHaveBeenCalledWith(FILE);
    expect(openShareSheet).toHaveBeenCalledWith(FILE.shareTitle, CACHE_URI);
  });

  it('takes closing the share sheet without choosing as no error', async () => {
    start(true);
    openShareSheet.mockRejectedValue(new Error('Share canceled'));

    await expect(fileSave.save(FILE)).resolves.toBeUndefined();
  });

  it('lets any other share error through', async () => {
    start(true);
    openShareSheet.mockRejectedValue(new Error('No app can handle it'));

    await expect(fileSave.save(FILE)).rejects.toThrow('No app can handle it');
  });
});
