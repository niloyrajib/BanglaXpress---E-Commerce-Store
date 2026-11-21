import crypto from 'crypto';
import dns from 'dns';
import http from 'http';
import tls from 'tls';
import type {
  DomainDnsRecord,
  DomainManagementConfig,
  DomainSslInfo,
  HostingEnvironmentInfo,
  HostingProviderType,
  StoreDomainRecord
} from '../src/types.ts';

const dnsPromises = dns.promises;

// Google Cloud Run standard custom domain mapping records
const CLOUD_RUN_A_RECORDS = [
  '216.239.32.21',
  '216.239.34.21',
  '216.239.36.21',
  '216.239.38.21'
];
const CLOUD_RUN_CNAME_TARGET = 'ghs.googlehosted.com';

// Shopify standard custom domain records
const SHOPIFY_A_RECORD = '23.227.38.65';
const SHOPIFY_CNAME_TARGET = 'shops.myshopify.com';

// Vercel standard custom domain records
const VERCEL_A_RECORD = '76.76.21.21';
const VERCEL_CNAME_TARGET = 'cname.vercel-dns.com';

export function normalizeDomainName(input: string): string {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .replace(/\.+$/, '')
    .replace(/^www\./, '');
}

export function isValidDomainName(domain: string): boolean {
  if (!domain || domain.length > 253) return false;
  if (domain === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(domain)) return false;
  const domainRegex = /^(?!-)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
  return domainRegex.test(domain);
}

export function generateVerificationToken(domain: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`banglaxpress-domain-ownership:${domain}`)
    .digest('hex')
    .slice(0, 20);
  return `banglaxpress-verify=${hash}`;
}

export function detectRuntimeHosting(): {
  detectedProvider: HostingProviderType;
  detectedProviderLabel: string;
  serviceName?: string;
  appUrl?: string;
  autoSslSupported: boolean;
  autoRenewSupported: boolean;
} {
  const appUrl = process.env.APP_URL || '';
  if (
    process.env.K_SERVICE ||
    process.env.GOOGLE_RUNTIME ||
    appUrl.includes('.run.app')
  ) {
    return {
      detectedProvider: 'google_cloud_run',
      detectedProviderLabel: 'Google Cloud Run (Managed Container Runtime)',
      serviceName: process.env.K_SERVICE || undefined,
      appUrl: appUrl || undefined,
      autoSslSupported: true,
      autoRenewSupported: true
    };
  }

  if (process.env.VERCEL || process.env.VERCEL_URL) {
    return {
      detectedProvider: 'vercel',
      detectedProviderLabel: 'Vercel Edge Network',
      serviceName: process.env.VERCEL_PROJECT_ID || undefined,
      appUrl: process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
      autoSslSupported: true,
      autoRenewSupported: true
    };
  }

  if (process.env.SHOPIFY_HOSTED === 'true' || process.env.SHOPIFY_STORE_DOMAIN) {
    return {
      detectedProvider: 'shopify',
      detectedProviderLabel: 'Shopify Managed Hosting',
      serviceName: process.env.SHOPIFY_STORE_DOMAIN || undefined,
      appUrl: appUrl || undefined,
      autoSslSupported: true,
      autoRenewSupported: true
    };
  }

  return {
    detectedProvider: 'custom_server',
    detectedProviderLabel: 'Node.js / Express Origin Server',
    serviceName: process.env.HOSTNAME || undefined,
    appUrl: appUrl || undefined,
    autoSslSupported: false,
    autoRenewSupported: false
  };
}

export function getHostingGuideNote(provider: HostingProviderType, customIp?: string): string {
  switch (provider) {
    case 'google_cloud_run':
      return 'Detected hosting environment is Google Cloud Run. Point your apex (@) A records to Google Cloud Run anycast IPs (216.239.32.21 / 34.21 / 36.21 / 38.21) and www CNAME to ghs.googlehosted.com, then map the domain in Google Cloud Run Domain Mappings for automatic Google-managed SSL.';
    case 'shopify':
      return 'Shopify hosting profile selected. Point your apex (@) A record to 23.227.38.65 and www CNAME to shops.myshopify.com at your DNS registrar.';
    case 'vercel':
      return 'Vercel hosting profile selected. Point your apex (@) A record to 76.76.21.21 and www CNAME to cname.vercel-dns.com at your DNS registrar.';
    case 'cloudflare':
      return 'Cloudflare Proxy / DNS profile selected. Point your A/CNAME records through Cloudflare SSL/TLS (Full Strict mode) with Universal SSL & Always Use HTTPS enabled.';
    case 'custom_server':
      return `Custom Server / VPS / cPanel origin selected${customIp ? ` (Target IP: ${customIp})` : ''}. Point your apex (@) A record to your origin server IPv4 address and enable Let's Encrypt / AutoSSL on your server or reverse proxy.`;
  }
}

export function buildRequiredDnsRecords(
  domain: string,
  verificationToken: string,
  hosting: HostingEnvironmentInfo,
  role: StoreDomainRecord['role'] = 'secondary'
): DomainDnsRecord[] {
  const cleanDomain = normalizeDomainName(domain);
  const provider = hosting.configuredProvider;

  // Managed *.myshopify.com domain does not require custom A/CNAME registrar edits
  if (role === 'shopify_fallback' && cleanDomain.endsWith('.myshopify.com')) {
    return [
      {
        id: `dns-managed-${cleanDomain}`,
        type: 'CNAME',
        host: '@',
        fqdn: cleanDomain,
        expectedValue: SHOPIFY_CNAME_TARGET,
        expectedValues: [SHOPIFY_CNAME_TARGET, SHOPIFY_A_RECORD],
        actualValues: [],
        status: 'pending',
        purpose: 'routing',
        message: 'Managed Shopify fallback domain. Click Check DNS to verify live resolution.',
        checkedAt: null
      }
    ];
  }

  let aExpected = CLOUD_RUN_A_RECORDS[0];
  let aExpectedValues = [...CLOUD_RUN_A_RECORDS];
  let cnameExpected = CLOUD_RUN_CNAME_TARGET;

  if (provider === 'shopify') {
    aExpected = SHOPIFY_A_RECORD;
    aExpectedValues = [SHOPIFY_A_RECORD];
    cnameExpected = SHOPIFY_CNAME_TARGET;
  } else if (provider === 'vercel') {
    aExpected = VERCEL_A_RECORD;
    aExpectedValues = [VERCEL_A_RECORD];
    cnameExpected = VERCEL_CNAME_TARGET;
  } else if (provider === 'custom_server' || provider === 'cloudflare') {
    const customIp = (hosting.customServerIp || '').trim() || '151.158.158.100';
    const customCname = (hosting.customCnameTarget || '').trim() || cleanDomain;
    aExpected = customIp;
    aExpectedValues = [customIp];
    cnameExpected = customCname;
  }

  return [
    {
      id: `dns-a-${cleanDomain}`,
      type: 'A',
      host: '@',
      fqdn: cleanDomain,
      expectedValue: aExpected,
      expectedValues: aExpectedValues,
      actualValues: [],
      status: 'pending',
      purpose: 'routing',
      message: 'Not checked yet. Click "Check DNS" to query live DNS records.',
      checkedAt: null
    },
    {
      id: `dns-cname-${cleanDomain}`,
      type: 'CNAME',
      host: 'www',
      fqdn: `www.${cleanDomain}`,
      expectedValue: cnameExpected,
      expectedValues: [cnameExpected],
      actualValues: [],
      status: 'pending',
      purpose: 'www_alias',
      message: 'Not checked yet. Click "Check DNS" to query live DNS records.',
      checkedAt: null
    },
    {
      id: `dns-txt-${cleanDomain}`,
      type: 'TXT',
      host: '_banglaxpress-verify',
      fqdn: `_banglaxpress-verify.${cleanDomain}`,
      expectedValue: verificationToken,
      expectedValues: [verificationToken],
      actualValues: [],
      status: 'pending',
      purpose: 'ownership_verification',
      message: 'Add this TXT record at your domain registrar to prove domain ownership.',
      checkedAt: null
    }
  ];
}

export function createDefaultDomainConfig(): DomainManagementConfig {
  const now = new Date().toISOString();
  const runtime = detectRuntimeHosting();
  const hosting: HostingEnvironmentInfo = {
    detectedProvider: runtime.detectedProvider,
    detectedProviderLabel: runtime.detectedProviderLabel,
    configuredProvider: runtime.detectedProvider,
    serviceName: runtime.serviceName,
    appUrl: runtime.appUrl,
    customServerIp: '151.158.158.100',
    customCnameTarget: 'banglaxpress.store',
    autoSslSupported: runtime.autoSslSupported,
    autoRenewSupported: runtime.autoRenewSupported,
    registrarApiConnected: false,
    dnsGuideNote: getHostingGuideNote(runtime.detectedProvider, '151.158.158.100')
  };

  const makeDomain = (
    id: string,
    domain: string,
    role: StoreDomainRecord['role'],
    redirectToPrimary: boolean
  ): StoreDomainRecord => {
    const token = generateVerificationToken(domain);
    return {
      id,
      domain,
      role,
      status: 'pending',
      ownershipVerified: false,
      verificationToken: token,
      redirectToPrimary,
      redirectType: 301,
      dnsRecords: buildRequiredDnsRecords(domain, token, hosting, role),
      ssl: {
        status: 'pending',
        httpsEnabled: false,
        autoRenew: runtime.autoRenewSupported,
        httpToHttpsRedirect: false,
        protocol: null,
        issuer: null,
        subjectCn: null,
        sanDomains: [],
        validFrom: null,
        expiresAt: null,
        daysUntilExpiry: null,
        authorized: false,
        errorMessage: null,
        lastCheckedAt: null,
        provisioningNote: 'Run "Check DNS & SSL" to inspect the live TLS certificate and DNS state.'
      },
      lastDnsCheckedAt: null,
      propagationHint: null,
      createdAt: now,
      updatedAt: now
    };
  };

  const primary = makeDomain('dom-primary-store', 'banglaxpress.store', 'primary', false);
  const myshopify = makeDomain(
    'dom-fallback-myshopify',
    'banglaxpress.myshopify.com',
    'shopify_fallback',
    true
  );
  const legacyBd = makeDomain(
    'dom-secondary-com-bd',
    'banglaxpress.com.bd',
    'secondary',
    true
  );

  return {
    primaryDomainId: primary.id,
    primaryDomain: primary.domain,
    enforceHttps: true,
    httpToHttpsRedirect: true,
    autoRenewSsl: true,
    hosting,
    domains: [primary, myshopify, legacyBd],
    updatedAt: now,
    updatedBy: 'System Initialization'
  };
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err: NodeJS.ErrnoException = new Error(`${label} timed out after ${ms}ms`);
      err.code = 'ETIMEDOUT';
      reject(err);
    }, ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function stripTrailingDot(val: string): string {
  return String(val || '').trim().toLowerCase().replace(/\.+$/, '');
}

export async function performLiveDnsCheck(
  record: StoreDomainRecord,
  hosting: HostingEnvironmentInfo
): Promise<{
  dnsRecords: DomainDnsRecord[];
  status: 'verified' | 'pending' | 'error';
  ownershipVerified: boolean;
  propagationHint: string | null;
  checkedAt: string;
}> {
  const checkedAt = new Date().toISOString();
  const required = buildRequiredDnsRecords(
    record.domain,
    record.verificationToken,
    hosting,
    record.role
  );

  const evaluatedRecords: DomainDnsRecord[] = [];

  for (const reqRec of required) {
    if (record.role === 'shopify_fallback' && record.domain.endsWith('.myshopify.com')) {
      try {
        const ips = await withTimeout(dnsPromises.resolve4(record.domain), 4500, 'DNS A lookup');
        const verified = ips.length > 0;
        evaluatedRecords.push({
          ...reqRec,
          actualValues: ips,
          status: verified ? 'verified' : 'pending',
          message: verified
            ? `Managed Shopify fallback resolves live (${ips.join(', ')}).`
            : 'No A records currently returned for this Shopify managed domain.',
          checkedAt
        });
      } catch (err: any) {
        const code = err?.code || 'LOOKUP_ERROR';
        evaluatedRecords.push({
          ...reqRec,
          actualValues: [],
          status: code === 'ENOTFOUND' || code === 'ENODATA' ? 'pending' : 'error',
          message:
            code === 'ENOTFOUND'
              ? `Domain ${record.domain} did not resolve (NXDOMAIN / ENOTFOUND). Ensure the Shopify store domain exists.`
              : `DNS lookup failed (${code}).`,
          checkedAt
        });
      }
      continue;
    }

    if (reqRec.type === 'A') {
      try {
        const ips = await withTimeout(dnsPromises.resolve4(reqRec.fqdn), 4500, 'DNS A lookup');
        const expectedSet = new Set(reqRec.expectedValues || [reqRec.expectedValue]);
        const matched = ips.some((ip) => expectedSet.has(ip));
        if (matched) {
          evaluatedRecords.push({
            ...reqRec,
            actualValues: ips,
            status: 'verified',
            message: `Verified: ${reqRec.fqdn} points to ${ips.join(', ')}.`,
            checkedAt
          });
        } else {
          evaluatedRecords.push({
            ...reqRec,
            actualValues: ips,
            status: 'error',
            message: `Mismatch: Currently resolves to ${ips.join(', ')}, expected ${reqRec.expectedValue}. Update the A record (@) at your domain registrar.`,
            checkedAt
          });
        }
      } catch (err: any) {
        const code = err?.code || 'LOOKUP_ERROR';
        const isNotFound = code === 'ENOTFOUND' || code === 'ENODATA';
        evaluatedRecords.push({
          ...reqRec,
          actualValues: [],
          status: isNotFound ? 'pending' : 'error',
          message: isNotFound
            ? `Pending: No A record found for ${reqRec.fqdn} (${code}). Add A record @ → ${reqRec.expectedValue} at your registrar and allow DNS propagation (5 mins – 48 hrs).`
            : `DNS lookup error (${code}): Could not query A record for ${reqRec.fqdn}.`,
          checkedAt
        });
      }
    } else if (reqRec.type === 'CNAME') {
      const expectedTarget = stripTrailingDot(reqRec.expectedValue);
      try {
        const cnames = await withTimeout(
          dnsPromises.resolveCname(reqRec.fqdn),
          4500,
          'DNS CNAME lookup'
        );
        const normalizedActual = cnames.map(stripTrailingDot);
        const matched = normalizedActual.some((c) => c === expectedTarget);
        if (matched) {
          evaluatedRecords.push({
            ...reqRec,
            actualValues: normalizedActual,
            status: 'verified',
            message: `Verified: ${reqRec.fqdn} points to ${normalizedActual.join(', ')}.`,
            checkedAt
          });
        } else {
          evaluatedRecords.push({
            ...reqRec,
            actualValues: normalizedActual,
            status: 'error',
            message: `Mismatch: ${reqRec.fqdn} points to ${normalizedActual.join(', ')}, expected ${reqRec.expectedValue}. Update the www CNAME record at your registrar.`,
            checkedAt
          });
        }
      } catch (err: any) {
        const code = err?.code || 'LOOKUP_ERROR';
        // Check if CNAME flattening / A record exists on www
        let fallbackIps: string[] = [];
        try {
          fallbackIps = await withTimeout(dnsPromises.resolve4(reqRec.fqdn), 3500, 'DNS www A lookup');
        } catch {
          fallbackIps = [];
        }

        if (fallbackIps.length > 0) {
          // If custom server or Cloudflare flattening points www to the exact expected apex IP
          const expectedRootIps =
            hosting.configuredProvider === 'google_cloud_run'
              ? CLOUD_RUN_A_RECORDS
              : hosting.configuredProvider === 'shopify'
              ? [SHOPIFY_A_RECORD]
              : hosting.configuredProvider === 'vercel'
              ? [VERCEL_A_RECORD]
              : [(hosting.customServerIp || '').trim()].filter(Boolean);

          const ipMatch = fallbackIps.some((ip) => expectedRootIps.includes(ip));
          evaluatedRecords.push({
            ...reqRec,
            actualValues: fallbackIps.map((ip) => `A:${ip}`),
            status: ipMatch ? 'verified' : 'error',
            message: ipMatch
              ? `Verified via flattened A record: ${reqRec.fqdn} resolves to ${fallbackIps.join(', ')}.`
              : `Mismatch: ${reqRec.fqdn} resolves to A ${fallbackIps.join(', ')} instead of CNAME ${reqRec.expectedValue}.`,
            checkedAt
          });
        } else {
          const isNotFound = code === 'ENOTFOUND' || code === 'ENODATA';
          evaluatedRecords.push({
            ...reqRec,
            actualValues: [],
            status: isNotFound ? 'pending' : 'error',
            message: isNotFound
              ? `Pending: No CNAME record found for ${reqRec.fqdn} (${code}). Add CNAME www → ${reqRec.expectedValue} at your registrar.`
              : `DNS lookup error (${code}): Could not query CNAME record for ${reqRec.fqdn}.`,
            checkedAt
          });
        }
      }
    } else if (reqRec.type === 'TXT') {
      const foundTxt: string[] = [];
      try {
        const subTxt = await withTimeout(
          dnsPromises.resolveTxt(reqRec.fqdn),
          4000,
          'DNS TXT sub lookup'
        );
        subTxt.forEach((chunks) => foundTxt.push(chunks.join('')));
      } catch {
        // Check apex TXT as fallback
      }
      try {
        const apexTxt = await withTimeout(
          dnsPromises.resolveTxt(record.domain),
          4000,
          'DNS TXT apex lookup'
        );
        apexTxt.forEach((chunks) => foundTxt.push(chunks.join('')));
      } catch {
        // No apex TXT
      }

      const matched = foundTxt.some((val) => val.trim().includes(reqRec.expectedValue));
      if (matched) {
        evaluatedRecords.push({
          ...reqRec,
          actualValues: foundTxt,
          status: 'verified',
          message: `Ownership verified via TXT record (${reqRec.expectedValue}).`,
          checkedAt
        });
      } else {
        evaluatedRecords.push({
          ...reqRec,
          actualValues: foundTxt,
          status: 'pending',
          message: `Pending: TXT verification token not detected on ${reqRec.fqdn} or ${record.domain}. Add TXT host "_banglaxpress-verify" with value "${reqRec.expectedValue}" at your registrar.`,
          checkedAt
        });
      }
    }
  }

  const routingRecords = evaluatedRecords.filter((r) => r.purpose !== 'ownership_verification');
  const txtRecord = evaluatedRecords.find((r) => r.purpose === 'ownership_verification');

  const allRoutingVerified =
    routingRecords.length > 0 && routingRecords.every((r) => r.status === 'verified');
  const anyRoutingError = routingRecords.some((r) => r.status === 'error');
  const txtVerified = txtRecord?.status === 'verified';

  // Ownership is strictly verified when TXT token is verified OR all routing DNS records point to the configured hosting target
  const ownershipVerified = Boolean(txtVerified || allRoutingVerified);

  let overallStatus: 'verified' | 'pending' | 'error' = 'pending';
  if (allRoutingVerified) {
    overallStatus = 'verified';
  } else if (anyRoutingError) {
    overallStatus = 'error';
  } else {
    overallStatus = 'pending';
  }

  const propagationHint =
    overallStatus === 'verified'
      ? null
      : anyRoutingError
      ? 'DNS records are currently pointing to a different server/provider. Update the records at your registrar (or align your Hosting Target profile if using a reverse proxy/cPanel) and re-check after propagation.'
      : 'DNS records are pending propagation. Changes made at your registrar typically propagate within 5–30 minutes (up to 48 hours depending on TTL).';

  return {
    dnsRecords: evaluatedRecords,
    status: overallStatus,
    ownershipVerified,
    propagationHint,
    checkedAt
  };
}

function checkHttpToHttpsRedirect(domain: string): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.request(
      {
        host: domain,
        port: 80,
        path: '/',
        method: 'HEAD',
        timeout: 3500,
        headers: { Host: domain }
      },
      (res) => {
        const status = res.statusCode || 0;
        const location = String(res.headers.location || '').toLowerCase();
        res.resume();
        resolve(status >= 300 && status < 400 && location.startsWith('https://'));
      }
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.end();
  });
}

function hostnameMatchesCert(hostname: string, subjectCn?: string, sanString?: string): boolean {
  const host = hostname.toLowerCase();
  const candidates: string[] = [];
  if (subjectCn) candidates.push(subjectCn.toLowerCase());
  if (sanString) {
    sanString.split(',').forEach((entry) => {
      const cleaned = entry.trim().replace(/^DNS:/i, '').toLowerCase();
      if (cleaned) candidates.push(cleaned);
    });
  }
  return candidates.some((pattern) => {
    if (pattern === host) return true;
    if (pattern.startsWith('*.')) {
      const suffix = pattern.slice(1); // .example.com
      return host.endsWith(suffix) && host.split('.').length === pattern.split('.').length;
    }
    return false;
  });
}

export async function performLiveSslCheck(
  domain: string,
  autoRenewSupported: boolean
): Promise<DomainSslInfo> {
  const checkedAt = new Date().toISOString();
  const cleanDomain = normalizeDomainName(domain);

  const [tlsResult, redirectsToHttps] = await Promise.all([
    new Promise<DomainSslInfo>((resolve) => {
      let settled = false;
      const done = (info: DomainSslInfo) => {
        if (settled) return;
        settled = true;
        resolve(info);
      };

      const socket = tls.connect(
        {
          host: cleanDomain,
          port: 443,
          servername: cleanDomain,
          rejectUnauthorized: false,
          timeout: 5000
        },
        () => {
          try {
            const cert = socket.getPeerCertificate();
            const protocol = socket.getProtocol() || null;
            const authorized = Boolean(socket.authorized);
            const authError = socket.authorizationError
              ? String(socket.authorizationError)
              : null;
            socket.end();

            if (!cert || !cert.valid_to) {
              done({
                status: 'error',
                httpsEnabled: false,
                autoRenew: autoRenewSupported,
                httpToHttpsRedirect: false,
                protocol,
                authorized: false,
                errorMessage: 'Server responded on port 443 without a valid X.509 certificate.',
                lastCheckedAt: checkedAt
              });
              return;
            }

            const validFromDate = cert.valid_from ? new Date(cert.valid_from) : null;
            const validToDate = new Date(cert.valid_to);
            const nowMs = Date.now();
            const isExpired = validToDate.getTime() <= nowMs;
            const daysUntilExpiry = Math.floor(
              (validToDate.getTime() - nowMs) / (1000 * 60 * 60 * 24)
            );
            const normalizeCertField = (val: string | string[] | undefined): string | null => {
              if (!val) return null;
              return Array.isArray(val) ? (val[0] || null) : String(val);
            };
            const issuerParts = [
              normalizeCertField(cert.issuer?.O),
              normalizeCertField(cert.issuer?.CN)
            ].filter(Boolean);
            const issuer = issuerParts.length > 0 ? issuerParts.join(' — ') : 'Unknown CA';
            const subjectCn = normalizeCertField(cert.subject?.CN);
            const sanList = cert.subjectaltname
              ? cert.subjectaltname
                  .split(',')
                  .map((s) => s.trim().replace(/^DNS:/i, ''))
                  .filter(Boolean)
              : [];

            const hostMatched = hostnameMatchesCert(
              cleanDomain,
              subjectCn || undefined,
              cert.subjectaltname
            );

            if (isExpired) {
              done({
                status: 'expired',
                httpsEnabled: false,
                autoRenew: autoRenewSupported,
                httpToHttpsRedirect: false,
                protocol,
                issuer,
                subjectCn,
                sanDomains: sanList,
                validFrom: validFromDate ? validFromDate.toISOString() : null,
                expiresAt: validToDate.toISOString(),
                daysUntilExpiry,
                authorized: false,
                errorMessage: `SSL certificate expired on ${validToDate.toUTCString()}. Renew certificate immediately.`,
                lastCheckedAt: checkedAt
              });
              return;
            }

            if (!authorized || !hostMatched) {
              done({
                status: 'error',
                httpsEnabled: false,
                autoRenew: autoRenewSupported,
                httpToHttpsRedirect: false,
                protocol,
                issuer,
                subjectCn,
                sanDomains: sanList,
                validFrom: validFromDate ? validFromDate.toISOString() : null,
                expiresAt: validToDate.toISOString(),
                daysUntilExpiry,
                authorized: false,
                errorMessage: !hostMatched
                  ? `Certificate hostname mismatch: Certificate covers ${sanList.join(', ') || subjectCn || 'unknown'}, not ${cleanDomain}.`
                  : `TLS certificate verification failed: ${authError || 'Untrusted issuer'}.`,
                lastCheckedAt: checkedAt
              });
              return;
            }

            done({
              status: 'active',
              httpsEnabled: true,
              autoRenew: autoRenewSupported,
              httpToHttpsRedirect: false,
              protocol,
              issuer,
              subjectCn,
              sanDomains: sanList,
              validFrom: validFromDate ? validFromDate.toISOString() : null,
              expiresAt: validToDate.toISOString(),
              daysUntilExpiry,
              authorized: true,
              errorMessage: null,
              lastCheckedAt: checkedAt,
              provisioningNote: `Live ${protocol || 'TLS'} certificate verified (${issuer}).`
            });
          } catch (err: any) {
            socket.destroy();
            done({
              status: 'error',
              httpsEnabled: false,
              autoRenew: autoRenewSupported,
              httpToHttpsRedirect: false,
              authorized: false,
              errorMessage: err?.message || 'Failed to parse TLS peer certificate.',
              lastCheckedAt: checkedAt
            });
          }
        }
      );

      socket.on('error', (err: any) => {
        const code = err?.code || 'TLS_ERROR';
        const isDnsPending = code === 'ENOTFOUND' || code === 'EAI_AGAIN';
        done({
          status: isDnsPending ? 'pending' : 'error',
          httpsEnabled: false,
          autoRenew: autoRenewSupported,
          httpToHttpsRedirect: false,
          authorized: false,
          errorMessage: isDnsPending
            ? `SSL cannot be verified yet because ${cleanDomain} does not resolve in DNS (${code}).`
            : `TLS handshake failed on port 443 (${code}): ${err?.message || 'Connection failed'}.`,
          lastCheckedAt: checkedAt
        });
      });

      socket.on('timeout', () => {
        socket.destroy();
        done({
          status: 'error',
          httpsEnabled: false,
          autoRenew: autoRenewSupported,
          httpToHttpsRedirect: false,
          authorized: false,
          errorMessage: `TLS connection to ${cleanDomain}:443 timed out after 5s.`,
          lastCheckedAt: checkedAt
        });
      });
    }),
    checkHttpToHttpsRedirect(cleanDomain)
  ]);

  return {
    ...tlsResult,
    httpToHttpsRedirect: redirectsToHttps
  };
}
