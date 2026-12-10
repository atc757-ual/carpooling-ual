import { PreferencesPlugin } from '../../plugins/preferences-plugin';
import { clearUserDeviceData, isUserDeviceDataKey } from './user-device-data';

describe('user device data', () => {
  it("recognises the user's keys and leaves the device's own", () => {
    expect(isUserDeviceDataKey('trips.publish-draft')).toBe(true);
    expect(isUserDeviceDataKey('matching.usual-trip')).toBe(true);
    expect(isUserDeviceDataKey('publish.default-vehicle')).toBe(true);
    expect(isUserDeviceDataKey('trip-live-share:trip-1')).toBe(true);
    expect(isUserDeviceDataKey('theme')).toBe(false);
    expect(isUserDeviceDataKey('carpooling_language')).toBe(false);
    expect(isUserDeviceDataKey('permissions.intro-shown')).toBe(false);
    expect(isUserDeviceDataKey('auth.biometric-email')).toBe(false);
  });

  it('clears the stored preferences even if sessionStorage is blocked', async () => {
    const remove = vi.fn(async () => undefined);
    const preferences = {
      keys: async () => ['trips.publish-draft', 'theme'],
      remove,
    } as unknown as PreferencesPlugin;
    const blocked = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });

    await expect(clearUserDeviceData(preferences)).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledExactlyOnceWith('trips.publish-draft');
    blocked.mockRestore();
  });

  it('does not hide an unexpected error', async () => {
    const preferences = {
      keys: async () => [],
      remove: async () => undefined,
    } as unknown as PreferencesPlugin;
    const broken = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new TypeError('broken');
    });

    await expect(clearUserDeviceData(preferences)).rejects.toThrow('broken');
    broken.mockRestore();
  });
});
