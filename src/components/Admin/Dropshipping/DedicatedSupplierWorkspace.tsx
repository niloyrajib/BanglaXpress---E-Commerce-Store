import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search,
  Package,
  ExternalLink,
  ShieldCheck,
  Plug,
  Unplug,
  Sliders,
  Hash,
  ArrowRight,
  KeyRound,
  Eye,
  EyeOff,
  Lock
} from 'lucide-react';
import { DropshipPlatform } from '../../../types';
import {
  BangladeshPricingBreakdown,
  DropshipBootstrapPayload,
  RolePermissions,
  SupplierProductRecord
} from '../../../types/dropship';
import { dropshipApi } from '../../../utils/dropshipClient';
import { parseAndValidateCjInput } from '../../../utils/cjInputParser';
import { OFFICIAL_CATEGORIES } from '../../../utils/categoryTaxonomy';
import { DropshipSubmenuTab } from './DropshipAnalyticsAndHistory';

interface DedicatedSupplierWorkspaceProps {
  supplierId: DropshipPlatform;
  bootstrap: DropshipBootstrapPayload;
  permissions: RolePermissions;
  onBootstrapUpdate: (next: DropshipBootstrapPayload) => void;
  onOpenImportedProduct: (importedId: string) => void;
  onNavigateSubmenu: (tab: DropshipSubmenuTab) => void;
  showToast: (msg: string) => void;
}

export const DedicatedSupplierWorkspace: React.FC<DedicatedSupplierWorkspaceProps> = ({
  supplierId,
  bootstrap,
  permissions,
  onBootstrapUpdate,
  onOpenImportedProduct,
  onNavigateSubmenu,
  showToast
}) => {
  const supplier = bootstrap.suppliers.find((s) => s.id === supplierId)!;
  const conn = bootstrap.connections.find((c) => c.supplierId === supplierId)!;
  const credMeta = bootstrap.credentials.find((c) => c.supplierId === supplierId);

  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  // Inline API Credentials & Platform Config Editor State
  const [showConfigDrawer, setShowConfigDrawer] = useState(false);
  const [savingCreds, setSavingCreds] = useState(false);
  const [revealingSecrets, setRevealingSecrets] = useState(false);
  const [revealedLoaded, setRevealedLoaded] = useState(false);
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const currentFx =
    bootstrap.exchangeRates.find((r) => r.currency === supplier.defaultCurrency)?.rateToBDT ?? 125;

  const [credFormValues, setCredFormValues] = useState<Record<string, any>>({
    apiKey: '',
    appSecret: '',
    accessToken: '',
    partnerGatewayUrl: credMeta?.partnerGatewayUrl || '',
    accountId: credMeta?.accountId || '',
    name: supplier.name,
    domain: supplier.domain,
    region: supplier.region,
    defaultCurrency: supplier.defaultCurrency,
    apiAvailability: supplier.apiAvailability,
    developerPortalUrl: supplier.developerPortalUrl,
    accountRequirements: supplier.accountRequirements,
    rateLimitNote: supplier.rateLimitNote,
    integrationProviderMode: conn.integrationProviderMode || 'official_api',
    accountTier: conn.accountTier || '',
    warehouseLocation: conn.warehouseLocation || '',
    defaultShippingMethod: conn.defaultShippingMethod || '',
    syncInterval: conn.syncInterval || 'manual',
    autoSyncEnabled: Boolean(conn.autoSyncEnabled),
    exchangeRateToBDT: currentFx
  });

  useEffect(() => {
    setCredFormValues({
      apiKey: '',
      appSecret: '',
      accessToken: '',
      partnerGatewayUrl: credMeta?.partnerGatewayUrl || '',
      accountId: credMeta?.accountId || '',
      name: supplier.name,
      domain: supplier.domain,
      region: supplier.region,
      defaultCurrency: supplier.defaultCurrency,
      apiAvailability: supplier.apiAvailability,
      developerPortalUrl: supplier.developerPortalUrl,
      accountRequirements: supplier.accountRequirements,
      rateLimitNote: supplier.rateLimitNote,
      integrationProviderMode: conn.integrationProviderMode || 'official_api',
      accountTier: conn.accountTier || '',
      warehouseLocation: conn.warehouseLocation || '',
      defaultShippingMethod: conn.defaultShippingMethod || '',
      syncInterval: conn.syncInterval || 'manual',
      autoSyncEnabled: Boolean(conn.autoSyncEnabled),
      exchangeRateToBDT: currentFx
    });
    setRevealedLoaded(false);
    setShowSecrets({});
  }, [
    supplierId,
    credMeta?.partnerGatewayUrl,
    credMeta?.accountId,
    supplier.name,
    supplier.domain,
    supplier.region,
    supplier.defaultCurrency,
    supplier.apiAvailability,
    supplier.developerPortalUrl,
    supplier.accountRequirements,
    supplier.rateLimitNote,
    conn.integrationProviderMode,
    conn.accountTier,
    conn.warehouseLocation,
    conn.defaultShippingMethod,
    conn.syncInterval,
    conn.autoSyncEnabled,
    currentFx
  ]);

  // Live Catalog Search State
  const [searchQuery, setSearchQuery] = useState(
    supplierId === 'cjdropshipping' ? 'smart watch' : 'wireless earbuds'
  );
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<
    Array<{ supplierProduct: SupplierProductRecord; pricingPreview: BangladeshPricingBreakdown }>
  >([]);

  // Direct Product ID / URL Lookup & Review State
  const [lookupInput, setLookupInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupPreview, setLookupPreview] = useState<{
    supplierProduct: SupplierProductRecord;
    pricingPreview: BangladeshPricingBreakdown;
  } | null>(null);
  const [lookupCategory, setLookupCategory] = useState<string>(
    OFFICIAL_CATEGORIES[0]?.name || 'Home & Kitchen'
  );
  const [committingLookup, setCommittingLookup] = useState(false);
  const [lookupSuccessBanner, setLookupSuccessBanner] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);

  // AliExpress OAuth 2.0 Callback / Code Exchange State
  const [oauthCodeInput, setOauthCodeInput] = useState('');
  const [exchangingOAuth, setExchangingOAuth] = useState(false);
  const [oauthExchangeMsg, setOauthExchangeMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const supplierImportedProducts = bootstrap.importedProducts.filter(
    (p) => p.supplierId === supplierId
  );
  const supplierOrders = bootstrap.supplierOrders.filter((o) => o.supplierId === supplierId);

  const handleToggleReveal = async (fieldKey: string) => {
    const next = !showSecrets[fieldKey];
    setShowSecrets((prev) => ({ ...prev, [fieldKey]: next }));
    if (next && !revealedLoaded) {
      setRevealingSecrets(true);
      try {
        const revealed = await dropshipApi.revealCredentials(supplierId);
        setCredFormValues((prev) => ({
          ...prev,
          apiKey: prev.apiKey || revealed.apiKey || '',
          appSecret: prev.appSecret || revealed.appSecret || '',
          accessToken: prev.accessToken || revealed.accessToken || '',
          partnerGatewayUrl: prev.partnerGatewayUrl || revealed.partnerGatewayUrl || '',
          accountId: prev.accountId || revealed.accountId || ''
        }));
        setRevealedLoaded(true);
      } catch (err: any) {
        showToast(err?.message || 'Unable to reveal saved value.');
      } finally {
        setRevealingSecrets(false);
      }
    }
  };

  const handleLoadAllSecrets = async () => {
    setRevealingSecrets(true);
    try {
      const revealed = await dropshipApi.revealCredentials(supplierId);
      setCredFormValues((prev) => ({
        ...prev,
        apiKey: prev.apiKey || revealed.apiKey || '',
        appSecret: prev.appSecret || revealed.appSecret || '',
        accessToken: prev.accessToken || revealed.accessToken || '',
        partnerGatewayUrl: prev.partnerGatewayUrl || revealed.partnerGatewayUrl || '',
        accountId: prev.accountId || revealed.accountId || ''
      }));
      setShowSecrets({ apiKey: true, appSecret: true, accessToken: true });
      setRevealedLoaded(true);
    } catch (err: any) {
      showToast(err?.message || 'Unable to reveal saved secrets.');
    } finally {
      setRevealingSecrets(false);
    }
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCreds(true);
    try {
      const res = await dropshipApi.saveCredentials(supplierId, credFormValues);
      onBootstrapUpdate(res.bootstrap);
      showToast(
        res.testResult?.message
          ? `Saved & Verified: ${res.testResult.message}`
          : `Saved configuration & encrypted credentials for ${supplier.name}.`
      );
      setShowConfigDrawer(false);
    } catch (err: any) {
      showToast(err?.message || 'Failed to save supplier credentials.');
    } finally {
      setSavingCreds(false);
    }
  };

  const handleExchangeAliExpressCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oauthCodeInput.trim()) return;
    setExchangingOAuth(true);
    setOauthExchangeMsg(null);
    try {
      const res = await dropshipApi.exchangeAliExpressOAuthCode(oauthCodeInput.trim());
      onBootstrapUpdate(res.bootstrap);
      setOauthCodeInput('');
      const msg = `AliExpress OAuth Access Token activated and encrypted${
        res.accountId ? ` (Account: ${res.accountId})` : ''
      }!`;
      setOauthExchangeMsg({ type: 'success', text: msg });
      showToast(msg);
    } catch (err: any) {
      const errText = err?.message || 'AliExpress OAuth code exchange failed.';
      setOauthExchangeMsg({ type: 'error', text: errText });
      showToast(errText);
    } finally {
      setExchangingOAuth(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      const res = await dropshipApi.testConnection(supplierId);
      onBootstrapUpdate(res.bootstrap);
      showToast(`${supplier.name}: ${res.testResult.message}`);
    } catch (err: any) {
      showToast(err?.message || 'Connection test failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await dropshipApi.runSyncNow(supplierId);
      onBootstrapUpdate(res.bootstrap);
      showToast(`${supplier.name} Sync: ${res.syncLog.message}`);
    } catch (err: any) {
      showToast(err?.message || 'Synchronization failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      const res = await dropshipApi.disconnectSupplier(supplierId, false);
      onBootstrapUpdate(res.bootstrap);
      showToast(`${supplier.name} disconnected.`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to disconnect.');
    } finally {
      setDisconnecting(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await dropshipApi.searchSupplierCatalog({
        supplierId: supplierId as DropshipPlatform,
        query: searchQuery.trim(),
        page: 1,
        pageSize: 12
      });
      setSearchResults(res.results || []);
      if ((res.results || []).length === 0) {
        showToast(`No products returned from ${supplier.name} API for "${searchQuery}".`);
      }
    } catch (err: any) {
      setSearchError(err?.message || `${supplier.name} API search failed.`);
    } finally {
      setSearching(false);
    }
  };

  const handleLookupAndImport = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = lookupInput.trim();
    if (!trimmed) {
      setLookupError(
        supplierId === 'cjdropshipping'
          ? 'Please enter a CJ Dropshipping product URL, Product ID (PID), or CJ SKU.'
          : 'Please enter a valid product URL or Item ID.'
      );
      return;
    }

    setLookupError(null);
    setLookupSuccessBanner(null);

    if (supplierId === 'cjdropshipping') {
      const parsed = parseAndValidateCjInput(trimmed);
      if (!parsed.valid) {
        setLookupError(parsed.error || 'Invalid CJ Dropshipping URL, Product ID, or SKU.');
        return;
      }

      setLookingUp(true);
      try {
        const preview = await dropshipApi.previewImport(
          parsed.kind === 'url'
            ? { url: parsed.value, supplierId }
            : { supplierId, supplierProductId: parsed.extractedId }
        );
        setLookupPreview({
          supplierProduct: preview.supplierProduct,
          pricingPreview: preview.pricingPreview
        });
        showToast(`Retrieved "${preview.supplierProduct.title}" from CJ Dropshipping for review.`);
      } catch (err: any) {
        setLookupError(err?.message || 'Product lookup failed.');
      } finally {
        setLookingUp(false);
      }
      return;
    }

    const looksLikeUrl =
      trimmed.includes('://') ||
      /^www\./i.test(trimmed) ||
      trimmed.includes('.com') ||
      trimmed.includes('/');

    setLookingUp(true);
    try {
      const preview = await dropshipApi.previewImport(
        looksLikeUrl
          ? { url: /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`, supplierId }
          : { supplierId, supplierProductId: trimmed }
      );
      setLookupPreview({
        supplierProduct: preview.supplierProduct,
        pricingPreview: preview.pricingPreview
      });
      showToast(`Retrieved "${preview.supplierProduct.title}" for review.`);
    } catch (err: any) {
      setLookupError(err?.message || 'Product lookup failed.');
    } finally {
      setLookingUp(false);
    }
  };

  const handleConfirmQuickImport = async () => {
    if (!lookupPreview) return;
    setCommittingLookup(true);
    setLookupError(null);
    try {
      const commitRes = await dropshipApi.commitImport({
        supplierProduct: lookupPreview.supplierProduct,
        category: lookupCategory || OFFICIAL_CATEGORIES[0]?.name || 'Home & Kitchen',
        brand: supplier.name,
        approvalStatus: 'draft',
        pricingPreset: 'percentage_markup'
      });
      onBootstrapUpdate(commitRes.bootstrap);
      setLookupPreview(null);
      setLookupInput('');
      setLookupSuccessBanner({
        id: commitRes.importedProduct.id,
        title: commitRes.importedProduct.title
      });
      showToast(`Imported "${commitRes.importedProduct.title}" into BanglaXpress.`);
    } catch (err: any) {
      setLookupError(err?.message || 'Failed to save imported product.');
    } finally {
      setCommittingLookup(false);
    }
  };

  const handleQuickImportItem = async (supplierProduct: SupplierProductRecord) => {
    setImportingId(supplierProduct.supplierProductId);
    try {
      const commitRes = await dropshipApi.commitImport({
        supplierProduct,
        category: OFFICIAL_CATEGORIES[0]?.name || 'Home & Kitchen',
        brand: supplier.name,
        approvalStatus: 'draft',
        pricingPreset: 'percentage_markup'
      });
      onBootstrapUpdate(commitRes.bootstrap);
      showToast(`Imported "${commitRes.importedProduct.title}" (Draft).`);
    } catch (err: any) {
      showToast(err?.message || 'Import failed.');
    } finally {
      setImportingId(null);
    }
  };

  const isConnected = conn.connectionStatus === 'connected';
  const hasKeyConfigured = Boolean(credMeta?.hasApiKey) || conn.authStatus === 'api_key_configured';

  return (
    <div className="space-y-5">
      {/* Supplier Header & Live Connection Card */}
      <div className="bg-white rounded-2xl border border-neutral-200 p-5 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            {supplierId === 'cjdropshipping' ? (
              <div className="w-16 h-16 rounded-xl bg-[#FF6600] flex items-center justify-center shrink-0 shadow-xs">
                <span className="text-white font-serif italic font-black text-3xl tracking-tighter select-none">
                  CJ
                </span>
              </div>
            ) : supplierId === 'aliexpress' ? (
              <div className="w-20 h-16 rounded-xl bg-white border border-neutral-200 flex items-center justify-center px-2 shrink-0 shadow-2xs">
                <span className="font-sans font-extrabold text-lg tracking-tight select-none">
                  <span className="text-[#F59E0B]">Ali</span>
                  <span className="text-[#E31B23]">Express</span>
                </span>
              </div>
            ) : (
              <div
                className="w-16 h-16 rounded-xl text-white flex items-center justify-center shrink-0 shadow-xs font-black text-lg"
                style={{ backgroundColor: supplier.accentColor }}
              >
                {supplier.logoText}
              </div>
            )}

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">{supplier.name} Official API</h2>
                {isConnected ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-[#006B3C] border border-emerald-200">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Connected (Live)
                  </span>
                ) : hasKeyConfigured ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                    Credential configured
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                    Credentials Required
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-1 max-w-2xl">
                {supplier.accountRequirements}
              </p>
              <div className="flex flex-wrap items-center gap-3 mt-2 text-[11px] text-slate-500 font-mono">
                <span>
                  Saved API Key:{' '}
                  <strong className="text-slate-800">
                    {credMeta?.maskedApiKey || (credMeta?.hasApiKey ? 'Loaded & Encrypted' : 'Missing')}
                  </strong>
                </span>
                {credMeta?.accountId && (
                  <>
                    <span>•</span>
                    <span>
                      Account: <strong className="text-slate-800">{credMeta.accountId}</strong>
                    </span>
                  </>
                )}
                <span>•</span>
                <span>
                  FX: <strong className="text-[#006B3C]">{supplier.defaultCurrency} 1 = BDT {currentFx}</strong>
                </span>
                <span>•</span>
                <span>
                  Auth Status: <strong className="text-slate-800">{conn.authStatus}</strong>
                </span>
                {credMeta?.tokenExpiresAt && (
                  <>
                    <span>•</span>
                    <span>
                      Token Expires:{' '}
                      <strong className="text-slate-800">
                        {new Date(credMeta.tokenExpiresAt).toLocaleDateString()}
                      </strong>
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing || !permissions.canManageConnections}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Plug className="w-3.5 h-3.5" />
              {testing ? 'Testing Live API...' : 'Test Connection'}
            </button>
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={syncing || !permissions.canSyncInventory}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-slate-800 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Synchronizing...' : 'Synchronize'}
            </button>
            <button
              type="button"
              onClick={() => setShowConfigDrawer((prev) => !prev)}
              disabled={!permissions.canManageConnections}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                showConfigDrawer
                  ? 'border-[#006B3C] bg-emerald-50 text-[#006B3C]'
                  : 'border-neutral-300 bg-white hover:bg-neutral-50 text-slate-700'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              {showConfigDrawer ? 'Hide All Fields' : 'Edit All Platform Fields'}
            </button>
            <button
              type="button"
              onClick={handleDisconnect}
              disabled={disconnecting || !permissions.canManageConnections}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold cursor-pointer"
            >
              <Unplug className="w-3.5 h-3.5" />
              Disconnect
            </button>
          </div>
        </div>

        {/* Inline Editable & Savable Full Platform & API Credentials Drawer */}
        {showConfigDrawer && (
          <form
            onSubmit={handleSaveCredentials}
            className="mt-4 p-4 rounded-xl bg-neutral-50 border border-neutral-200 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#006B3C]" />
                <div>
                  <h3 className="text-xs font-bold text-slate-900">
                    Edit All {supplier.name} Platform, Sync, FX &amp; API Fields
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Every field is editable and encrypted/persisted on save. Click Load Saved Secrets to inspect or modify current vault keys.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLoadAllSecrets}
                disabled={revealingSecrets}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-neutral-300 text-xs font-semibold text-slate-800 hover:bg-neutral-100 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                {revealingSecrets ? 'Loading...' : 'Load Saved Secrets'}
              </button>
            </div>

            {/* Section 1: API Credentials */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {supplier.requiredCredentialFields.map((field) => {
                const isSavedInVault =
                  (field.key === 'apiKey' && credMeta?.hasApiKey) ||
                  (field.key === 'appSecret' && credMeta?.hasAppSecret) ||
                  (field.key === 'accessToken' && credMeta?.hasAccessToken);
                const visible = Boolean(showSecrets[field.key]);

                return (
                  <div key={field.key} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-bold text-slate-700">
                        {field.label}{' '}
                        {field.required && !isSavedInVault && (
                          <span className="text-[#E31B23]">*</span>
                        )}
                      </label>
                      {isSavedInVault && (
                        <span className="text-[10px] font-mono font-semibold text-[#006B3C] bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                          Saved in Vault
                          {field.key === 'apiKey' && credMeta?.maskedApiKey
                            ? `: ${credMeta.maskedApiKey}`
                            : field.key === 'appSecret' && credMeta?.maskedAppSecret
                            ? `: ${credMeta.maskedAppSecret}`
                            : field.key === 'accessToken' && credMeta?.maskedAccessToken
                            ? `: ${credMeta.maskedAccessToken}`
                            : ''}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type={field.secret && !visible ? 'password' : 'text'}
                        required={field.required && !isSavedInVault}
                        placeholder={
                          isSavedInVault
                            ? 'Click eye to load existing value, or type new value'
                            : field.placeholder
                        }
                        value={credFormValues[field.key] ?? ''}
                        onChange={(e) =>
                          setCredFormValues((prev) => ({
                            ...prev,
                            [field.key]: e.target.value
                          }))
                        }
                        className="w-full px-3 py-2 pr-9 rounded-lg border border-neutral-300 bg-white text-xs font-mono focus:outline-none focus:border-[#006B3C]"
                      />
                      {field.secret && (
                        <button
                          type="button"
                          onClick={() => handleToggleReveal(field.key)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                          title={visible ? 'Hide value' : 'Reveal & edit stored value'}
                        >
                          {visible ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                    {field.helperText && (
                      <p className="text-[11px] text-slate-500">{field.helperText}</p>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Section 2: Sync, FX Rate, Warehouse, Shipping & Platform Profile */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-neutral-200 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Platform Name</label>
                <input
                  type="text"
                  value={credFormValues.name || ''}
                  onChange={(e) => setCredFormValues((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Domain</label>
                <input
                  type="text"
                  value={credFormValues.domain || ''}
                  onChange={(e) => setCredFormValues((p) => ({ ...p, domain: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Default Currency</label>
                <select
                  value={credFormValues.defaultCurrency || 'USD'}
                  onChange={(e) =>
                    setCredFormValues((p) => ({ ...p, defaultCurrency: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white font-semibold"
                >
                  <option value="USD">USD ($)</option>
                  <option value="CNY">CNY (¥)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  FX Rate (1 {credFormValues.defaultCurrency || 'USD'} = BDT ৳)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={credFormValues.exchangeRateToBDT ?? 125}
                  onChange={(e) =>
                    setCredFormValues((p) => ({ ...p, exchangeRateToBDT: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Warehouse Hub</label>
                <input
                  type="text"
                  value={credFormValues.warehouseLocation || ''}
                  onChange={(e) =>
                    setCredFormValues((p) => ({ ...p, warehouseLocation: e.target.value }))
                  }
                  placeholder="Guangzhou / Shenzhen Hub"
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Default Shipping Method</label>
                <input
                  type="text"
                  value={credFormValues.defaultShippingMethod || ''}
                  onChange={(e) =>
                    setCredFormValues((p) => ({ ...p, defaultShippingMethod: e.target.value }))
                  }
                  placeholder="Express Air Freight"
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Sync Interval</label>
                <select
                  value={credFormValues.syncInterval || 'manual'}
                  onChange={(e) =>
                    setCredFormValues((p) => ({ ...p, syncInterval: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white"
                >
                  <option value="manual">Manual</option>
                  <option value="15m">Every 15m</option>
                  <option value="30m">Every 30m</option>
                  <option value="1h">Every 1h</option>
                  <option value="6h">Every 6h</option>
                  <option value="12h">Every 12h</option>
                  <option value="24h">Every 24h</option>
                </select>
              </div>
              <div className="flex items-center gap-2 pt-5">
                <input
                  id={`ws-autosync-${supplierId}`}
                  type="checkbox"
                  checked={Boolean(credFormValues.autoSyncEnabled)}
                  onChange={(e) =>
                    setCredFormValues((p) => ({ ...p, autoSyncEnabled: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#006B3C] cursor-pointer"
                />
                <label
                  htmlFor={`ws-autosync-${supplierId}`}
                  className="font-semibold text-slate-800 cursor-pointer"
                >
                  Auto-Sync Enabled
                </label>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Developer Docs URL</label>
                <input
                  type="url"
                  value={credFormValues.developerPortalUrl || ''}
                  onChange={(e) =>
                    setCredFormValues((p) => ({ ...p, developerPortalUrl: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">Account Tier / Plan</label>
                <input
                  type="text"
                  value={credFormValues.accountTier || ''}
                  onChange={(e) =>
                    setCredFormValues((p) => ({ ...p, accountTier: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block font-bold text-slate-700 mb-1">
                  Integration Summary / Account Requirements Note
                </label>
                <textarea
                  rows={2}
                  value={credFormValues.accountRequirements || ''}
                  onChange={(e) =>
                    setCredFormValues((p) => ({ ...p, accountRequirements: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-200">
              <button
                type="button"
                onClick={() => setShowConfigDrawer(false)}
                className="px-3.5 py-2 rounded-lg border border-neutral-300 bg-white text-xs font-semibold text-slate-700 hover:bg-neutral-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCreds}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                {savingCreds ? 'Saving & Verifying...' : 'Save All & Verify Connection'}
              </button>
            </div>
          </form>
        )}

        {/* AliExpress OAuth 2.0 Callback & Instant Code Exchange Panel */}
        {supplierId === 'aliexpress' && (
          <div className="mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  AliExpress OAuth 2.0 Authorization & Callback Exchange (App Key: 559402)
                </h3>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Callback endpoint active at{' '}
                  <code className="font-mono text-slate-800 font-semibold">
                    https://banglaxpress.store/api/dropshipping/aliexpress/callback
                  </code>
                  . Because AliExpress authorization codes expire within ~2 minutes, either authorize directly or paste a fresh callback URL / <code className="font-mono">code</code> below immediately after authorizing:
                </p>
              </div>
              <a
                href="https://api-sg.aliexpress.com/oauth/authorize?response_type=code&force_auth=true&redirect_uri=https%3A%2F%2Fbanglaxpress.store%2Fapi%2Fdropshipping%2Faliexpress%2Fcallback&client_id=559402"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#E31B23] hover:bg-rose-700 text-white text-xs font-bold shrink-0"
              >
                Authorize on AliExpress OAuth <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <form onSubmit={handleExchangeAliExpressCode} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={oauthCodeInput}
                onChange={(e) => setOauthCodeInput(e.target.value)}
                placeholder="Paste https://banglaxpress.store/api/dropshipping/aliexpress/callback?code=3_559402_... or raw code"
                className="flex-1 px-3 py-2 rounded-lg border border-neutral-300 bg-white text-xs font-mono focus:outline-none focus:border-[#006B3C]"
              />
              <button
                type="submit"
                disabled={exchangingOAuth || !oauthCodeInput.trim()}
                className="px-4 py-2 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
              >
                {exchangingOAuth ? 'Exchanging Code...' : 'Exchange Code for Access Token'}
              </button>
            </form>

            {oauthExchangeMsg && (
              <div
                className={`p-2.5 rounded-lg text-xs font-medium ${
                  oauthExchangeMsg.type === 'success'
                    ? 'bg-emerald-50 border border-emerald-200 text-[#006B3C]'
                    : 'bg-rose-50 border border-rose-200 text-rose-800'
                }`}
              >
                {oauthExchangeMsg.text}
              </div>
            )}
          </div>
        )}

        {/* Status / Diagnostic Banner */}
        {conn.lastError && (
          <div className="mt-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">Upstream API Diagnostic Status</p>
              <p>{conn.lastError}</p>
            </div>
          </div>
        )}

        {/* Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-4 pt-4 border-t border-neutral-100 text-xs">
          <div className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200/70">
            <span className="text-[10px] text-slate-500 uppercase font-semibold block">
              API Health Status
            </span>
            <span className="font-bold text-slate-900 mt-0.5 block">
              {isConnected
                ? 'Healthy (200 OK)'
                : conn.lastError
                ? 'Attention Required'
                : 'Ready to Test'}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200/70">
            <span className="text-[10px] text-slate-500 uppercase font-semibold block">
              Imported Products
            </span>
            <span className="font-bold font-mono text-slate-900 mt-0.5 block">
              {supplierImportedProducts.length}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200/70">
            <span className="text-[10px] text-slate-500 uppercase font-semibold block">
              Active Published
            </span>
            <span className="font-bold font-mono text-[#006B3C] mt-0.5 block">
              {supplierImportedProducts.filter((p) => p.approvalStatus === 'published').length}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200/70">
            <span className="text-[10px] text-slate-500 uppercase font-semibold block">
              Supplier Orders
            </span>
            <span className="font-bold font-mono text-slate-900 mt-0.5 block">
              {supplierOrders.length}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200/70">
            <span className="text-[10px] text-slate-500 uppercase font-semibold block">
              Last Synchronized
            </span>
            <span className="font-mono text-slate-800 mt-0.5 block truncate">
              {conn.lastSyncAt ? new Date(conn.lastSyncAt).toLocaleString() : 'Never'}
            </span>
          </div>
        </div>
      </div>

      {/* Direct Product ID / URL Import + Live Catalog Search */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Direct Lookup by PID / SKU / URL */}
        <form
          noValidate
          onSubmit={handleLookupAndImport}
          className="bg-white rounded-xl border border-neutral-200 p-4 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Hash className="w-4 h-4 text-[#006B3C]" />
            <h3 className="text-xs font-bold text-slate-900">
              Quick Import by {supplier.name} ID / URL
            </h3>
          </div>
          <p className="text-[11px] text-slate-500">
            {supplierId === 'cjdropshipping'
              ? 'Enter a CJ Product ID (PID), CJ SKU, or cjdropshipping.com product URL.'
              : 'Enter an AliExpress Item ID (e.g. 1005006821923412) or aliexpress.com item URL.'}
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => {
                setLookupInput(e.target.value);
                if (lookupError) setLookupError(null);
              }}
              placeholder={
                supplierId === 'cjdropshipping'
                  ? 'PID, SKU, or CJ URL...'
                  : 'Item ID or AliExpress URL...'
              }
              className="flex-1 px-3 py-2 rounded-lg border border-neutral-300 text-xs font-mono focus:outline-none focus:border-[#006B3C]"
            />
            <button
              type="submit"
              disabled={lookingUp || !permissions.canImportAndEditProducts}
              className="px-3.5 py-2 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
            >
              {lookingUp ? 'Importing...' : 'Import'}
            </button>
          </div>
          {lookupError && (
            <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2">
              {lookupError}
            </p>
          )}
          {lookupSuccessBanner && (
            <div className="text-[11px] text-[#006B3C] bg-emerald-50 border border-emerald-200 rounded-lg p-2 flex items-center justify-between gap-2">
              <span className="font-medium truncate">
                Saved "{lookupSuccessBanner.title}" to BanglaXpress!
              </span>
              <button
                type="button"
                onClick={() => onOpenImportedProduct(lookupSuccessBanner.id)}
                className="font-bold underline shrink-0 cursor-pointer"
              >
                Edit Product
              </button>
            </div>
          )}
        </form>

        {/* Live Catalog Keyword Search */}
        <form
          onSubmit={handleSearch}
          className="lg:col-span-2 bg-white rounded-xl border border-neutral-200 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-[#006B3C]" />
              <h3 className="text-xs font-bold text-slate-900">
                Search Live {supplier.name} Catalog
              </h3>
            </div>
            <span className="text-[11px] text-slate-500 font-mono">
              Prices auto-converted to BDT (৳)
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Query real-time products, images, variants, and supplier prices directly from the{' '}
            {supplier.name} API.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              required
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search keyword (e.g. watch, bag, kitchen, charger)..."
              className="flex-1 px-3 py-2 rounded-lg border border-neutral-300 text-xs focus:outline-none focus:border-[#006B3C]"
            />
            <button
              type="submit"
              disabled={searching}
              className="px-4 py-2 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
            >
              {searching ? 'Searching API...' : `Search ${supplier.code} API`}
            </button>
          </div>
          {searchError && (
            <div className="text-[11px] text-rose-800 bg-rose-50 border border-rose-200 rounded-lg p-2.5 flex items-start justify-between gap-2">
              <span>{searchError}</span>
              <button
                type="button"
                onClick={() => onNavigateSubmenu('dropship_import')}
                className="underline font-bold shrink-0 cursor-pointer"
              >
                Open Manual Importer
              </button>
            </div>
          )}
        </form>
      </div>

      {/* Quick Import Retrieved Product Review Panel */}
      {lookupPreview && (
        <div className="bg-white rounded-xl border-2 border-[#006B3C]/30 p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Quick Import Review — {supplier.name}
              </h3>
              <p className="text-[11px] text-slate-500">
                Verify supplier cost, BDT conversion ({lookupPreview.pricingPreview.supplierCurrency} 1 = BDT {lookupPreview.pricingPreview.exchangeRateUsed}), variants, and category before saving to BanglaXpress.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLookupPreview(null)}
              className="px-2.5 py-1 rounded-lg border border-neutral-300 text-xs font-semibold text-slate-600 hover:bg-neutral-50 cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-start">
            <div className="aspect-square rounded-lg bg-neutral-100 border border-neutral-200 overflow-hidden">
              {lookupPreview.supplierProduct.images[0] ? (
                <img
                  src={lookupPreview.supplierProduct.images[0]}
                  alt={lookupPreview.supplierProduct.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-400">
                  <Package className="w-10 h-10" />
                </div>
              )}
            </div>

            <div className="md:col-span-3 space-y-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  {lookupPreview.supplierProduct.title}
                </h4>
                <div className="flex flex-wrap gap-3 mt-1 text-[11px] font-mono text-slate-600">
                  <span>PID: {lookupPreview.supplierProduct.supplierProductId}</span>
                  <span>SKU: {lookupPreview.supplierProduct.sku}</span>
                  <span>Variants: {lookupPreview.supplierProduct.variants.length}</span>
                  <span>Images: {lookupPreview.supplierProduct.images.length}</span>
                  <span>
                    Stock:{' '}
                    {lookupPreview.supplierProduct.availableStock !== null
                      ? lookupPreview.supplierProduct.availableStock
                      : 'Check variants'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                <div className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200">
                  <span className="text-[10px] text-slate-500 block">Supplier Price</span>
                  <span className="font-bold text-slate-900">
                    {lookupPreview.pricingPreview.supplierCurrency}{' '}
                    {lookupPreview.pricingPreview.supplierPrice}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200">
                  <span className="text-[10px] text-slate-500 block">Converted Cost</span>
                  <span className="font-bold text-slate-900">
                    ৳{lookupPreview.pricingPreview.convertedCostBDT.toLocaleString()}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                  <span className="text-[10px] text-emerald-700 block">BanglaXpress Price</span>
                  <span className="font-bold text-[#006B3C]">
                    ৳{lookupPreview.pricingPreview.finalSellingPriceBDT.toLocaleString()}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200">
                  <span className="text-[10px] text-slate-500 block">Est. Profit</span>
                  <span className="font-bold text-slate-900">
                    ৳{lookupPreview.pricingPreview.expectedProfitBDT.toLocaleString()} (
                    {lookupPreview.pricingPreview.profitMarginPercent}%)
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end gap-3 pt-1">
                <div className="flex-1">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    BanglaXpress Store Category
                  </label>
                  <select
                    value={lookupCategory}
                    onChange={(e) => setLookupCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white text-xs font-medium"
                  >
                    {OFFICIAL_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.name}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  disabled={committingLookup || !permissions.canImportAndEditProducts}
                  onClick={handleConfirmQuickImport}
                  className="px-4 py-2 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {committingLookup
                    ? 'Saving to BanglaXpress...'
                    : 'Confirm & Import to BanglaXpress'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Search Results Grid */}
      {searchResults.length > 0 && (
        <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Live {supplier.name} Search Results ({searchResults.length})
            </h3>
            <span className="text-xs text-slate-500">
              Duplicate imports are automatically prevented by PID/Item ID mapping
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {searchResults.map(({ supplierProduct, pricingPreview }) => {
              const alreadyImported = bootstrap.importedProducts.find(
                (ip) =>
                  ip.supplierId === supplierProduct.supplierId &&
                  ip.supplierProductId === supplierProduct.supplierProductId
              );
              const isBusy = importingId === supplierProduct.supplierProductId;

              return (
                <div
                  key={supplierProduct.supplierProductId}
                  className="rounded-xl border border-neutral-200 overflow-hidden flex flex-col bg-white"
                >
                  <div className="aspect-[4/3] bg-neutral-100 relative overflow-hidden">
                    {supplierProduct.images[0] ? (
                      <img
                        src={supplierProduct.images[0]}
                        alt={supplierProduct.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <Package className="w-8 h-8" />
                      </div>
                    )}
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-mono">
                      ID: {supplierProduct.supplierProductId.slice(0, 12)}
                    </span>
                  </div>
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-slate-900 line-clamp-2">
                        {supplierProduct.title}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                        SKU: {supplierProduct.sku}
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] font-mono">
                        <div className="bg-neutral-50 p-1.5 rounded border border-neutral-100">
                          <span className="text-[10px] text-slate-500 block">Supplier Cost</span>
                          <span className="font-bold text-slate-900">
                            {supplierProduct.currency} {supplierProduct.originalPrice}
                          </span>
                        </div>
                        <div className="bg-emerald-50 p-1.5 rounded border border-emerald-100">
                          <span className="text-[10px] text-emerald-700 block">BX Selling (BDT)</span>
                          <span className="font-bold text-[#006B3C]">
                            ৳{pricingPreview.finalSellingPriceBDT.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    {alreadyImported ? (
                      <button
                        type="button"
                        onClick={() => onOpenImportedProduct(alreadyImported.id)}
                        className="w-full py-1.5 px-3 rounded-lg bg-emerald-50 border border-emerald-200 text-[#006B3C] text-xs font-bold cursor-pointer"
                      >
                        Already Imported ({alreadyImported.approvalStatus}) — Edit
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy || !permissions.canImportAndEditProducts}
                        onClick={() => handleQuickImportItem(supplierProduct)}
                        className="w-full py-1.5 px-3 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                      >
                        {isBusy ? 'Importing...' : 'Import to BanglaXpress'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Existing Imported Products for this Supplier */}
      <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Imported {supplier.name} Products ({supplierImportedProducts.length})
          </h3>
          <button
            type="button"
            onClick={() => onNavigateSubmenu('dropship_products')}
            className="text-xs font-bold text-[#006B3C] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            View All Imported Products <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {supplierImportedProducts.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No products imported from {supplier.name} yet. Use the search or ID lookup above to import products.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Product</th>
                  <th className="px-3 py-2">Supplier ID / SKU</th>
                  <th className="px-3 py-2 text-right">Supplier Cost</th>
                  <th className="px-3 py-2 text-right">BX Price (BDT)</th>
                  <th className="px-3 py-2 text-right">Stock</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {supplierImportedProducts.slice(0, 10).map((item) => (
                  <tr key={item.id} className="hover:bg-neutral-50">
                    <td className="px-3 py-2 font-semibold text-slate-900 max-w-xs truncate">
                      {item.title}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                      {item.supplierProductId}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {item.pricing.supplierCurrency} {item.pricing.supplierPrice}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-[#006B3C]">
                      ৳{item.pricing.finalSellingPriceBDT.toLocaleString()}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {item.availableStock !== null ? item.availableStock : 'Unconfirmed'}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          item.approvalStatus === 'published'
                            ? 'bg-emerald-50 text-[#006B3C]'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {item.approvalStatus}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenImportedProduct(item.id)}
                        className="text-[#006B3C] font-bold hover:underline cursor-pointer"
                      >
                        Edit / Publish
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
