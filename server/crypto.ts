import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const KEY_FILE = path.join(DATA_DIR, '.master.key');

let cachedMasterKey: Buffer | null = null;

function getMasterKey(): Buffer {
  if (cachedMasterKey) return cachedMasterKey;

  const envSecret = process.env.DROPSHIP_SECRET_KEY || process.env.ENCRYPTION_KEY;
  if (envSecret && envSecret.trim().length >= 16) {
    cachedMasterKey = crypto.createHash('sha256').update(envSecret.trim()).digest();
    return cachedMasterKey;
  }

  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(KEY_FILE)) {
      const hex = fs.readFileSync(KEY_FILE, 'utf8').trim();
      if (/^[0-9a-fA-F]{64}$/.test(hex)) {
        cachedMasterKey = Buffer.from(hex, 'hex');
        return cachedMasterKey;
      }
    }
    const generated = crypto.randomBytes(32);
    fs.writeFileSync(KEY_FILE, generated.toString('hex'), { mode: 0o600 });
    cachedMasterKey = generated;
    return cachedMasterKey;
  } catch (err) {
    console.warn(
      '[Crypto] Warning: DROPSHIP_SECRET_KEY is not configured and .data/.master.key is unavailable. Generating ephemeral session master key.',
      err instanceof Error ? err.message : ''
    );
    cachedMasterKey = crypto.randomBytes(32);
    return cachedMasterKey;
  }
}

export function encryptSecret(plaintext: string | undefined | null): string {
  if (!plaintext || !plaintext.trim()) return '';
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${authTag.toString('base64')}.${encrypted.toString('base64')}`;
}

export function decryptSecret(ciphertext: string | undefined | null): string {
  if (!ciphertext || !ciphertext.trim()) return '';
  const parts = ciphertext.split('.');
  if (parts.length !== 3) return '';
  try {
    const key = getMasterKey();
    const iv = Buffer.from(parts[0], 'base64');
    const authTag = Buffer.from(parts[1], 'base64');
    const encrypted = Buffer.from(parts[2], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function maskSecret(secret: string | undefined | null): string {
  if (!secret || !secret.trim()) return '';
  const s = secret.trim();
  if (s.length <= 6) return '••••••';
  return `${s.slice(0, 4)}••••••••${s.slice(-4)}`;
}

export function deriveHmacKey(purpose: string): Buffer {
  return crypto
    .createHmac('sha256', getMasterKey())
    .update(`banglaxpress:${purpose}`)
    .digest();
}

