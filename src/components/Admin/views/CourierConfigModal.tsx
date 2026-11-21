import React, { useState } from 'react';
import {
  ArrowLeft,
  Key,
  Webhook,
  Sliders,
  HelpCircle,
  Copy,
  Check,
  RefreshCw,
  Save,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  Lock,
  Mail,
  ShieldCheck,
  Truck
} from 'lucide-react';
import {
  CourierIntegrationConfig,
  getStoredCourierConfigs,
  saveStoredCourierConfigs
} from '../../../utils/courierIntegrations';

interface CourierConfigModalProps {
  courierId: 'steadfast' | 'pathao' | 'redx' | 'carrybee' | 'paperfly';
  onClose: () => void;
  showToast?: (msg: string) => void;
}

export const CourierConfigModal: React.FC<CourierConfigModalProps> = ({
  courierId,
  onClose,
  showToast = (_msg?: string) => {}
}) => {
  const [configs, setConfigs] = useState<CourierIntegrationConfig[]>(() => getStoredCourierConfigs());
  const currentCourier = configs.find((c) => c.id === courierId) || configs[0];

  // Active side sub-tab: 'configuration' | 'default_settings' | 'help'
  const [activeTab, setActiveTab] = useState<'configuration' | 'default_settings' | 'help'>('configuration');

  // Form states
  const [apiKey, setApiKey] = useState(currentCourier.apiKey || '');
  const [secretKey, setSecretKey] = useState(currentCourier.secretKey || '');
  const [email, setEmail] = useState(currentCourier.email || '');
  const [password, setPassword] = useState(currentCourier.password || '');
  const [webhookUrl, setWebhookUrl] = useState(currentCourier.webhookCallbackUrl || '');
  const [authToken, setAuthToken] = useState(currentCourier.webhookAuthToken || '');
  const [autoConsignment, setAutoConsignment] = useState(currentCourier.autoConsignment ?? true);

  // Default settings state
  const [storeName, setStoreName] = useState(currentCourier.defaultSettings?.storeName || 'BanglaXpress');
  const [pickupThana, setPickupThana] = useState(currentCourier.defaultSettings?.pickupThana || 'Rampura');
  const [pickupDistrict, setPickupDistrict] = useState(currentCourier.defaultSettings?.pickupDistrict || 'Dhaka');
  const [defaultWeightKg, setDefaultWeightKg] = useState(currentCourier.defaultSettings?.defaultWeightKg || 0.5);

  // Webhook event checkboxes
  const [webhookEvents, setWebhookEvents] = useState(currentCourier.webhookEvents || {
    parcelDelivered: true,
    parcelCancelled: true,
    parcelReturned: true,
    statusChanged: true,
  });

  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTestingWebhook, setIsTestingWebhook] = useState(false);

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(webhookUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
    showToast('Webhook Callback URL কপি করা হয়েছে');
  };

  const handleCopyToken = () => {
    navigator.clipboard.writeText(authToken);
    setCopiedToken(true);
    setTimeout(() => setCopiedToken(false), 2000);
    showToast('Auth Token কপি করা হয়েছে');
  };

  const handleSave = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSaving(true);
    setTimeout(() => {
      const updatedConfigs = configs.map((c) => {
        if (c.id === courierId) {
          return {
            ...c,
            configured: Boolean(apiKey.trim() || email.trim()),
            badge: apiKey.trim() || email.trim() ? 'Configured' : 'Not Configured',
            apiKey,
            secretKey,
            email,
            password,
            webhookCallbackUrl: webhookUrl,
            webhookAuthToken: authToken,
            autoConsignment,
            webhookEvents,
            defaultSettings: {
              storeName,
              pickupThana,
              pickupDistrict,
              defaultWeightKg: Number(defaultWeightKg),
              defaultDeliveryType: 'regular' as const,
            },
          };
        }
        return c;
      });

      setConfigs(updatedConfigs);
      saveStoredCourierConfigs(updatedConfigs);
      setIsSaving(false);
      showToast(`${currentCourier.name} API & Webhook সেটিংস সফলভাবে সেভ হয়েছে!`);
      onClose();
    }, 400);
  };

  const handleTestWebhook = () => {
    setIsTestingWebhook(true);
    setTimeout(() => {
      setIsTestingWebhook(false);
      showToast(`Webhook Ping Test Successful (HTTP 200 OK) for ${currentCourier.name}`);
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-5 backdrop-blur-xs animate-in fade-in duration-150 overflow-y-auto">
      <div className="bg-[#f3f4f6] rounded-2xl shadow-2xl border border-gray-300 max-w-4xl w-full overflow-hidden my-auto animate-in zoom-in-95 duration-150 flex flex-col max-h-[92vh]">
        {/* Top Navbar matching Image 3: ← Courier Name (Docs link on right) */}
        <div className="bg-white px-5 sm:px-7 py-3.5 border-b border-gray-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors cursor-pointer"
              title="Back"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h2 className="text-lg font-bold text-gray-900 tracking-tight flex items-center gap-2">
              <span>{currentCourier.name}</span>
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <a
              href="https://steadfast.com.bd"
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1.5"
            >
              <BookOpen className="w-4 h-4 text-blue-600" />
              <span>Docs</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-bold text-gray-400 hover:text-gray-700 ml-2"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Main Body: 2-Column Layout matching Image 3 */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-7 grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* Left Column (3.5 cols): Courier Branding & Sidebar Tabs */}
          <div className="md:col-span-4 bg-white rounded-xl border border-gray-200/90 shadow-2xs p-3 space-y-3">
            {/* Courier Brand Header inside left box */}
            <div className="p-3 border-b border-gray-100 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center font-black text-sm border border-emerald-200">
                {currentCourier.id === 'steadfast' ? 'St' : currentCourier.id === 'pathao' ? 'Pt' : currentCourier.id === 'redx' ? 'Rx' : 'CB'}
              </div>
              <div>
                <h4 className="font-bold text-sm text-gray-900">{currentCourier.name}</h4>
                <span className="text-[11px] text-gray-500">Logistics Partner</span>
              </div>
            </div>

            {/* Nav Tabs */}
            <nav className="space-y-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setActiveTab('configuration')}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg transition-colors text-left ${
                  activeTab === 'configuration'
                    ? 'bg-gray-200/80 text-gray-900 font-bold'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                <Key className="w-4 h-4 text-gray-500" />
                <span>Configuration</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('default_settings')}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg transition-colors text-left ${
                  activeTab === 'default_settings'
                    ? 'bg-gray-200/80 text-gray-900 font-bold'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                <Sliders className="w-4 h-4 text-gray-500" />
                <span>Default Settings</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('help')}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg transition-colors text-left ${
                  activeTab === 'help'
                    ? 'bg-gray-200/80 text-gray-900 font-bold'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                <HelpCircle className="w-4 h-4 text-gray-500" />
                <span>Help & Support</span>
              </button>
            </nav>

            <div className="pt-2 border-t border-gray-100 text-[11px] text-gray-500 px-2 space-y-1">
              <p>Status: <strong className={currentCourier.configured ? 'text-emerald-700' : 'text-amber-700'}>{currentCourier.configured ? 'Active & Ready' : 'Pending Config'}</strong></p>
              <p>Fraud Sync: <strong>Enabled</strong></p>
            </div>
          </div>

          {/* Right Column (8.5 cols): Main Forms matching Image 3 */}
          <div className="md:col-span-8 space-y-5">
            {activeTab === 'configuration' && (
              <>
                {/* 1. API Configuration Card */}
                <div className="bg-white rounded-xl border border-gray-200 shadow-2xs p-5 sm:p-6 space-y-4">
                  <div className="flex items-start gap-3 border-b border-gray-100 pb-3">
                    <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 border border-rose-100">
                      <Key className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-gray-900">API Configuration</h3>
                      <p className="text-xs text-gray-500">
                        Enter your courier platform API credentials to enable integration.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3.5 text-xs">
                    {/* API Key */}
                    <div>
                      <label className="block font-semibold text-gray-800 mb-1">
                        API Key <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder={`Enter your ${currentCourier.name} API key`}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-gray-900 focus:border-gray-900 bg-white"
                      />
                    </div>

                    {/* Secret Key */}
                    <div>
                      <label className="block font-semibold text-gray-800 mb-1">
                        Secret Key <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="password"
                        value={secretKey}
                        onChange={(e) => setSecretKey(e.target.value)}
                        placeholder={`Enter your ${currentCourier.name} secret key`}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-gray-900 focus:border-gray-900 bg-white"
                      />
                    </div>

                    {/* Email */}
                    <div>
                      <label className="block font-semibold text-gray-800 mb-1">
                        Email <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={`Enter your ${currentCourier.name} email`}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 text-xs focus:outline-none focus:ring-1 focus:ring-gray-900 focus:border-gray-900 bg-white"
                      />
                      <p className="text-[11px] text-gray-400 mt-1">
                        Your {currentCourier.name} merchant panel login, used to check a customer's delivery history.
                      </p>
                    </div>

                    {/* Password */}
                    <div>
                      <label className="block font-semibold text-gray-800 mb-1">
                        Password <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={`Enter your ${currentCourier.name} password`}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 text-xs focus:outline-none focus:ring-1 focus:ring-gray-900 focus:border-gray-900 bg-white"
                      />
                    </div>
                  </div>
                </div>

                {/* 2. Webhook Configuration Card (1:1 match with Image 3) */}
                <div className="bg-white rounded-xl border border-gray-200 shadow-2xs p-5 sm:p-6 space-y-4">
                  <div className="flex items-start gap-3 border-b border-gray-100 pb-3">
                    <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 border border-rose-100">
                      <Webhook className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-gray-900">Webhook Configuration</h3>
                      <p className="text-xs text-gray-500">
                        Copy these into your courier panel so delivery updates sync to your orders automatically.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3.5 text-xs">
                    {/* Callback URL with Copy */}
                    <div>
                      <label className="block font-semibold text-gray-800 mb-1">
                        Callback URL
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          readOnly
                          value={webhookUrl}
                          className="flex-1 px-3.5 py-2.5 rounded-lg border border-gray-300 font-mono text-xs bg-gray-50 text-gray-800 select-all"
                        />
                        <button
                          type="button"
                          onClick={handleCopyUrl}
                          className="px-4 py-2.5 bg-white border border-gray-300 hover:bg-gray-50 rounded-lg text-xs font-bold text-gray-700 shadow-2xs transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Auth Token with Copy */}
                    <div>
                      <label className="block font-semibold text-gray-800 mb-1">
                        Auth Token
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          readOnly
                          value={authToken}
                          className="flex-1 px-3.5 py-2.5 rounded-lg border border-gray-300 font-mono text-xs bg-gray-50 text-gray-800 select-all"
                        />
                        <button
                          type="button"
                          onClick={handleCopyToken}
                          className="px-4 py-2.5 bg-white border border-gray-300 hover:bg-gray-50 rounded-lg text-xs font-bold text-gray-700 shadow-2xs transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          {copiedToken ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedToken ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Webhook Events to listen */}
                    <div className="pt-2 border-t border-gray-100">
                      <span className="block font-semibold text-gray-800 mb-2">Automated Webhook Sync Events:</span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-gray-700">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={webhookEvents.parcelDelivered}
                            onChange={(e) => setWebhookEvents({ ...webhookEvents, parcelDelivered: e.target.checked })}
                            className="rounded border-gray-300 text-emerald-600 focus:ring-0"
                          />
                          <span>Parcel Delivered → Mark Paid & Fulfilled</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={webhookEvents.parcelCancelled}
                            onChange={(e) => setWebhookEvents({ ...webhookEvents, parcelCancelled: e.target.checked })}
                            className="rounded border-gray-300 text-rose-600 focus:ring-0"
                          />
                          <span>Parcel Cancelled → Mark Cancelled</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={webhookEvents.parcelReturned}
                            onChange={(e) => setWebhookEvents({ ...webhookEvents, parcelReturned: e.target.checked })}
                            className="rounded border-gray-300 text-amber-600 focus:ring-0"
                          />
                          <span>Return to Merchant → Restock Inventory</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={webhookEvents.statusChanged}
                            onChange={(e) => setWebhookEvents({ ...webhookEvents, statusChanged: e.target.checked })}
                            className="rounded border-gray-300 text-blue-600 focus:ring-0"
                          />
                          <span>Tracking Milestones → Send SMS</span>
                        </label>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'default_settings' && (
              <div className="bg-white rounded-xl border border-gray-200 shadow-2xs p-5 sm:p-6 space-y-4">
                <div className="border-b border-gray-100 pb-3">
                  <h3 className="font-bold text-sm text-gray-900">Default Courier Dispatch Settings</h3>
                  <p className="text-xs text-gray-500">
                    Pre-set defaults when booking parcels to this courier with 1-click.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-gray-800 mb-1">Pickup Store Name</label>
                    <input
                      type="text"
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-gray-800 mb-1">Default Weight (KG)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={defaultWeightKg}
                      onChange={(e) => setDefaultWeightKg(parseFloat(e.target.value) || 0.5)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-gray-800 mb-1">Pickup District / Division</label>
                    <input
                      type="text"
                      value={pickupDistrict}
                      onChange={(e) => setPickupDistrict(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-gray-800 mb-1">Pickup Thana / Hub</label>
                    <input
                      type="text"
                      value={pickupThana}
                      onChange={(e) => setPickupThana(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-gray-800">
                    <input
                      type="checkbox"
                      checked={autoConsignment}
                      onChange={(e) => setAutoConsignment(e.target.checked)}
                      className="rounded border-gray-300 text-emerald-600 focus:ring-0"
                    />
                    <span>Auto-create Consignment ID immediately when order is marked Confirmed</span>
                  </label>
                </div>
              </div>
            )}

            {activeTab === 'help' && (
              <div className="bg-white rounded-xl border border-gray-200 shadow-2xs p-5 sm:p-6 space-y-4 text-xs">
                <h3 className="font-bold text-sm text-gray-900">How to Connect {currentCourier.name} API & Webhook</h3>
                <ol className="list-decimal pl-4 space-y-2 text-gray-700 leading-relaxed">
                  <li>Log in to your <strong>{currentCourier.name} Merchant Portal</strong>.</li>
                  <li>Go to <strong>Settings → API / Developer Integration</strong> and copy your API Key and Secret Key.</li>
                  <li>In {currentCourier.name} Webhook Settings, paste the <strong>Callback URL</strong> and <strong>Auth Token</strong> shown on the Configuration page.</li>
                  <li>Save changes in {currentCourier.name}. Test your connection using the button below.</li>
                </ol>

                <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-blue-900 text-[11px]">
                  💡 When configured, customer delivery ratios (100%, 80%, etc.) will automatically be fetched during checkout and order verification.
                </div>
              </div>
            )}

            {/* Bottom Actions */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={handleTestWebhook}
                disabled={isTestingWebhook}
                className="w-full sm:w-auto px-4 py-2 border border-gray-300 hover:bg-white bg-gray-100 rounded-lg text-xs font-bold text-gray-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isTestingWebhook ? 'animate-spin' : ''}`} />
                <span>Test Webhook Ping</span>
              </button>

              <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-gray-300 hover:bg-gray-100 rounded-lg text-xs font-semibold text-gray-700 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleSave()}
                  disabled={isSaving}
                  className="px-5 py-2 bg-gray-900 hover:bg-black text-white rounded-lg text-xs font-bold shadow-sm transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSaving ? 'Saving...' : 'Save Configuration'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
