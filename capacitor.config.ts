import fs from 'node:fs';
import path from 'node:path';
import type { CapacitorConfig } from '@capacitor/cli';

function readEnvVarFromLocal(key: string): string | undefined {
  if (process.env[key]) return process.env[key];
  try {
    const envLocalPath = path.resolve(process.cwd(), '.env.local');
    if (!fs.existsSync(envLocalPath)) return undefined;
    const lines = fs.readFileSync(envLocalPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      if (trimmed.slice(0, eq).trim() === key) {
        return trimmed.slice(eq + 1).trim();
      }
    }
  } catch {
    // Ignore read errors
  }
  return undefined;
}

const rawServerUrl = process.env.CAPACITOR_BUNDLED === '1'
  ? undefined
  : readEnvVarFromLocal('CAPACITOR_SERVER_URL');
const liveUrl =
  rawServerUrl && !rawServerUrl.includes('your-app.vercel.app') ? rawServerUrl : undefined;

const config: CapacitorConfig = {
  appId: 'com.udhaarkhata.app',
  appName: 'Udhaar Khata',
  webDir: 'dist',
  android: {
    allowMixedContent: false
  },
  ...(liveUrl
    ? {
        server: {
          url: liveUrl,
          cleartext: liveUrl.startsWith('http://')
        }
      }
    : {})
};

export default config;
