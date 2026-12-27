/** A passkey unlocks this browser's existing MFA session. Supabase still authorizes every RPC. */
const keyName = 'uk-platform';
const vault = 'uk-admin-locked-v1';
const enc = new TextEncoder();
const random = (size: number) => crypto.getRandomValues(new Uint8Array(size));
const encode = (v: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(v)));
const decode = (v: string) => Uint8Array.from(atob(v), (c) => c.charCodeAt(0));
type Label = { id: string; salt: string; until: number };
type Saved = Label & { iv: string; body: string };
let active: { label: Label; key: CryptoKey } | undefined;
function saved(): Saved | undefined {
  const text = localStorage.getItem(vault);
  if (!text) return;
  try {
    const data = JSON.parse(text);
    if (data?.until > Date.now()) return data;
  } catch {
    /* Ignore unreadable records. */
  }
  localStorage.removeItem(vault);
}
export const canUnlock = () => !!saved();
export const isUnlocked = () => !!active;
export function forget() {
  active = undefined;
  localStorage.removeItem(vault);
  sessionStorage.removeItem(keyName);
}
function aad({ id, salt, until }: Label) {
  return enc.encode(JSON.stringify([location.origin, id, salt, until]));
}
async function read(data: Saved, key: CryptoKey) {
  const bytes = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decode(data.iv), additionalData: aad(data) },
    key,
    decode(data.body),
  );
  return new TextDecoder().decode(bytes);
}
async function write(label: Label, key: CryptoKey, value: string) {
  const iv = random(12);
  const body = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad(label) },
    key,
    enc.encode(value),
  );
  if (active?.key !== key) return;
  localStorage.setItem(vault, JSON.stringify({ ...label, iv: encode(iv.buffer), body: encode(body) }));
}
async function derive(label: Label) {
  const credential = (await navigator.credentials.get({
    publicKey: {
      challenge: random(32),
      userVerification: 'required',
      timeout: 60000,
      allowCredentials: [{ type: 'public-key', id: decode(label.id) }],
      extensions: {
        prf: { eval: { first: decode(label.salt) } },
      } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  const ext = credential?.getClientExtensionResults() as
    | { prf?: { results?: { first?: ArrayBuffer } } }
    | undefined;
  const raw = ext?.prf?.results?.first;
  if (!raw) throw Error('This passkey provider cannot unlock encrypted sessions. Use Google instead.');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function remember() {
  if (!window.PublicKeyCredential) throw Error('Passkeys are unavailable in this browser.');
  const credential = (await navigator.credentials.create({
    publicKey: {
      rp: { name: 'Udhaar Khata Admin', id: location.hostname },
      user: { id: random(32), name: 'Udhaar Khata admin', displayName: 'Platform owner' },
      challenge: random(32),
      timeout: 60000,
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      extensions: { prf: {} } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw Error('Passkey setup cancelled.');
  const label = {
    id: encode(credential.rawId),
    salt: encode(random(32).buffer),
    until: Date.now() + 30 * 86400000,
  };
  const key = await derive(label);
  const value = sessionStorage.getItem(keyName);
  if (!value) throw Error('Sign in again before adding a passkey.');
  active = { label, key };
  try {
    await write(label, key, value);
    sessionStorage.removeItem(keyName);
  } catch (e) {
    active = undefined;
    throw e;
  }
}
export async function unlockPasskey() {
  const data = saved();
  if (!data) throw Error('Sign in again with Google.');
  const key = await derive(data);
  await read(data, key);
  active = { label: data, key };
}
export const adminStorage = {
  async getItem(name: string) {
    if (name !== keyName || !active) return sessionStorage.getItem(name);
    const data = saved();
    if (!data || data.id !== active.label.id) return null;
    return read(data, active.key);
  },
  async setItem(name: string, value: string) {
    if (name !== keyName || !active) return sessionStorage.setItem(name, value);
    if (saved()?.id === active.label.id) await write(active.label, active.key, value);
  },
  async removeItem(name: string) {
    if (name === keyName && active && saved()?.id === active.label.id) forget();
    sessionStorage.removeItem(name);
  },
};
