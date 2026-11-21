import React, { useEffect, useState } from 'react';
import {
  Key,
  Plug,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  ExternalLink,
  Shield,
  Sliders,
  DollarSign,
  Lock,
  Unplug,
  X,
  Plus,
  Eye,
  EyeOff
} from 'lucide-react';
import { DropshipPlatform } from '../../../types';
import {
  DropshipBootstrapPayload,
  PricingPreset,
  PricingRuleRecord,
  RolePermissions,
  SupplierRecord
} from '../../../types/dropship';
import { dropshipApi } from '../../../utils/dropshipClient';
import { OFFICIAL_CATEGORIES } from '../../../utils/categoryTaxonomy';

interface ConnectSuppliersProps {
  bootstrap: DropshipBootstrapPayload;
  permissions: RolePermissions;
  onBootstrapUpdate: (next: DropshipBootstrapPayload) => void;
  onOpenSupplierWorkspace?: (supplierId: DropshipPlatform) => void;
  showToast: (msg: string) => void;
}

export const ConnectSuppliersView: React.FC<ConnectSuppliersProps> = ({
  bootstrap,
  permissions,
  onBootstrapUpdate,
  onOpenSupplierWorkspace,
  showToast
}) => {
  const [configuringSupplier, setConfiguringSupplier] = useState<SupplierRecord | null>(null);
  const [modalTab, setModalTab] = useState<'credentials' | 'operations' | 'profile'>('credentials');
  const [credForm, setCredForm] = useState<Record<string, any>>({});
  const [visibleFields, setVisibleFields] = useState<Record<string, boolean>>({});
  const [revealingSecrets, setRevealingSecrets] = useState(false);
  const [revealedLoaded, setRevealedLoaded] = useState(false);
  const [testingId, setTestingId] = useState<DropshipPlatform | null>(null);
  const [savingCreds, setSavingCreds] = useState(false);

  const openConfigModal = (supplier: SupplierRecord) => {
    const existingCred = bootstrap.credentials.find((c) => c.supplierId === supplier.id);
    const existingConn = bootstrap.connections.find((c) => c.supplierId === supplier.id);
    const currentFx =
      bootstrap.exchangeRates.find((r) => r.currency === supplier.defaultCurrency)?.rateToBDT ??
      (supplier.defaultCurrency === 'USD' ? 125 : 17.2);

    setCredForm({
      apiKey: '',
      appSecret: '',
      accessToken: '',
      partnerGatewayUrl: existingCred?.partnerGatewayUrl || '',
      accountId: existingCred?.accountId || '',
      name: supplier.name,
      domain: supplier.domain,
      region: supplier.region,
      defaultCurrency: supplier.defaultCurrency,
      apiAvailability: supplier.apiAvailability,
      developerPortalUrl: supplier.developerPortalUrl,
      accountRequirements: supplier.accountRequirements,
      rateLimitNote: supplier.rateLimitNote,
      integrationProviderMode: existingConn?.integrationProviderMode || 'official_api',
      accountTier: existingConn?.accountTier || '',
      warehouseLocation: existingConn?.warehouseLocation || '',
      defaultShippingMethod: existingConn?.defaultShippingMethod || '',
      syncInterval: existingConn?.syncInterval || 'manual',
      autoSyncEnabled: Boolean(existingConn?.autoSyncEnabled),
      exchangeRateToBDT: currentFx
    });
    setVisibleFields({});
    setRevealedLoaded(false);
    setModalTab('credentials');
    setConfiguringSupplier(supplier);
  };

  const handleToggleRevealField = async (fieldKey: string) => {
    const nextVisible = !visibleFields[fieldKey];
    setVisibleFields((prev) => ({ ...prev, [fieldKey]: nextVisible }));

    if (nextVisible && !revealedLoaded && configuringSupplier) {
      setRevealingSecrets(true);
      try {
        const revealed = await dropshipApi.revealCredentials(configuringSupplier.id);
        setCredForm((prev) => ({
          ...prev,
          apiKey: prev.apiKey || revealed.apiKey || '',
          appSecret: prev.appSecret || revealed.appSecret || '',
          accessToken: prev.accessToken || revealed.accessToken || '',
          partnerGatewayUrl: prev.partnerGatewayUrl || revealed.partnerGatewayUrl || '',
          accountId: prev.accountId || revealed.accountId || ''
        }));
        setRevealedLoaded(true);
      } catch (err: any) {
        showToast(err?.message || 'Unable to reveal saved secret.');
      } finally {
        setRevealingSecrets(false);
      }
    }
  };

  const handleRevealAll = async () => {
    if (!configuringSupplier) return;
    setRevealingSecrets(true);
    try {
      const revealed = await dropshipApi.revealCredentials(configuringSupplier.id);
      setCredForm((prev) => ({
        ...prev,
        apiKey: prev.apiKey || revealed.apiKey || '',
        appSecret: prev.appSecret || revealed.appSecret || '',
        accessToken: prev.accessToken || revealed.accessToken || '',
        partnerGatewayUrl: prev.partnerGatewayUrl || revealed.partnerGatewayUrl || '',
        accountId: prev.accountId || revealed.accountId || ''
      }));
      setVisibleFields({ apiKey: true, appSecret: true, accessToken: true });
      setRevealedLoaded(true);
    } catch (err: any) {
      showToast(err?.message || 'Unable to reveal saved secrets.');
    } finally {
      setRevealingSecrets(false);
    }
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configuringSupplier) return;
    setSavingCreds(true);
    try {
      const res: any = await dropshipApi.saveCredentials(configuringSupplier.id, credForm);
      onBootstrapUpdate(res.bootstrap);
      showToast(
        res?.testResult?.message ||
          `Saved & verified all settings for ${configuringSupplier.name}.`
      );
      setConfiguringSupplier(null);
    } catch (err: any) {
      showToast(err?.message || 'Failed to store configuration.');
    } finally {
      setSavingCreds(false);
    }
  };

  const handleTestConnection = async (supplier: SupplierRecord) => {
    setTestingId(supplier.id);
    try {
      const res = await dropshipApi.testConnection(supplier.id);
      onBootstrapUpdate(res.bootstrap);
      showToast(res.testResult.message);
    } catch (err: any) {
      showToast(err?.message || `Failed testing ${supplier.name} connection.`);
    } finally {
      setTestingId(null);
    }
  };

  const handleDisconnect = async (supplier: SupplierRecord) => {
    try {
      const res = await dropshipApi.disconnectSupplier(supplier.id, false);
      onBootstrapUpdate(res.bootstrap);
      showToast(`${supplier.name} disconnected.`);
    } catch (err: any) {
      showToast(err?.message || 'Disconnect failed.');
    }
  };

  const configuringCredMeta = configuringSupplier
    ? bootstrap.credentials.find((c) => c.supplierId === configuringSupplier.id)
    : undefined;

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-neutral-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Supplier Marketplace Connections
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            All 6 dropshipping platforms are configurable, editable, and savable. Credentials are AES-256-GCM encrypted in the server vault.
          </p>
        </div>
        {!permissions.canManageConnections && (
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
            <Lock className="w-3.5 h-3.5" />
            Read-only (Super Admin required to modify keys)
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {bootstrap.suppliers.map((supplier) => {
          const conn = bootstrap.connections.find((c) => c.supplierId === supplier.id)!;
          const credMeta = bootstrap.credentials.find((c) => c.supplierId === supplier.id);
          const isConnected = conn.connectionStatus === 'connected';
          const isError = conn.connectionStatus === 'error' || conn.connectionStatus === 'rate_limited';
          const fxValue =
            bootstrap.exchangeRates.find((r) => r.currency === supplier.defaultCurrency)
              ?.rateToBDT ?? 125;

          return (
            <div
              key={supplier.id}
              className="bg-white rounded-xl border border-neutral-200 p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-lg text-white font-bold text-xs flex items-center justify-center shrink-0"
                      style={{ backgroundColor: supplier.accentColor }}
                    >
                      {supplier.logoText}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="text-sm font-bold text-slate-900 truncate">{supplier.name}</h3>
                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-neutral-100 text-slate-600 border border-neutral-200">
                          {supplier.id === 'cjdropshipping' || supplier.id === 'aliexpress'
                            ? 'Phase 1'
                            : supplier.id === 'alibaba'
                            ? 'Phase 3 Wholesale'
                            : 'Phase 2 CN'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">
                        {supplier.domain} · {supplier.defaultCurrency}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                      isConnected
                        ? 'text-[#006B3C]'
                        : isError
                        ? 'text-[#E31B23]'
                        : 'text-amber-700'
                    }`}
                  >
                    {isConnected ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : isError ? (
                      <XCircle className="w-3.5 h-3.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    )}
                    {isConnected
                      ? 'Connected'
                      : conn.connectionStatus === 'error'
                      ? 'Auth Error'
                      : conn.connectionStatus === 'disconnected'
                      ? 'Disconnected'
                      : 'Setup Required'}
                  </span>
                </div>

                {/* Metadata Grid */}
                <div className="text-xs text-slate-600 space-y-1 border-t border-neutral-100 pt-3">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">API Availability:</span>
                    <span className="font-semibold text-slate-800 text-right">
                      {supplier.apiAvailability === 'official_open_api'
                        ? 'Official Open API 2.0'
                        : supplier.apiAvailability === 'official_partner_approval_required'
                        ? 'Partner App Approval Required'
                        : 'Authorized Gateway'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Auth Status:</span>
                    <span className="font-mono text-[11px] text-slate-800">
                      {conn.authStatus.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Exchange Rate:</span>
                    <span className="font-mono text-[11px] text-[#006B3C] font-bold">
                      {supplier.defaultCurrency} 1 = BDT {fxValue}
                    </span>
                  </div>
                  {credMeta?.hasApiKey && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Saved API Key:</span>
                      <span className="font-mono text-[11px] text-[#006B3C] font-semibold">
                        {credMeta.maskedApiKey || 'Encrypted'}
                      </span>
                    </div>
                  )}
                  {credMeta?.accountId && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Account ID:</span>
                      <span className="font-mono text-[11px] text-slate-800 truncate max-w-[160px]">
                        {credMeta.accountId}
                      </span>
                    </div>
                  )}
                  {conn.warehouseLocation && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Warehouse Hub:</span>
                      <span className="text-[11px] font-medium text-slate-800 truncate max-w-[160px]">
                        {conn.warehouseLocation}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Sync Schedule:</span>
                    <span className="font-mono text-[11px] text-slate-700">
                      {conn.autoSyncEnabled ? `Auto (${conn.syncInterval})` : `Manual (${conn.syncInterval})`}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Last Sync:</span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-700">
                      {conn.lastSyncAt
                        ? new Date(conn.lastSyncAt).toLocaleString()
                        : conn.lastTestedAt
                        ? new Date(conn.lastTestedAt).toLocaleString()
                        : 'Never synced'}
                    </span>
                  </div>
                </div>

                {/* Counters */}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-neutral-100 text-center">
                  <div>
                    <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                      {conn.importedProductsCount}
                    </p>
                    <p className="text-[10px] text-slate-500">Imported</p>
                  </div>
                  <div>
                    <p className="text-sm font-bold font-mono tabular-nums text-[#006B3C]">
                      {conn.activeProductsCount}
                    </p>
                    <p className="text-[10px] text-slate-500">Active</p>
                  </div>
                  <div>
                    <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                      {conn.supplierOrdersCount}
                    </p>
                    <p className="text-[10px] text-slate-500">Orders</p>
                  </div>
                </div>

                {/* Account Requirement Notice */}
                <p className="text-[11px] leading-relaxed text-slate-600 bg-neutral-50 border border-neutral-200 rounded-lg p-2.5">
                  {supplier.accountRequirements}
                </p>

                {conn.lastError && (
                  <p className="text-[11px] text-[#E31B23] bg-rose-50 border border-rose-200 rounded-lg p-2">
                    {conn.lastError}
                  </p>
                )}
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-neutral-100">
                <button
                  type="button"
                  disabled={!permissions.canManageConnections}
                  onClick={() => openConfigModal(supplier)}
                  className="flex-1 px-3 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] disabled:bg-neutral-200 disabled:text-neutral-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Key className="w-3.5 h-3.5" />
                  <span>{credMeta?.hasApiKey ? 'Configure / Edit' : 'Connect'}</span>
                </button>

                {onOpenSupplierWorkspace && (
                  <button
                    type="button"
                    onClick={() => onOpenSupplierWorkspace(supplier.id)}
                    className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-slate-800 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    title={`Open ${supplier.name} Workspace`}
                  >
                    Workspace
                  </button>
                )}

                <button
                  type="button"
                  disabled={!permissions.canManageConnections || testingId === supplier.id}
                  onClick={() => handleTestConnection(supplier)}
                  className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 disabled:opacity-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testingId === supplier.id ? 'animate-spin' : ''}`} />
                  <span>Test</span>
                </button>

                {isConnected && permissions.canManageConnections && (
                  <button
                    type="button"
                    onClick={() => handleDisconnect(supplier)}
                    className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-[#E31B23] hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    title="Disconnect supplier"
                  >
                    <Unplug className="w-3.5 h-3.5" />
                  </button>
                )}

                <a
                  href={supplier.developerPortalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1.5 rounded-lg border border-neutral-200 text-slate-600 hover:text-slate-900 text-xs inline-flex items-center"
                  title="Open Official Developer Docs"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          );
        })}
      </div>

      {/* Comprehensive Editable Integration Modal */}
      {configuringSupplier && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-neutral-200 w-full max-w-2xl p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Edit & Configure {configuringSupplier.name} Platform
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  All credentials, sync intervals, warehouse, exchange rate, and platform profile fields are editable and persisted on save.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfiguringSupplier(null)}
                className="p-1.5 rounded-lg hover:bg-neutral-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Section Tabs */}
            <div className="flex flex-wrap gap-1.5 bg-neutral-100 p-1 rounded-lg">
              {[
                { id: 'credentials' as const, label: 'API Credentials & Keys' },
                { id: 'operations' as const, label: 'Sync, Warehouse & FX Rate' },
                { id: 'profile' as const, label: 'Platform Profile & Notes' }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setModalTab(t.id)}
                  className={`flex-1 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    modalTab === t.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSaveCredentials} className="space-y-4">
              {modalTab === 'credentials' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between bg-neutral-50 border border-neutral-200 rounded-lg px-3 py-2">
                    <span className="text-[11px] text-slate-600">
                      Click the eye icon or button to load and edit currently encrypted vault values.
                    </span>
                    <button
                      type="button"
                      onClick={handleRevealAll}
                      disabled={revealingSecrets}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-neutral-300 text-[11px] font-semibold text-slate-800 hover:bg-neutral-100 cursor-pointer shrink-0"
                    >
                      <Eye className="w-3 h-3" />
                      {revealingSecrets ? 'Loading...' : 'Load Saved Secrets'}
                    </button>
                  </div>

                  {configuringSupplier.requiredCredentialFields.map((field) => {
                    const isAlreadySaved =
                      (field.key === 'apiKey' && configuringCredMeta?.hasApiKey) ||
                      (field.key === 'appSecret' && configuringCredMeta?.hasAppSecret) ||
                      (field.key === 'accessToken' && configuringCredMeta?.hasAccessToken);
                    const maskedPreview =
                      field.key === 'apiKey'
                        ? configuringCredMeta?.maskedApiKey
                        : field.key === 'appSecret'
                        ? configuringCredMeta?.maskedAppSecret ||
                          (configuringCredMeta?.hasAppSecret ? '••••••••••••' : '')
                        : field.key === 'accessToken'
                        ? configuringCredMeta?.maskedAccessToken
                        : '';
                    const showPlain = Boolean(visibleFields[field.key]);

                    return (
                      <div key={field.key}>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="block text-xs font-semibold text-slate-700">
                            {field.label}{' '}
                            {field.required && !isAlreadySaved && (
                              <span className="text-[#E31B23]">*</span>
                            )}
                          </label>
                          {isAlreadySaved && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#006B3C] bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                              <CheckCircle2 className="w-3 h-3" />
                              Saved in Vault {maskedPreview ? `(${maskedPreview})` : ''}
                            </span>
                          )}
                        </div>
                        <div className="relative">
                          <input
                            type={field.secret && !showPlain ? 'password' : 'text'}
                            required={field.required && !isAlreadySaved}
                            value={credForm[field.key] ?? ''}
                            onChange={(e) => setCredForm({ ...credForm, [field.key]: e.target.value })}
                            placeholder={
                              isAlreadySaved
                                ? `Stored (${maskedPreview || 'Encrypted'}) — click eye to edit or enter new value`
                                : field.placeholder
                            }
                            className="w-full px-3 py-2 pr-9 rounded-lg border border-neutral-300 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#006B3C]/20 focus:border-[#006B3C]"
                          />
                          {field.secret && (
                            <button
                              type="button"
                              onClick={() => handleToggleRevealField(field.key)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                              title={showPlain ? 'Hide value' : 'Reveal & edit stored value'}
                            >
                              {showPlain ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          )}
                        </div>
                        {field.helperText && (
                          <p className="text-[11px] text-slate-500 mt-1">{field.helperText}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {modalTab === 'operations' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Default Currency
                    </label>
                    <select
                      value={credForm.defaultCurrency || 'USD'}
                      onChange={(e) => setCredForm({ ...credForm, defaultCurrency: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white font-semibold"
                    >
                      <option value="USD">USD ($)</option>
                      <option value="CNY">CNY (¥)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Exchange Rate (1 {credForm.defaultCurrency || 'USD'} = BDT ৳)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={credForm.exchangeRateToBDT ?? 125}
                      onChange={(e) =>
                        setCredForm({ ...credForm, exchangeRateToBDT: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300 font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Integration Provider Mode
                    </label>
                    <select
                      value={credForm.integrationProviderMode || 'official_api'}
                      onChange={(e) =>
                        setCredForm({ ...credForm, integrationProviderMode: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white"
                    >
                      <option value="official_api">Official Open API</option>
                      <option value="authorized_gateway">Authorized Partner Gateway</option>
                      <option value="manual_workflow">Manual Sourcing Workflow</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Account Tier / Plan
                    </label>
                    <input
                      type="text"
                      value={credForm.accountTier || ''}
                      onChange={(e) => setCredForm({ ...credForm, accountTier: e.target.value })}
                      placeholder="e.g. Official Open API 2.0 (Live)"
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Warehouse Location / Origin Hub
                    </label>
                    <input
                      type="text"
                      value={credForm.warehouseLocation || ''}
                      onChange={(e) =>
                        setCredForm({ ...credForm, warehouseLocation: e.target.value })
                      }
                      placeholder="e.g. Guangzhou / Yiwu / Shenzhen Air Hub"
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Default Shipping Method
                    </label>
                    <input
                      type="text"
                      value={credForm.defaultShippingMethod || ''}
                      onChange={(e) =>
                        setCredForm({ ...credForm, defaultShippingMethod: e.target.value })
                      }
                      placeholder="e.g. AliExpress Standard / Air Freight BD"
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Price & Stock Sync Interval
                    </label>
                    <select
                      value={credForm.syncInterval || 'manual'}
                      onChange={(e) => setCredForm({ ...credForm, syncInterval: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white"
                    >
                      <option value="manual">Manual Only</option>
                      <option value="15m">Every 15 Minutes</option>
                      <option value="30m">Every 30 Minutes</option>
                      <option value="1h">Every 1 Hour</option>
                      <option value="6h">Every 6 Hours</option>
                      <option value="12h">Every 12 Hours</option>
                      <option value="24h">Every 24 Hours</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2 pt-5">
                    <input
                      id="modal-auto-sync-toggle"
                      type="checkbox"
                      checked={Boolean(credForm.autoSyncEnabled)}
                      onChange={(e) =>
                        setCredForm({ ...credForm, autoSyncEnabled: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#006B3C] cursor-pointer"
                    />
                    <label
                      htmlFor="modal-auto-sync-toggle"
                      className="font-semibold text-slate-800 cursor-pointer"
                    >
                      Enable Automatic Background Sync
                    </label>
                  </div>
                </div>
              )}

              {modalTab === 'profile' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Platform Name</label>
                    <input
                      type="text"
                      value={credForm.name || ''}
                      onChange={(e) => setCredForm({ ...credForm, name: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Domain</label>
                    <input
                      type="text"
                      value={credForm.domain || ''}
                      onChange={(e) => setCredForm({ ...credForm, domain: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Region</label>
                    <input
                      type="text"
                      value={credForm.region || ''}
                      onChange={(e) => setCredForm({ ...credForm, region: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">API Availability</label>
                    <select
                      value={credForm.apiAvailability || 'official_open_api'}
                      onChange={(e) => setCredForm({ ...credForm, apiAvailability: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white"
                    >
                      <option value="official_open_api">Official Open API 2.0</option>
                      <option value="official_partner_approval_required">
                        Partner App Approval Required
                      </option>
                      <option value="authorized_third_party_gateway">Authorized Gateway</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Developer Portal Docs URL
                    </label>
                    <input
                      type="url"
                      value={credForm.developerPortalUrl || ''}
                      onChange={(e) =>
                        setCredForm({ ...credForm, developerPortalUrl: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300 font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Account Requirements / Integration Summary
                    </label>
                    <textarea
                      rows={3}
                      value={credForm.accountRequirements || ''}
                      onChange={(e) =>
                        setCredForm({ ...credForm, accountRequirements: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Rate Limit Note
                    </label>
                    <input
                      type="text"
                      value={credForm.rateLimitNote || ''}
                      onChange={(e) => setCredForm({ ...credForm, rateLimitNote: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => setConfiguringSupplier(null)}
                  className="px-4 py-2 rounded-lg border border-neutral-200 text-xs font-semibold text-slate-700 hover:bg-neutral-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCreds}
                  className="px-4 py-2 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plug className="w-3.5 h-3.5" />
                  <span>
                    {savingCreds ? 'Saving & Verifying...' : 'Save All & Verify Connection'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

interface IntegrationSettingsProps {
  bootstrap: DropshipBootstrapPayload;
  permissions: RolePermissions;
  onBootstrapUpdate: (next: DropshipBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

export const IntegrationSettingsView: React.FC<IntegrationSettingsProps> = ({
  bootstrap,
  permissions,
  onBootstrapUpdate,
  showToast
}) => {
  const usdCurrent = bootstrap.exchangeRates.find((r) => r.currency === 'USD')?.rateToBDT ?? 125;
  const cnyCurrent = bootstrap.exchangeRates.find((r) => r.currency === 'CNY')?.rateToBDT ?? 17.2;

  const [usdRate, setUsdRate] = useState<number>(usdCurrent);
  const [cnyRate, setCnyRate] = useState<number>(cnyCurrent);
  const [savingRates, setSavingRates] = useState(false);
  const [recalculating, setRecalculating] = useState(false);

  useEffect(() => {
    setUsdRate(usdCurrent);
    setCnyRate(cnyCurrent);
  }, [usdCurrent, cnyCurrent]);

  const globalRule = bootstrap.pricingRules.find((r) => r.scope === 'global') || bootstrap.pricingRules[0];
  const [ruleForm, setRuleForm] = useState<Partial<PricingRuleRecord>>({
    name: 'New Pricing Rule',
    scope: 'supplier',
    supplierId: 'aliexpress',
    category: OFFICIAL_CATEGORIES[0]?.name || 'Home & Kitchen',
    preset: 'percentage_markup',
    markupPercent: 35,
    fixedMarkupBDT: 250,
    targetProfitBDT: 400,
    internationalShippingPerUnitBDT: 220,
    domesticLogisticsBDT: 80,
    customsDutyPercent: 8,
    paymentProcessingPercent: 2.0,
    operationalCostBDT: 60,
    minimumProfitMarginPercent: 18,
    roundToNearestBDT: 10,
    compareAtMultiplier: 1.25
  });

  const handleSaveRates = async () => {
    setSavingRates(true);
    try {
      const res = await dropshipApi.updateExchangeRates(usdRate, cnyRate);
      onBootstrapUpdate(res.bootstrap);
      showToast('Exchange rates updated cleanly (USD & CNY to BDT).');
    } catch (err: any) {
      showToast(err?.message || 'Failed saving exchange rates.');
    } finally {
      setSavingRates(false);
    }
  };

  const handleRecalculateAll = async () => {
    setRecalculating(true);
    try {
      const res = await dropshipApi.recalculateAllPrices();
      onBootstrapUpdate(res.bootstrap);
      showToast(`Recalculated pricing on ${res.updatedCount} unlocked products.`);
    } catch (err: any) {
      showToast(err?.message || 'Recalculation failed.');
    } finally {
      setRecalculating(false);
    }
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await dropshipApi.savePricingRule(ruleForm);
      onBootstrapUpdate(res.bootstrap);
      showToast(`Saved pricing rule "${res.rule.name}".`);
    } catch (err: any) {
      showToast(err?.message || 'Failed saving pricing rule.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Exchange Rates Configuration */}
      <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Configurable Currency Exchange Rates (BDT)
            </h2>
            <p className="text-xs text-slate-500">
              All supplier cost conversions record the exact exchange rate configured here at calculation time.
            </p>
          </div>
          <button
            type="button"
            disabled={!permissions.canManagePricingAndFinance || recalculating}
            onClick={handleRecalculateAll}
            className="px-3.5 py-2 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 disabled:opacity-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${recalculating ? 'animate-spin' : ''}`} />
            <span>Recalculate All Unlocked Catalog Prices</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              1 USD to BDT (৳)
            </label>
            <input
              type="number"
              step="0.1"
              value={usdRate}
              disabled={!permissions.canManagePricingAndFinance}
              onChange={(e) => setUsdRate(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm font-mono font-bold tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              1 CNY (¥) to BDT (৳)
            </label>
            <input
              type="number"
              step="0.1"
              value={cnyRate}
              disabled={!permissions.canManagePricingAndFinance}
              onChange={(e) => setCnyRate(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-sm font-mono font-bold tabular-nums"
            />
          </div>
          <button
            type="button"
            disabled={!permissions.canManagePricingAndFinance || savingRates}
            onClick={handleSaveRates}
            className="px-4 py-2 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] disabled:bg-neutral-200 disabled:text-neutral-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <DollarSign className="w-4 h-4" />
            <span>{savingRates ? 'Saving...' : 'Save Exchange Rates'}</span>
          </button>
        </div>
      </div>

      {/* Pricing Rules Engine */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Active Bangladesh Pricing Rules</h3>
              <p className="text-xs text-slate-500">
                Priority: Category Rule → Supplier Rule → Global Default
              </p>
            </div>
          </div>

          <div className="divide-y divide-neutral-100">
            {bootstrap.pricingRules.map((rule) => (
              <div key={rule.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-slate-900">
                    {rule.name}{' '}
                    <span className="font-mono text-[11px] font-normal text-slate-500">
                      · {rule.scope}
                      {rule.supplierId ? ` (${rule.supplierId})` : ''}
                      {rule.category ? ` (${rule.category})` : ''}
                    </span>
                  </p>
                  <p className="text-slate-600 mt-0.5 font-mono text-[11px] tabular-nums">
                    Preset: {rule.preset} · Markup {rule.markupPercent}% / ৳{rule.fixedMarkupBDT} · Int&apos;l ৳{rule.internationalShippingPerUnitBDT} · Domestic ৳{rule.domesticLogisticsBDT} · Customs {rule.customsDutyPercent}% · Min Margin {rule.minimumProfitMarginPercent}%
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!permissions.canManagePricingAndFinance}
                  onClick={() => setRuleForm(rule)}
                  className="px-2.5 py-1 rounded-md border border-neutral-200 hover:bg-neutral-50 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
                >
                  Edit
                </button>
              </div>
            ))}
          </div>
        </div>

        <form
          onSubmit={handleSaveRule}
          className="lg:col-span-5 bg-white rounded-xl border border-neutral-200 p-5 space-y-3 text-xs"
        >
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Sliders className="w-4 h-4 text-[#006B3C]" />
            <span>Create / Edit Pricing Rule</span>
          </h3>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Rule Name</label>
              <input
                type="text"
                required
                value={ruleForm.name || ''}
                onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-neutral-300"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Scope</label>
              <select
                value={ruleForm.scope || 'global'}
                onChange={(e) => setRuleForm({ ...ruleForm, scope: e.target.value as any })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white"
              >
                <option value="global">Global</option>
                <option value="supplier">Supplier-Specific</option>
                <option value="category">Category-Based</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Preset</label>
              <select
                value={ruleForm.preset || 'percentage_markup'}
                onChange={(e) => setRuleForm({ ...ruleForm, preset: e.target.value as PricingPreset })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white"
              >
                <option value="percentage_markup">Percentage Markup</option>
                <option value="fixed_markup">Fixed Amount Markup</option>
                <option value="cost_plus_profit">Cost + Target Profit</option>
                <option value="custom">Custom Formula</option>
              </select>
            </div>

            {ruleForm.scope === 'supplier' && (
              <div className="col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Supplier</label>
                <select
                  value={ruleForm.supplierId || 'aliexpress'}
                  onChange={(e) =>
                    setRuleForm({ ...ruleForm, supplierId: e.target.value as DropshipPlatform })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white"
                >
                  {bootstrap.suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {ruleForm.scope === 'category' && (
              <div className="col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Category</label>
                <select
                  value={ruleForm.category || ''}
                  onChange={(e) => setRuleForm({ ...ruleForm, category: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white"
                >
                  {OFFICIAL_CATEGORIES.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Markup %</label>
              <input
                type="number"
                value={ruleForm.markupPercent ?? globalRule.markupPercent}
                onChange={(e) => setRuleForm({ ...ruleForm, markupPercent: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Fixed / Profit (৳)</label>
              <input
                type="number"
                value={ruleForm.fixedMarkupBDT ?? 250}
                onChange={(e) =>
                  setRuleForm({
                    ...ruleForm,
                    fixedMarkupBDT: Number(e.target.value),
                    targetProfitBDT: Number(e.target.value)
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Int&apos;l Ship (৳)</label>
              <input
                type="number"
                value={ruleForm.internationalShippingPerUnitBDT ?? 220}
                onChange={(e) =>
                  setRuleForm({
                    ...ruleForm,
                    internationalShippingPerUnitBDT: Number(e.target.value)
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Domestic Logistics (৳)</label>
              <input
                type="number"
                value={ruleForm.domesticLogisticsBDT ?? 80}
                onChange={(e) =>
                  setRuleForm({ ...ruleForm, domesticLogisticsBDT: Number(e.target.value) })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Customs / Import (%)</label>
              <input
                type="number"
                step="0.5"
                value={ruleForm.customsDutyPercent ?? 8}
                onChange={(e) =>
                  setRuleForm({ ...ruleForm, customsDutyPercent: Number(e.target.value) })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Min Profit Margin (%)</label>
              <input
                type="number"
                value={ruleForm.minimumProfitMarginPercent ?? 18}
                onChange={(e) =>
                  setRuleForm({
                    ...ruleForm,
                    minimumProfitMarginPercent: Number(e.target.value)
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 font-mono"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={!permissions.canManagePricingAndFinance}
            className="w-full px-4 py-2 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] disabled:bg-neutral-200 disabled:text-neutral-500 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Save Pricing Rule</span>
          </button>
        </form>
      </div>

      {/* RBAC Permissions Reference */}
      <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#006B3C]" />
          <h3 className="text-sm font-bold text-slate-900">
            Role-Based Access Control (RBAC) Matrix
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 text-slate-500 font-semibold">
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 px-2 text-center">API Credentials</th>
                <th className="py-2 px-2 text-center">Import &amp; Edit</th>
                <th className="py-2 px-2 text-center">Publish Store</th>
                <th className="py-2 px-2 text-center">Stock Sync</th>
                <th className="py-2 px-2 text-center">Supplier Orders</th>
                <th className="py-2 pl-2 text-center">FX &amp; Pricing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {bootstrap.roles.map((r) => (
                <tr key={r.role}>
                  <td className="py-2.5 pr-3">
                    <p className="font-bold text-slate-900">{r.label}</p>
                    <p className="text-[11px] text-slate-500">{r.description}</p>
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono">
                    {r.canManageConnections ? 'Allow' : 'Deny'}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono">
                    {r.canImportAndEditProducts ? 'Allow' : 'Deny'}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono">
                    {r.canPublishProducts ? 'Allow' : 'Deny'}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono">
                    {r.canSyncInventory ? 'Allow' : 'Deny'}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono">
                    {r.canManageOrders ? 'Allow' : 'Deny'}
                  </td>
                  <td className="py-2.5 pl-2 text-center font-mono">
                    {r.canManagePricingAndFinance ? 'Allow' : 'Deny'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
