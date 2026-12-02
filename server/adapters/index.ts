import type { DropshipPlatform } from '../../src/types.ts';
import { decryptSecret, encryptSecret } from '../crypto.ts';
import { readDb, writeDb, type DropshipDatabaseState } from '../db.ts';
import { aliexpressAdapter } from './aliexpressAdapter.ts';
import {
  cjdropshippingAdapter,
  registerCjTokenPersistenceHook
} from './cjdropshippingAdapter.ts';
import { createPartnerGatewayAdapter } from './partnerGatewayAdapter.ts';
import type { DecryptedCredentials, SupplierAdapter } from './types.ts';

const adapters: Record<DropshipPlatform, SupplierAdapter> = {
  cjdropshipping: cjdropshippingAdapter,
  aliexpress: aliexpressAdapter,
  alibaba: createPartnerGatewayAdapter('alibaba'),
  '1688': createPartnerGatewayAdapter('1688'),
  taobao: createPartnerGatewayAdapter('taobao'),
  tmall: createPartnerGatewayAdapter('tmall')
};

registerCjTokenPersistenceHook((token, expiresAt) => {
  try {
    const db = readDb();
    const now = new Date().toISOString();
    const idx = db.supplier_credentials.findIndex((c) => c.supplierId === 'cjdropshipping');
    const envApiKey = process.env.CJ_DROPSHIPPING_API_KEY?.trim() || '';
    if (idx >= 0) {
      db.supplier_credentials[idx].encryptedAccessToken = encryptSecret(token);
      db.supplier_credentials[idx].tokenExpiresAt = expiresAt;
      if (!db.supplier_credentials[idx].encryptedApiKey && envApiKey) {
        db.supplier_credentials[idx].encryptedApiKey = encryptSecret(envApiKey);
      }
      db.supplier_credentials[idx].updatedAt = now;
    } else {
      db.supplier_credentials.push({
        supplierId: 'cjdropshipping',
        encryptedApiKey: envApiKey ? encryptSecret(envApiKey) : '',
        encryptedAppSecret: '',
        encryptedAccessToken: encryptSecret(token),
        partnerGatewayUrl: '',
        accountId: '',
        tokenExpiresAt: expiresAt,
        updatedAt: now,
        updatedBy: 'System Token Vault'
      });
    }
    const conn = db.supplier_connections.find((c) => c.supplierId === 'cjdropshipping');
    if (conn) {
      conn.connectionStatus = 'connected';
      conn.authStatus = 'oauth_token_active';
      conn.lastError = null;
      conn.accountTier = 'CJ Open API 2.0 (Live Verified)';
    }
    writeDb(db);
  } catch {
    // Non-fatal if persistence write fails
  }
});

export function getSupplierAdapter(supplierId: DropshipPlatform): SupplierAdapter {
  const adapter = adapters[supplierId];
  if (!adapter) {
    throw new Error(`Unsupported supplier platform: ${supplierId}`);
  }
  return adapter;
}

export function getEnvCredentialsForSupplier(
  supplierId: DropshipPlatform
): Partial<DecryptedCredentials> {
  if (supplierId === 'cjdropshipping') {
    return {
      apiKey: process.env.CJ_DROPSHIPPING_API_KEY?.trim() || ''
    };
  }
  if (supplierId === 'aliexpress') {
    return {
      apiKey: process.env.ALIEXPRESS_APP_KEY?.trim() || '',
      appSecret: process.env.ALIEXPRESS_APP_SECRET?.trim() || '',
      accessToken: process.env.ALIEXPRESS_ACCESS_TOKEN?.trim() || '',
      partnerGatewayUrl: process.env.ALIEXPRESS_PARTNER_GATEWAY_URL?.trim() || ''
    };
  }
  if (supplierId === 'alibaba') {
    return {
      apiKey: process.env.ALIBABA_APP_KEY?.trim() || '',
      appSecret: process.env.ALIBABA_APP_SECRET?.trim() || '',
      partnerGatewayUrl: process.env.ALIBABA_PARTNER_GATEWAY_URL?.trim() || ''
    };
  }
  if (supplierId === '1688') {
    return {
      apiKey: process.env.ONE688_APP_KEY?.trim() || '',
      appSecret: process.env.ONE688_APP_SECRET?.trim() || ''
    };
  }
  if (supplierId === 'taobao' || supplierId === 'tmall') {
    return {
      apiKey: process.env.TAOBAO_TMALL_APP_KEY?.trim() || '',
      appSecret: process.env.TAOBAO_TMALL_APP_SECRET?.trim() || ''
    };
  }
  return {};
}

export function getDecryptedCredentialsForSupplier(
  db: DropshipDatabaseState,
  supplierId: DropshipPlatform
): DecryptedCredentials {
  const row = db.supplier_credentials.find((c) => c.supplierId === supplierId);
  const envCreds = getEnvCredentialsForSupplier(supplierId);

  const dbApiKey = row?.encryptedApiKey ? decryptSecret(row.encryptedApiKey) : '';
  const dbAppSecret = row?.encryptedAppSecret ? decryptSecret(row.encryptedAppSecret) : '';
  const dbAccessToken = row?.encryptedAccessToken ? decryptSecret(row.encryptedAccessToken) : '';

  return {
    apiKey: dbApiKey || envCreds.apiKey || '',
    appSecret: dbAppSecret || envCreds.appSecret || '',
    accessToken: dbAccessToken || envCreds.accessToken || '',
    partnerGatewayUrl: row?.partnerGatewayUrl || envCreds.partnerGatewayUrl || '',
    accountId: row?.accountId || '',
    tokenExpiresAt: row?.tokenExpiresAt || null
  };
}

export function detectMarketplaceFromUrl(url: string): DropshipPlatform | null {
  const lower = url.toLowerCase();
  if (lower.includes('1688.com')) return '1688';
  if (lower.includes('tmall.com') || lower.includes('tmall.hk')) return 'tmall';
  if (lower.includes('taobao.com')) return 'taobao';
  if (lower.includes('aliexpress.com') || lower.includes('aliexpress.us')) return 'aliexpress';
  if (lower.includes('alibaba.com')) return 'alibaba';
  if (lower.includes('cjdropshipping.com') || lower.includes('cjdropship.com')) return 'cjdropshipping';
  return null;
}
