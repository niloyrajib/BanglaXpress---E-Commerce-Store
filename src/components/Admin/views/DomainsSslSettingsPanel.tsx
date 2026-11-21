import React, { useEffect, useState, useCallback, useImperativeHandle, forwardRef } from 'react';
import {
  Globe,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ShieldCheck,
  ShieldAlert,
  Lock,
  Copy,
  Check,
  RefreshCw,
  Plus,
  Trash2,
  ArrowRight,
  ExternalLink,
  Server,
  Save,
  Info,
  XCircle
} from 'lucide-react';
import type {
  DomainDnsRecord,
  DomainManagementConfig,
  HostingProviderType,
  StoreDomainRecord
} from '../../../types';
import { setConfiguredPrimaryDomain } from '../../../utils/productUrl';

export interface DomainsSslPanelHandle {
  saveDomainSettings: () => Promise<boolean>;
}

interface DomainsSslSettingsPanelProps {
  showToast: (msg: string) => void;
  onPrimaryDomainChange?: (domain: string) => void;
}

const HOSTING_PROVIDER_OPTIONS: Array<{
  value: HostingProviderType;
  label: string;
  summary: string;
}> = [
  {
    value: 'google_cloud_run',
    label: 'Google Cloud Run (Detected Runtime)',
    summary: 'A @ → 216.239.32.21 (+ .34/.36/.38.21) • CNAME www → ghs.googlehosted.com'
  },
  {
    value: 'shopify',
    label: 'Shopify Storefront Hosting',
    summary: 'A @ → 23.227.38.65 • CNAME www → shops.myshopify.com'
  },
  {
    value: 'custom_server',
    label: 'Custom Origin Server / cPanel / VPS',
    summary: 'Point A @ to your custom server IPv4 and CNAME www to your target host'
  },
  {
    value: 'cloudflare',
    label: 'Cloudflare Proxy / DNS',
    summary: 'A @ → Origin IP (Proxied) • Universal SSL (Full Strict)'
  },
  {
    value: 'vercel',
    label: 'Vercel Edge Network',
    summary: 'A @ → 76.76.21.21 • CNAME www → cname.vercel-dns.com'
  }
];

function formatDateReadable(iso?: string | null): string {
  if (!iso) return 'Not available';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not available';
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

function formatDateTimeShort(iso?: string | null): string {
  if (!iso) return 'Never checked';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never checked';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function getDnsStatusBadge(status: DomainDnsRecord['status']) {
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
        <CheckCircle2 className="w-3 h-3" />
        Verified
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
        <XCircle className="w-3 h-3" />
        Error
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
      <Clock className="w-3 h-3" />
      Pending
    </span>
  );
}

function getSslStatusBadge(status: StoreDomainRecord['ssl']['status']) {
  switch (status) {
    case 'active':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
          <Lock className="w-3 h-3" />
          Active
        </span>
      );
    case 'provisioning':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
          <RefreshCw className="w-3 h-3 animate-spin" />
          Provisioning
        </span>
      );
    case 'expired':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
          <ShieldAlert className="w-3 h-3" />
          Expired
        </span>
      );
    case 'error':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
          <AlertTriangle className="w-3 h-3" />
          Error
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
          <Clock className="w-3 h-3" />
          Pending
        </span>
      );
  }
}

export const DomainsSslSettingsPanel = forwardRef<
  DomainsSslPanelHandle,
  DomainsSslSettingsPanelProps
>(({ showToast, onPrimaryDomainChange }, ref) => {
  const [config, setConfig] = useState<DomainManagementConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedDomainId, setSelectedDomainId] = useState<string | null>(null);

  // Add Domain form state
  const [isAddFormOpen, setIsAddFormOpen] = useState(false);
  const [newDomainInput, setNewDomainInput] = useState('');
  const [newDomainRedirect, setNewDomainRedirect] = useState(true);
  const [addingDomain, setAddingDomain] = useState(false);

  // Editable global settings draft
  const [enforceHttps, setEnforceHttps] = useState(true);
  const [httpToHttpsRedirect, setHttpToHttpsRedirect] = useState(true);
  const [autoRenewSsl, setAutoRenewSsl] = useState(true);
  const [configuredProvider, setConfiguredProvider] =
    useState<HostingProviderType>('google_cloud_run');
  const [customServerIp, setCustomServerIp] = useState('151.158.158.100');
  const [customCnameTarget, setCustomCnameTarget] = useState('banglaxpress.store');
  const [savingSettings, setSavingSettings] = useState(false);

  // Action loading states
  const [checkingDnsId, setCheckingDnsId] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [checkingSslId, setCheckingSslId] = useState<string | null>(null);
  const [settingPrimaryId, setSettingPrimaryId] = useState<string | null>(null);
  const [updatingRedirectId, setUpdatingRedirectId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Inline notification banner for clear success/error feedback
  const [banner, setBanner] = useState<{
    type: 'success' | 'error' | 'warning' | 'info';
    title: string;
    detail: string;
  } | null>(null);

  const syncDraftFromConfig = useCallback(
    (cfg: DomainManagementConfig) => {
      setConfig(cfg);
      setEnforceHttps(cfg.enforceHttps);
      setHttpToHttpsRedirect(cfg.httpToHttpsRedirect);
      setAutoRenewSsl(cfg.autoRenewSsl);
      setConfiguredProvider(cfg.hosting.configuredProvider);
      setCustomServerIp(cfg.hosting.customServerIp || '');
      setCustomCnameTarget(cfg.hosting.customCnameTarget || '');
      setSelectedDomainId((prev) =>
        prev && cfg.domains.some((d) => d.id === prev) ? prev : cfg.primaryDomainId
      );
      setConfiguredPrimaryDomain(cfg.primaryDomain);
      if (onPrimaryDomainChange) onPrimaryDomainChange(cfg.primaryDomain);
    },
    [onPrimaryDomainChange]
  );

  const fetchConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/domains', {
        headers: {
          'x-admin-role': 'super_admin',
          'x-admin-user': 'AdminBX'
        }
      });
      const data = await res.json();
      if (!res.ok || !data?.config) {
        throw new Error(data?.error || 'Failed to load domain configuration.');
      }
      syncDraftFromConfig(data.config);
    } catch (err: any) {
      setBanner({
        type: 'error',
        title: 'Unable to load domain configuration',
        detail: err?.message || 'Backend API did not respond.'
      });
    } finally {
      setLoading(false);
    }
  }, [syncDraftFromConfig]);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  const handleCopyText = (value: string, keyId: string, label: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(value);
    }
    setCopiedId(keyId);
    showToast(`${label} copied: ${value}`);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleSaveSettings = useCallback(async (): Promise<boolean> => {
    setSavingSettings(true);
    try {
      const res = await fetch('/api/admin/domains/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-role': 'super_admin',
          'x-admin-user': 'AdminBX'
        },
        body: JSON.stringify({
          enforceHttps,
          httpToHttpsRedirect,
          autoRenewSsl,
          configuredProvider,
          customServerIp,
          customCnameTarget
        })
      });
      const data = await res.json();
      if (!res.ok || !data?.config) {
        throw new Error(data?.error || 'Failed to save domain settings.');
      }
      syncDraftFromConfig(data.config);
      setBanner({
        type: 'success',
        title: 'Domain & SSL settings saved',
        detail: `Saved configuration for primary domain ${data.config.primaryDomain} (${data.config.hosting.configuredProvider}).`
      });
      showToast('Domain & SSL configuration saved to database.');
      return true;
    } catch (err: any) {
      const msg = err?.message || 'Failed to save settings.';
      setBanner({
        type: 'error',
        title: 'Save failed',
        detail: msg
      });
      showToast(msg);
      return false;
    } finally {
      setSavingSettings(false);
    }
  }, [
    enforceHttps,
    httpToHttpsRedirect,
    autoRenewSsl,
    configuredProvider,
    customServerIp,
    customCnameTarget,
    syncDraftFromConfig,
    showToast
  ]);

  useImperativeHandle(
    ref,
    () => ({
      saveDomainSettings: handleSaveSettings
    }),
    [handleSaveSettings]
  );

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDomainInput.trim()) return;
    setAddingDomain(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/domains', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-role': 'super_admin',
          'x-admin-user': 'AdminBX'
        },
        body: JSON.stringify({
          domain: newDomainInput.trim(),
          redirectToPrimary: newDomainRedirect,
          redirectType: 301
        })
      });
      const data = await res.json();
      if (!res.ok || !data?.config) {
        throw new Error(data?.error || 'Could not add domain.');
      }
      syncDraftFromConfig(data.config);
      if (data.domain?.id) {
        setSelectedDomainId(data.domain.id);
      }
      setNewDomainInput('');
      setIsAddFormOpen(false);
      setBanner({
        type: 'info',
        title: `Domain "${data.domain.domain}" added (Pending Verification)`,
        detail:
          'Configure the required DNS and TXT ownership records below at your domain registrar, then click "Check DNS" to verify.'
      });
      showToast(`Added "${data.domain.domain}". Configure DNS records to verify.`);
    } catch (err: any) {
      const msg = err?.message || 'Failed to add domain.';
      setBanner({ type: 'error', title: 'Could not add domain', detail: msg });
      showToast(msg);
    } finally {
      setAddingDomain(false);
    }
  };

  const handleCheckDns = async (domainRec: StoreDomainRecord) => {
    setCheckingDnsId(domainRec.id);
    setSelectedDomainId(domainRec.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/domains/${encodeURIComponent(domainRec.id)}/check-dns`, {
        method: 'POST',
        headers: {
          'x-admin-role': 'super_admin',
          'x-admin-user': 'AdminBX'
        }
      });
      const data = await res.json();
      if (!res.ok || !data?.config) {
        throw new Error(data?.error || 'Live DNS check failed.');
      }
      syncDraftFromConfig(data.config);
      const updated: StoreDomainRecord = data.domain;
      if (updated.status === 'verified') {
        setBanner({
          type: 'success',
          title: `DNS Verified for ${updated.domain}`,
          detail: `All required routing DNS records match live configuration. SSL status: ${updated.ssl.status.toUpperCase()}.`
        });
        showToast(`DNS records verified for ${updated.domain}!`);
      } else if (updated.status === 'error') {
        setBanner({
          type: 'error',
          title: `DNS Mismatch Detected on ${updated.domain}`,
          detail:
            updated.propagationHint ||
            'One or more DNS records point to a different server. Review the Required DNS Records table below.'
        });
        showToast(`DNS mismatch found for ${updated.domain}. Review instructions below.`);
      } else {
        setBanner({
          type: 'warning',
          title: `DNS Pending Propagation for ${updated.domain}`,
          detail:
            updated.propagationHint ||
            'DNS records have not propagated yet. Allow 5 minutes to 48 hours after updating your registrar.'
        });
        showToast(`DNS pending for ${updated.domain}.`);
      }
    } catch (err: any) {
      const msg = err?.message || 'DNS check failed.';
      setBanner({ type: 'error', title: 'DNS Check Error', detail: msg });
      showToast(msg);
    } finally {
      setCheckingDnsId(null);
    }
  };

  const handleVerifyDomain = async (domainRec: StoreDomainRecord) => {
    setVerifyingId(domainRec.id);
    setSelectedDomainId(domainRec.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/domains/${encodeURIComponent(domainRec.id)}/verify`, {
        method: 'POST',
        headers: {
          'x-admin-role': 'super_admin',
          'x-admin-user': 'AdminBX'
        }
      });
      const data = await res.json();
      if (!res.ok || !data?.config) {
        throw new Error(data?.error || 'Domain verification failed.');
      }
      syncDraftFromConfig(data.config);
      setBanner({
        type: data.verified ? 'success' : data.ownershipVerified ? 'warning' : 'error',
        title: data.verified
          ? `Domain "${domainRec.domain}" Verified`
          : `Verification Incomplete for "${domainRec.domain}"`,
        detail: data.message
      });
      showToast(data.message);
    } catch (err: any) {
      const msg = err?.message || 'Verification failed.';
      setBanner({ type: 'error', title: 'Verification Error', detail: msg });
      showToast(msg);
    } finally {
      setVerifyingId(null);
    }
  };

  const handleCheckSsl = async (domainRec: StoreDomainRecord, requestProvision = false) => {
    setCheckingSslId(domainRec.id);
    setSelectedDomainId(domainRec.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/domains/${encodeURIComponent(domainRec.id)}/check-ssl`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-role': 'super_admin',
          'x-admin-user': 'AdminBX'
        },
        body: JSON.stringify({ requestProvision })
      });
      const data = await res.json();
      if (!res.ok || !data?.config) {
        throw new Error(data?.error || 'SSL status check failed.');
      }
      syncDraftFromConfig(data.config);
      const ssl = data.domain?.ssl;
      if (ssl?.status === 'active') {
        setBanner({
          type: 'success',
          title: `SSL Certificate Active on ${domainRec.domain}`,
          detail: `${ssl.protocol || 'TLS'} certificate issued by ${ssl.issuer || 'Verified CA'}, valid until ${formatDateReadable(ssl.expiresAt)} (${ssl.daysUntilExpiry ?? '—'} days remaining).`
        });
        showToast(`Active SSL verified for ${domainRec.domain}.`);
      } else if (ssl?.status === 'provisioning') {
        setBanner({
          type: 'info',
          title: `SSL Provisioning Ready for ${domainRec.domain}`,
          detail: ssl.provisioningNote || 'DNS verified; waiting on managed TLS issuance.'
        });
        showToast(`SSL provisioning status updated for ${domainRec.domain}.`);
      } else {
        setBanner({
          type: 'error',
          title: `SSL Certificate Issue on ${domainRec.domain}`,
          detail:
            ssl?.errorMessage ||
            'Could not verify an active trusted SSL certificate on port 443.'
        });
        showToast(ssl?.errorMessage || `SSL check reported an error for ${domainRec.domain}.`);
      }
    } catch (err: any) {
      const msg = err?.message || 'SSL check failed.';
      setBanner({ type: 'error', title: 'SSL Check Failed', detail: msg });
      showToast(msg);
    } finally {
      setCheckingSslId(null);
    }
  };

  const handleSetPrimary = async (domainRec: StoreDomainRecord) => {
    setSettingPrimaryId(domainRec.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/domains/${encodeURIComponent(domainRec.id)}/set-primary`, {
        method: 'POST',
        headers: {
          'x-admin-role': 'super_admin',
          'x-admin-user': 'AdminBX'
        }
      });
      const data = await res.json();
      if (data?.config) {
        syncDraftFromConfig(data.config);
      }
      if (!res.ok) {
        setBanner({
          type: 'error',
          title: `Cannot activate "${domainRec.domain}" as Primary Domain`,
          detail:
            data?.error ||
            'Domain ownership and DNS records must be verified before activating as primary.'
        });
        showToast(data?.error || 'Verify domain ownership first.');
        return;
      }
      setBanner({
        type: 'success',
        title: `Primary Domain Updated to ${domainRec.domain}`,
        detail:
          'All canonical store links and secondary domain redirects now point to this primary domain without redirect loops.'
      });
      showToast(`Primary domain changed to ${domainRec.domain}!`);
    } catch (err: any) {
      const msg = err?.message || 'Failed to change primary domain.';
      setBanner({ type: 'error', title: 'Primary Domain Update Failed', detail: msg });
      showToast(msg);
    } finally {
      setSettingPrimaryId(null);
    }
  };

  const handleToggleRedirect = async (
    domainRec: StoreDomainRecord,
    redirectToPrimary: boolean,
    redirectType: 301 | 302 = domainRec.redirectType || 301
  ) => {
    setUpdatingRedirectId(domainRec.id);
    try {
      const res = await fetch(`/api/admin/domains/${encodeURIComponent(domainRec.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-role': 'super_admin',
          'x-admin-user': 'AdminBX'
        },
        body: JSON.stringify({ redirectToPrimary, redirectType })
      });
      const data = await res.json();
      if (!res.ok || !data?.config) {
        throw new Error(data?.error || 'Could not update redirect setting.');
      }
      syncDraftFromConfig(data.config);
      showToast(
        redirectToPrimary
          ? `${domainRec.domain} set to ${redirectType} redirect → ${data.config.primaryDomain}`
          : `Redirect disabled for ${domainRec.domain}`
      );
    } catch (err: any) {
      const msg = err?.message || 'Failed to update redirect.';
      setBanner({ type: 'error', title: 'Redirect Update Failed', detail: msg });
      showToast(msg);
    } finally {
      setUpdatingRedirectId(null);
    }
  };

  const handleDeleteDomain = async (domainRec: StoreDomainRecord) => {
    setDeletingId(domainRec.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/domains/${encodeURIComponent(domainRec.id)}`, {
        method: 'DELETE',
        headers: {
          'x-admin-role': 'super_admin',
          'x-admin-user': 'AdminBX'
        }
      });
      const data = await res.json();
      if (!res.ok || !data?.config) {
        throw new Error(data?.error || 'Failed to remove domain.');
      }
      syncDraftFromConfig(data.config);
      setBanner({
        type: 'info',
        title: `Removed "${domainRec.domain}"`,
        detail: 'Secondary domain disconnected from store domain settings.'
      });
      showToast(`Removed domain "${domainRec.domain}".`);
    } catch (err: any) {
      const msg = err?.message || 'Could not remove domain.';
      setBanner({ type: 'error', title: 'Remove Domain Failed', detail: msg });
      showToast(msg);
    } finally {
      setDeletingId(null);
    }
  };

  if (loading || !config) {
    return (
      <div className="space-y-5 max-w-4xl text-xs">
        <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-xs flex items-center gap-3 text-gray-500">
          <RefreshCw className="w-4 h-4 animate-spin text-emerald-600" />
          <span>Loading live domain, DNS, and SSL configuration...</span>
        </div>
      </div>
    );
  }

  const primaryRecord =
    config.domains.find((d) => d.id === config.primaryDomainId || d.role === 'primary') ||
    config.domains[0];
  const secondaryDomains = config.domains.filter((d) => d.id !== primaryRecord?.id);
  const inspectedDomain =
    config.domains.find((d) => d.id === selectedDomainId) || primaryRecord;

  const hasUnsavedSettings =
    enforceHttps !== config.enforceHttps ||
    httpToHttpsRedirect !== config.httpToHttpsRedirect ||
    autoRenewSsl !== config.autoRenewSsl ||
    configuredProvider !== config.hosting.configuredProvider ||
    (customServerIp || '') !== (config.hosting.customServerIp || '') ||
    (customCnameTarget || '') !== (config.hosting.customCnameTarget || '');

  return (
    <div className="space-y-5 max-w-4xl text-xs">
      {/* Feedback Notification Banner */}
      {banner && (
        <div
          className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : banner.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-950'
              : banner.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-950'
              : 'bg-blue-50 border-blue-200 text-blue-950'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : banner.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-bold text-xs">{banner.title}</p>
              <p className="text-[11px] opacity-90 mt-0.5 leading-relaxed">{banner.detail}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-gray-400 hover:text-gray-700 text-[11px] font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* A. PRIMARY DOMAIN & CONNECTED DOMAINS CARD (Matches Screenshot Structure) */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
        <div className="border-b border-gray-100 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-emerald-600" />
              <span>Custom Domains & SSL Encryption</span>
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Primary domain, connected fallback domains, live DNS verification, and SSL certificates.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsAddFormOpen((v) => !v)}
              className="px-3 py-1.5 bg-gray-900 hover:bg-gray-800 text-white rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-400" />
              <span>Add New Domain</span>
            </button>
          </div>
        </div>

        {/* Inline Add New Domain Form */}
        {isAddFormOpen && (
          <form
            onSubmit={handleAddDomain}
            className="p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-gray-900 text-xs">Connect a Custom Domain</h4>
              <button
                type="button"
                onClick={() => setIsAddFormOpen(false)}
                className="text-[11px] text-gray-500 hover:text-gray-900 cursor-pointer"
              >
                Cancel
              </button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newDomainInput}
                onChange={(e) => setNewDomainInput(e.target.value)}
                placeholder="e.g. banglaxpress.store or shop.banglaxpress.store"
                className="flex-1 px-3 py-2 bg-white border border-gray-300 rounded-lg text-xs font-mono outline-hidden focus:border-gray-900"
              />
              <button
                type="submit"
                disabled={addingDomain || !newDomainInput.trim()}
                className="px-4 py-2 bg-[#008060] hover:bg-[#006e52] disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {addingDomain ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>Add Domain</span>
              </button>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-gray-600 cursor-pointer">
              <input
                type="checkbox"
                checked={newDomainRedirect}
                onChange={(e) => setNewDomainRedirect(e.target.checked)}
                className="rounded border-gray-300 text-emerald-600"
              />
              <span>
                Redirect traffic from this domain to primary domain (
                <span className="font-mono font-semibold">{primaryRecord.domain}</span>) via 301 Permanent Redirect
              </span>
            </label>
          </form>
        )}

        {/* PRIMARY DOMAIN HIGHLIGHT CARD */}
        {primaryRecord && (
          <div className="p-4 bg-emerald-50/50 rounded-xl border border-emerald-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-emerald-950 font-mono text-sm">
                    {primaryRecord.domain}
                  </span>
                  <span className="px-2 py-0.5 bg-emerald-200 text-emerald-900 rounded font-bold text-[10px]">
                    Primary Domain
                  </span>
                  {getDnsStatusBadge(primaryRecord.status)}
                  {getSslStatusBadge(primaryRecord.ssl.status)}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-emerald-900/90">
                  <span>
                    <strong>SSL Certificate:</strong>{' '}
                    {primaryRecord.ssl.status === 'active'
                      ? `Active (${primaryRecord.ssl.protocol || 'TLS 1.3'}${
                          primaryRecord.ssl.issuer ? ` • ${primaryRecord.ssl.issuer}` : ''
                        })`
                      : primaryRecord.ssl.status === 'pending'
                      ? 'Pending Check'
                      : primaryRecord.ssl.status === 'provisioning'
                      ? 'Provisioning'
                      : 'Error / Action Required'}
                  </span>
                  <span>
                    <strong>HTTPS:</strong> {config.enforceHttps ? 'Enabled' : 'Disabled'}
                  </span>
                  <span>
                    <strong>Auto-renew SSL:</strong>{' '}
                    {config.autoRenewSsl && config.hosting.autoRenewSupported
                      ? 'Enabled'
                      : config.autoRenewSsl
                      ? 'Managed by Origin Server'
                      : 'Disabled'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-emerald-800/80">
                  <span>Primary Domain: Yes</span>
                  <span>
                    Ownership:{' '}
                    {primaryRecord.ownershipVerified ? 'Verified' : 'Unverified (Check DNS / TXT)'}
                  </span>
                  {primaryRecord.ssl.expiresAt && (
                    <span>
                      SSL Expires: {formatDateReadable(primaryRecord.ssl.expiresAt)} (
                      {primaryRecord.ssl.daysUntilExpiry}d left)
                    </span>
                  )}
                  <span>Last Checked: {formatDateTimeShort(primaryRecord.lastDnsCheckedAt)}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCheckDns(primaryRecord)}
                  disabled={checkingDnsId === primaryRecord.id}
                  className="px-2.5 py-1.5 bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      checkingDnsId === primaryRecord.id ? 'animate-spin' : ''
                    }`}
                  />
                  <span>Check DNS</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleVerifyDomain(primaryRecord)}
                  disabled={verifyingId === primaryRecord.id}
                  className="px-2.5 py-1.5 bg-[#008060] hover:bg-[#006e52] text-white rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{verifyingId === primaryRecord.id ? 'Verifying...' : 'Verify Domain'}</span>
                </button>
                <a
                  href={`https://${primaryRecord.domain}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 bg-white hover:bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg"
                  title={`Open https://${primaryRecord.domain}`}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {primaryRecord.propagationHint && (
              <div className="p-2.5 bg-white/90 rounded-lg border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                <span>{primaryRecord.propagationHint}</span>
              </div>
            )}
          </div>
        )}

        {/* B. CONNECTED SECONDARY & FALLBACK DOMAINS */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between pt-1">
            <h4 className="font-bold text-gray-800 text-xs">
              Connected Domains & Redirects ({secondaryDomains.length})
            </h4>
            <span className="text-[11px] text-gray-500">
              Loop-safe redirects point secondary domains to{' '}
              <span className="font-mono font-semibold text-gray-700">{primaryRecord.domain}</span>
            </span>
          </div>

          {secondaryDomains.map((dom) => {
            const isSelected = inspectedDomain?.id === dom.id;
            return (
              <div
                key={dom.id}
                className={`p-3.5 rounded-xl border transition-colors ${
                  isSelected
                    ? 'bg-gray-50 border-gray-400 shadow-2xs'
                    : 'bg-gray-50/70 border-gray-200 hover:border-gray-300'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedDomainId(dom.id)}
                        className="font-bold text-gray-900 font-mono text-xs hover:underline cursor-pointer text-left"
                      >
                        {dom.domain}
                      </button>
                      <span className="px-2 py-0.5 bg-gray-200 text-gray-700 rounded font-bold text-[10px]">
                        {dom.role === 'shopify_fallback'
                          ? 'Managed Fallback'
                          : dom.redirectToPrimary
                          ? 'Redirecting to Primary'
                          : 'Secondary Domain'}
                      </span>
                      {getDnsStatusBadge(dom.status)}
                      {getSslStatusBadge(dom.ssl.status)}
                    </div>
                    <p className="text-[11px] text-gray-500 flex flex-wrap items-center gap-1.5">
                      {dom.role === 'shopify_fallback' ? (
                        <span>Default Shopify fallback domain</span>
                      ) : (
                        <span>Optional secondary domain</span>
                      )}
                      {dom.redirectToPrimary && (
                        <>
                          <ArrowRight className="w-3 h-3 text-gray-400" />
                          <span className="font-mono text-gray-700">
                            {dom.redirectType} → https://{primaryRecord.domain}
                          </span>
                        </>
                      )}
                      <span className="text-gray-400">•</span>
                      <span>Checked: {formatDateTimeShort(dom.lastDnsCheckedAt)}</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Redirect toggle */}
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-gray-200 rounded-lg text-[11px] text-gray-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dom.redirectToPrimary}
                        disabled={updatingRedirectId === dom.id}
                        onChange={(e) => handleToggleRedirect(dom, e.target.checked)}
                        className="rounded border-gray-300 text-emerald-600"
                      />
                      <span>Redirect to primary</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => handleCheckDns(dom)}
                      disabled={checkingDnsId === dom.id}
                      className="px-2.5 py-1 bg-white hover:bg-gray-100 border border-gray-300 text-gray-700 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${checkingDnsId === dom.id ? 'animate-spin' : ''}`}
                      />
                      <span>Check DNS</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetPrimary(dom)}
                      disabled={settingPrimaryId === dom.id}
                      className="px-2.5 py-1 bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-lg text-[11px] font-bold cursor-pointer"
                      title="Requires verified domain ownership before activating"
                    >
                      {settingPrimaryId === dom.id ? 'Checking...' : 'Set as Primary'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteDomain(dom)}
                      disabled={deletingId === dom.id}
                      className="p-1.5 bg-white hover:bg-rose-50 border border-gray-200 hover:border-rose-200 text-gray-500 hover:text-rose-600 rounded-lg cursor-pointer"
                      title={`Remove ${dom.domain}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* C. DNS CONFIGURATION MANAGEMENT CARD */}
      <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
        <div className="border-b border-gray-100 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <Server className="w-4 h-4 text-emerald-600" />
              <span>DNS Configuration Management</span>
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Live DNS verification against your hosting provider&apos;s required records.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={inspectedDomain?.id || ''}
              onChange={(e) => setSelectedDomainId(e.target.value)}
              className="px-2.5 py-1.5 bg-gray-50 border border-gray-300 rounded-lg text-[11px] font-mono font-semibold text-gray-800 outline-hidden focus:border-gray-900"
            >
              {config.domains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.domain} ({d.role === 'primary' ? 'Primary' : 'Secondary'})
                </option>
              ))}
            </select>

            {inspectedDomain && (
              <button
                type="button"
                onClick={() => handleCheckDns(inspectedDomain)}
                disabled={checkingDnsId === inspectedDomain.id}
                className="px-3 py-1.5 bg-gray-900 hover:bg-gray-800 text-white rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-emerald-400 ${
                    checkingDnsId === inspectedDomain.id ? 'animate-spin' : ''
                  }`}
                />
                <span>Check DNS</span>
              </button>
            )}
          </div>
        </div>

        {/* Detected Hosting Provider & Target Profile Selector */}
        <div className="p-3.5 bg-gray-50 rounded-xl border border-gray-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-gray-900 text-xs">Hosting Environment</span>
                <span className="px-2 py-0.5 bg-blue-100 text-blue-800 border border-blue-200 rounded-full text-[10px] font-bold">
                  Auto-Detected: {config.hosting.detectedProviderLabel}
                </span>
              </div>
              <p className="text-[11px] text-gray-600 mt-1 leading-relaxed">
                {config.hosting.dnsGuideNote}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                Active DNS Hosting Profile
              </label>
              <select
                value={configuredProvider}
                onChange={(e) => setConfiguredProvider(e.target.value as HostingProviderType)}
                className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs outline-hidden focus:border-gray-900"
              >
                {HOSTING_PROVIDER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {(configuredProvider === 'custom_server' || configuredProvider === 'cloudflare') && (
              <>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                    Origin Server IPv4 (A Record)
                  </label>
                  <input
                    type="text"
                    value={customServerIp}
                    onChange={(e) => setCustomServerIp(e.target.value)}
                    placeholder="e.g. 151.158.158.100"
                    className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-mono outline-hidden focus:border-gray-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                    www CNAME Target
                  </label>
                  <input
                    type="text"
                    value={customCnameTarget}
                    onChange={(e) => setCustomCnameTarget(e.target.value)}
                    placeholder="e.g. banglaxpress.store"
                    className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-mono outline-hidden focus:border-gray-900"
                  />
                </div>
              </>
            )}
          </div>

          {hasUnsavedSettings && (
            <div className="flex items-center justify-between p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
              <span>
                Hosting profile or SSL preferences changed. Click <strong>Save Changes</strong> to
                apply and recompute required DNS records.
              </span>
              <button
                type="button"
                onClick={handleSaveSettings}
                disabled={savingSettings}
                className="px-3 py-1 bg-gray-900 text-white rounded-md font-bold text-[11px] cursor-pointer shrink-0 ml-2"
              >
                {savingSettings ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          )}
        </div>

        {/* Required DNS Records Table with Copy & Per-Record Status */}
        {inspectedDomain && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-gray-900 text-xs">
                Required DNS Records for{' '}
                <span className="font-mono text-emerald-700">{inspectedDomain.domain}</span>
              </h4>
              <span className="text-[10px] text-gray-500">
                Registrar API: Not connected — apply these records manually at your DNS provider
              </span>
            </div>

            <div className="overflow-x-auto border border-gray-200 rounded-xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-[10px] uppercase tracking-wider text-gray-500">
                    <th className="py-2.5 px-3 font-bold">Type</th>
                    <th className="py-2.5 px-3 font-bold">Host</th>
                    <th className="py-2.5 px-3 font-bold">Required Value</th>
                    <th className="py-2.5 px-3 font-bold">Current Live DNS</th>
                    <th className="py-2.5 px-3 font-bold">Status</th>
                    <th className="py-2.5 px-3 font-bold text-right">Copy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white">
                  {inspectedDomain.dnsRecords.map((rec) => (
                    <React.Fragment key={rec.id}>
                      <tr className="hover:bg-gray-50/70">
                        <td className="py-2.5 px-3 font-mono font-bold text-gray-900">
                          <span className="px-1.5 py-0.5 rounded bg-gray-100 border border-gray-200">
                            {rec.type}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-gray-800">{rec.host}</td>
                        <td className="py-2.5 px-3 font-mono text-gray-900 break-all">
                          {rec.expectedValue}
                          {rec.expectedValues && rec.expectedValues.length > 1 && (
                            <span className="block text-[10px] text-gray-400 mt-0.5">
                              Also accepts: {rec.expectedValues.slice(1).join(', ')}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-gray-600 break-all">
                          {rec.actualValues.length > 0 ? (
                            rec.actualValues.join(', ')
                          ) : (
                            <span className="text-gray-400 italic">Not detected</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">{getDnsStatusBadge(rec.status)}</td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyText(
                                rec.expectedValue,
                                rec.id,
                                `${rec.type} (${rec.host}) record`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-md text-[10px] font-bold cursor-pointer transition-colors"
                          >
                            {copiedId === rec.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                      {rec.status !== 'verified' && rec.message && (
                        <tr
                          className={
                            rec.status === 'error' ? 'bg-rose-50/40' : 'bg-amber-50/40'
                          }
                        >
                          <td colSpan={6} className="px-3 py-1.5 text-[11px]">
                            <span
                              className={
                                rec.status === 'error' ? 'text-rose-800' : 'text-amber-800'
                              }
                            >
                              {rec.message}
                            </span>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* D. SSL CERTIFICATE & HTTPS MANAGEMENT CARD */}
      {inspectedDomain && (
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
          <div className="border-b border-gray-100 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-600" />
                <span>SSL Certificate & HTTPS Management</span>
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Live X.509 certificate monitoring, TLS expiry tracking, and HTTPS enforcement for{' '}
                <span className="font-mono font-semibold text-gray-700">
                  {inspectedDomain.domain}
                </span>
                .
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleCheckSsl(inspectedDomain, false)}
                disabled={checkingSslId === inspectedDomain.id}
                className="px-2.5 py-1.5 bg-white hover:bg-gray-50 border border-gray-300 text-gray-800 rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    checkingSslId === inspectedDomain.id ? 'animate-spin' : ''
                  }`}
                />
                <span>Check SSL</span>
              </button>
              <button
                type="button"
                onClick={() => handleCheckSsl(inspectedDomain, true)}
                disabled={checkingSslId === inspectedDomain.id}
                className="px-3 py-1.5 bg-[#008060] hover:bg-[#006e52] text-white rounded-lg text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Provision / Renew SSL</span>
              </button>
            </div>
          </div>

          {/* Live Certificate Metadata Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
              <span className="text-[10px] uppercase tracking-wider text-gray-500 font-bold block">
                Certificate Status
              </span>
              <div className="mt-1">{getSslStatusBadge(inspectedDomain.ssl.status)}</div>
            </div>
            <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
              <span className="text-[10px] uppercase tracking-wider text-gray-500 font-bold block">
                Issuer / Protocol
              </span>
              <span className="font-bold text-gray-900 mt-1 block truncate">
                {inspectedDomain.ssl.issuer || 'Not inspected'}
              </span>
              {inspectedDomain.ssl.protocol && (
                <span className="text-[10px] font-mono text-emerald-700">
                  {inspectedDomain.ssl.protocol}
                </span>
              )}
            </div>
            <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
              <span className="text-[10px] uppercase tracking-wider text-gray-500 font-bold block">
                Activated On
              </span>
              <span className="font-bold text-gray-900 mt-1 block">
                {formatDateReadable(inspectedDomain.ssl.validFrom)}
              </span>
            </div>
            <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
              <span className="text-[10px] uppercase tracking-wider text-gray-500 font-bold block">
                Expires On
              </span>
              <span className="font-bold text-gray-900 mt-1 block">
                {formatDateReadable(inspectedDomain.ssl.expiresAt)}
              </span>
              {typeof inspectedDomain.ssl.daysUntilExpiry === 'number' && (
                <span
                  className={`text-[10px] font-semibold ${
                    inspectedDomain.ssl.daysUntilExpiry <= 14
                      ? 'text-rose-600'
                      : 'text-emerald-700'
                  }`}
                >
                  {inspectedDomain.ssl.daysUntilExpiry} days remaining
                </span>
              )}
            </div>
          </div>

          {/* SSL Error or Provisioning Notice */}
          {inspectedDomain.ssl.errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-[11px]">
                <p className="font-bold">SSL Certificate Error</p>
                <p className="mt-0.5">{inspectedDomain.ssl.errorMessage}</p>
              </div>
            </div>
          )}

          {!inspectedDomain.ssl.errorMessage && inspectedDomain.ssl.provisioningNote && (
            <div className="p-3 bg-emerald-50/60 border border-emerald-200 rounded-xl text-emerald-900 flex items-start gap-2.5 text-[11px]">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{inspectedDomain.ssl.provisioningNote}</span>
            </div>
          )}

          {/* Global HTTPS & Auto-Renew Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <label className="p-3 bg-gray-50 rounded-xl border border-gray-200 flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={enforceHttps}
                onChange={(e) => setEnforceHttps(e.target.checked)}
                className="mt-0.5 rounded border-gray-300 text-emerald-600"
              />
              <div>
                <span className="font-bold text-gray-900 block">HTTPS Enforcement</span>
                <span className="text-[10px] text-gray-500">
                  Serve all store pages & checkout over encrypted HTTPS
                </span>
              </div>
            </label>

            <label className="p-3 bg-gray-50 rounded-xl border border-gray-200 flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={httpToHttpsRedirect}
                onChange={(e) => setHttpToHttpsRedirect(e.target.checked)}
                className="mt-0.5 rounded border-gray-300 text-emerald-600"
              />
              <div>
                <span className="font-bold text-gray-900 block">HTTP → HTTPS Redirect</span>
                <span className="text-[10px] text-gray-500">
                  Automatically redirect HTTP visitors to HTTPS (301)
                </span>
              </div>
            </label>

            <label className="p-3 bg-gray-50 rounded-xl border border-gray-200 flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={autoRenewSsl}
                onChange={(e) => setAutoRenewSsl(e.target.checked)}
                className="mt-0.5 rounded border-gray-300 text-emerald-600"
              />
              <div>
                <span className="font-bold text-gray-900 block">Auto-Renew SSL</span>
                <span className="text-[10px] text-gray-500">
                  {config.hosting.autoRenewSupported
                    ? 'Enabled on supported managed hosting'
                    : 'Managed via origin server AutoSSL / Certbot'}
                </span>
              </div>
            </label>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-gray-100">
            <span className="text-[11px] text-gray-500">
              Last saved: {formatDateTimeShort(config.updatedAt)} by {config.updatedBy}
            </span>
            <button
              type="button"
              onClick={handleSaveSettings}
              disabled={savingSettings}
              className="px-4 py-2 bg-[#1a1a1a] hover:bg-[#303030] disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center gap-2 shadow-xs cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-emerald-400" />
              <span>{savingSettings ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
});

DomainsSslSettingsPanel.displayName = 'DomainsSslSettingsPanel';
