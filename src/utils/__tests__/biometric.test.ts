import { expect, it, vi } from 'vitest';
import { authenticateBiometric } from '../biometric';

const api = vi.hoisted(() => ({
  checkBiometry: vi.fn(),
  authenticate: vi.fn()
}));
vi.mock('@capacitor/core', () => ({Capacitor:{getPlatform: () => 'android'}}));
vi.mock('@aparajita/capacitor-biometric-auth', () => ({
  BiometricAuth: api, AndroidBiometryStrength: {strong: 1}
}));

it('requires enrolled strong biometrics, handles cancellation and accepts native success', async () => {
  api.checkBiometry.mockResolvedValueOnce({strongBiometryIsAvailable:false});
  expect(await authenticateBiometric('Unlock')).toBe(false);
  expect(api.authenticate).not.toHaveBeenCalled();
  api.checkBiometry.mockResolvedValue({strongBiometryIsAvailable:true});
  api.authenticate.mockRejectedValueOnce(new Error('Cancelled'));
  expect(await authenticateBiometric('Unlock')).toBe(false);
  api.authenticate.mockResolvedValueOnce(undefined);
  expect(await authenticateBiometric('Unlock')).toBe(true);
  expect(api.authenticate).toHaveBeenCalledWith({
    allowDeviceCredential:false, androidTitle:'Unlock', androidBiometryStrength:1
  });
});
