import { Capacitor } from '@capacitor/core';

export const nativeAndroid = Capacitor.getPlatform() === 'android';

export async function authenticateBiometric(title: string) {
  if (!nativeAndroid) return false;
  try {
    const { BiometricAuth, AndroidBiometryStrength } = await import('@aparajita/capacitor-biometric-auth');
    if (!(await BiometricAuth.checkBiometry()).strongBiometryIsAvailable) return false;
    await BiometricAuth.authenticate({
      androidTitle: title,
      allowDeviceCredential: false,
      androidBiometryStrength: AndroidBiometryStrength.strong
    });
    return true;
  } catch { return false; }
}
