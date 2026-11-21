import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

function encryptSecret(plainText) {
  if (!plainText) return '';
  const masterKeyRaw =
    process.env.DROPSHIP_SECRET_KEY ||
    process.env.DROPSHIP_CREDENTIAL_SECRET ||
    'banglaxpress-local-dev-master-key-change-in-prod-2026';
  const key = crypto.createHash('sha256').update(masterKeyRaw).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

function persistTokenToDatabase(tokenData) {
  const dbPath = path.resolve(process.cwd(), '.data', 'banglaxpress-dropship-db.json');
  if (!fs.existsSync(dbPath)) return;

  const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
  const nowIso = new Date().toISOString();
  const rawExpire = Number(tokenData.expire_time);
  const expireIso =
    Number.isFinite(rawExpire) && rawExpire > 0
      ? new Date(rawExpire > 1e11 ? rawExpire : Date.now() + rawExpire * 1000).toISOString()
      : null;

  const appKey = (process.env.ALIEXPRESS_APP_KEY || '559402').trim();
  const appSecret = (process.env.ALIEXPRESS_APP_SECRET || '').replace(/^<|>$/g, '').trim();

  const existingIdx = (db.supplier_credentials || []).findIndex(
    (c) => c.supplierId === 'aliexpress'
  );
  const existing = existingIdx >= 0 ? db.supplier_credentials[existingIdx] : null;

  const updatedRow = {
    supplierId: 'aliexpress',
    encryptedApiKey: existing?.encryptedApiKey || encryptSecret(appKey),
    encryptedAppSecret: existing?.encryptedAppSecret || encryptSecret(appSecret),
    encryptedAccessToken: encryptSecret(String(tokenData.access_token)),
    encryptedRefreshToken: tokenData.refresh_token
      ? encryptSecret(String(tokenData.refresh_token))
      : existing?.encryptedRefreshToken || '',
    partnerGatewayUrl: existing?.partnerGatewayUrl || '',
    accountId: String(
      tokenData.user_nick || tokenData.account || tokenData.seller_id || tokenData.user_id || ''
    ).trim(),
    tokenExpiresAt: expireIso,
    updatedAt: nowIso,
    updatedBy: 'getToken.js CLI'
  };

  if (!Array.isArray(db.supplier_credentials)) {
    db.supplier_credentials = [];
  }
  if (existingIdx >= 0) {
    db.supplier_credentials[existingIdx] = updatedRow;
  } else {
    db.supplier_credentials.push(updatedRow);
  }

  const conn = (db.supplier_connections || []).find((c) => c.supplierId === 'aliexpress');
  if (conn) {
    conn.connectionStatus = 'connected';
    conn.authStatus = 'oauth_token_active';
    conn.lastTestedAt = nowIso;
    conn.lastError = null;
    conn.accountTier = `AliExpress OAuth (${updatedRow.accountId || 'App Key ' + appKey})`;
  }

  fs.writeFileSync(dbPath, JSON.stringify(db, null, 2), 'utf8');
  console.log('Encrypted and stored access_token, refresh_token, and expiration in database.');
}

async function exchangeToken() {
  const appKey = (process.env.ALIEXPRESS_APP_KEY || '559402').trim();
  const appSecret = (process.env.ALIEXPRESS_APP_SECRET || '')
    .replace(/^<|>$/g, '')
    .trim();
  const apiPath = '/auth/token/create';
  const timestamp = Date.now().toString();

  // Accept either a raw code or a full callback URL via CLI arg: node getToken.js "<code_or_url>"
  const rawArg = (process.argv[2] || '3_559402_3n3GYBe1eT8nRvkrRKzSYCRa2584').trim();
  let authCode = rawArg;
  if (rawArg.includes('code=')) {
    const match = rawArg.match(/[?&]code=([^&#\s]+)/i);
    if (match?.[1]) {
      authCode = decodeURIComponent(match[1].trim());
    }
  }

  if (!appKey || !appSecret) {
    console.error('Error: ALIEXPRESS_APP_KEY and ALIEXPRESS_APP_SECRET must be set in .env');
    process.exit(1);
  }

  const params = {
    app_key: appKey,
    code: authCode,
    sign_method: 'sha256',
    timestamp
  };

  // Sort and sign parameters using HMAC-SHA256
  const sortedKeys = Object.keys(params).sort();
  let signString = apiPath;
  for (const key of sortedKeys) {
    signString += key + params[key];
  }

  const sign = crypto
    .createHmac('sha256', appSecret)
    .update(signString, 'utf8')
    .digest('hex')
    .toUpperCase();

  params.sign = sign;

  try {
    const response = await fetch(
      `https://api-sg.aliexpress.com/rest${apiPath}?${new URLSearchParams(params)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' }
      }
    );

    const data = await response.json();
    console.log('Access Token Result:', JSON.stringify(data, null, 2));

    if (data && data.access_token) {
      persistTokenToDatabase(data);
    }
  } catch (error) {
    console.error('Request failed:', error);
  }
}

exchangeToken();
