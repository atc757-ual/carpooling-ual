import { TestBed } from '@angular/core/testing';
import { Capacitor, SystemBarsStyle } from '@capacitor/core';
import { vi } from 'vitest';
import { SystemBarsPlugin } from './system-bars-plugin';

describe('SystemBarsPlugin', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function start(isNative: boolean): {
    plugin: SystemBarsPlugin;
    setStyle: ReturnType<typeof vi.fn>;
  } {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(isNative);
    const plugin = TestBed.inject(SystemBarsPlugin);
    const setStyle = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(plugin, 'setStyle').mockImplementation(setStyle);
    return { plugin, setStyle };
  }

  it('uses light icons when the app is dark', async () => {
    const { plugin, setStyle } = start(true);

    await plugin.matchTheme(true);

    expect(setStyle).toHaveBeenCalledWith(SystemBarsStyle.Dark);
  });

  it('uses dark icons when the app is light', async () => {
    const { plugin, setStyle } = start(true);

    await plugin.matchTheme(false);

    expect(setStyle).toHaveBeenCalledWith(SystemBarsStyle.Light);
  });

  it('does nothing on the web', async () => {
    const { plugin, setStyle } = start(false);

    await plugin.matchTheme(false);

    expect(setStyle).not.toHaveBeenCalled();
  });
});
