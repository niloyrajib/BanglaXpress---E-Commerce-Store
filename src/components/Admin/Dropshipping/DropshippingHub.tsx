import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Shield, AlertTriangle, Globe } from 'lucide-react';
import { Order, Product } from '../../../types';
import { AdminRole, DropshipBootstrapPayload, RolePermissions } from '../../../types/dropship';
import { dropshipApi, getStoredAdminRole, setStoredAdminRole } from '../../../utils/dropshipClient';
import { ConnectSuppliersView, IntegrationSettingsView } from './DropshipConnectAndSettings';
import { DropshipImportAndCompare } from './DropshipImportAndCompare';
import { DropshipProductEditorView } from './DropshipProductEditorView';
import {
  PriceAndStockSyncView,
  ShipmentTrackingView,
  SupplierOrdersView
} from './DropshipSyncOrdersTracking';
import {
  DropshipSubmenuTab,
  ImportHistoryView,
  SupplierDashboardView
} from './DropshipAnalyticsAndHistory';
import { DedicatedSupplierWorkspace } from './DedicatedSupplierWorkspace';
import { SupplierAnalyticsDashboard } from '../SupplierAnalyticsDashboard';

interface DropshippingHubProps {
  activeSubmenu: DropshipSubmenuTab;
  onSelectSubmenu: (tab: DropshipSubmenuTab) => void;
  storeOrders: Order[];
  storeProducts: Product[];
  onPublishProductToStore: (product: Product) => void;
  showToast: (msg: string) => void;
}

const SUBMENU_TABS: Array<{ id: DropshipSubmenuTab; label: string }> = [
  { id: 'dropship_dashboard', label: 'Supplier Dashboard' },
  { id: 'dropship_connect', label: 'Connect Suppliers' },
  { id: 'dropship_cj', label: 'CJ Dropshipping' },
  { id: 'dropship_aliexpress', label: 'AliExpress' },
  { id: 'dropship_import', label: 'Product Import' },
  { id: 'dropship_products', label: 'Imported Products' },
  { id: 'dropship_sync', label: 'Price & Stock Synchronization' },
  { id: 'dropship_orders', label: 'Supplier Orders' },
  { id: 'dropship_tracking', label: 'Shipment Tracking' },
  { id: 'dropship_analytics', label: 'Supplier Analytics' },
  { id: 'dropship_history', label: 'Integration Logs' },
  { id: 'dropship_settings', label: 'API Settings' }
];

const FALLBACK_PERMISSIONS: RolePermissions = {
  role: 'super_admin',
  label: 'Super Admin',
  description: 'Full access',
  canManageConnections: true,
  canImportAndEditProducts: true,
  canPublishProducts: true,
  canSyncInventory: true,
  canManageOrders: true,
  canManagePricingAndFinance: true,
  canViewCredentialsMeta: true
};

export const DropshippingHub: React.FC<DropshippingHubProps> = ({
  activeSubmenu,
  onSelectSubmenu,
  storeOrders,
  storeProducts,
  onPublishProductToStore,
  showToast
}) => {
  const [activeRole, setActiveRole] = useState<AdminRole>(() => getStoredAdminRole());
  const [bootstrap, setBootstrap] = useState<DropshipBootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedEditorProductId, setSelectedEditorProductId] = useState<string | null>(null);
  const [workspaceSupplierId, setWorkspaceSupplierId] = useState<
    'cjdropshipping' | 'aliexpress' | 'alibaba' | '1688' | 'taobao' | 'tmall' | null
  >(null);

  const loadBootstrap = useCallback(async (roleOverride?: AdminRole) => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await dropshipApi.bootstrap(roleOverride || activeRole);
      setBootstrap(data);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to reach Dropshipping API backend.');
    } finally {
      setLoading(false);
    }
  }, [activeRole]);

  useEffect(() => {
    loadBootstrap(activeRole);
  }, [activeRole, loadBootstrap]);

  const permissions = useMemo(() => {
    if (!bootstrap) return FALLBACK_PERMISSIONS;
    return bootstrap.roles.find((r) => r.role === activeRole) || bootstrap.roles[0] || FALLBACK_PERMISSIONS;
  }, [bootstrap, activeRole]);

  const handleRoleChange = (role: AdminRole) => {
    setStoredAdminRole(role);
    setActiveRole(role);
    showToast(`Active RBAC role switched to ${role.replace('_', ' ')}`);
  };

  return (
    <div className="space-y-4">
      {/* Top Integration Bar */}
      <div className="bg-white rounded-xl border border-neutral-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#006B3C] text-white flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-slate-900">
                Global Dropshipping & Supplier Integration
              </h1>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-[#006B3C] border border-emerald-200">
                6 Marketplaces
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              BanglaXpress Integration Engine • CJ Dropshipping, AliExpress, 1688, Alibaba, Taobao & Tmall
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-neutral-50 border border-neutral-200 rounded-lg px-2.5 py-1.5 text-xs">
            <Shield className="w-3.5 h-3.5 text-[#006B3C]" />
            <span className="text-slate-500 font-medium">RBAC Role:</span>
            <select
              value={activeRole}
              onChange={(e) => handleRoleChange(e.target.value as AdminRole)}
              className="bg-transparent font-bold text-slate-900 focus:outline-none cursor-pointer"
            >
              <option value="super_admin">Super Admin</option>
              <option value="product_manager">Product Manager</option>
              <option value="inventory_manager">Inventory Manager</option>
              <option value="order_manager">Order Manager</option>
              <option value="finance_manager">Finance Manager</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => loadBootstrap(activeRole)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Submenu Pill Navigation Strip (Synchronized with Left Sidebar) */}
      <div className="bg-white rounded-xl border border-neutral-200 p-1.5 flex flex-wrap gap-1">
        {SUBMENU_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setWorkspaceSupplierId(null);
              onSelectSubmenu(tab.id);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeSubmenu === tab.id && !workspaceSupplierId
                ? 'bg-[#006B3C] text-white'
                : 'text-slate-600 hover:bg-neutral-100 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content Area */}
      {loading && !bootstrap ? (
        <div className="bg-white rounded-xl border border-neutral-200 p-12 text-center text-xs text-slate-500">
          Loading Dropshipping Integration Engine...
        </div>
      ) : loadError ? (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-5 flex items-start gap-3 text-xs text-rose-900">
          <AlertTriangle className="w-5 h-5 text-[#E31B23] shrink-0" />
          <div>
            <p className="font-bold">Backend API Connection Required</p>
            <p className="mt-1">{loadError}</p>
            <button
              type="button"
              onClick={() => loadBootstrap(activeRole)}
              className="mt-3 px-3 py-1.5 rounded-lg bg-[#E31B23] text-white font-bold cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        </div>
      ) : bootstrap ? (
        <div>
          {workspaceSupplierId ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-neutral-200 px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-600 mr-1">Switch Platform:</span>
                  {bootstrap.suppliers.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setWorkspaceSupplierId(s.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        workspaceSupplierId === s.id
                          ? 'bg-[#006B3C] text-white'
                          : 'bg-neutral-100 text-slate-700 hover:bg-neutral-200'
                      }`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setWorkspaceSupplierId(null)}
                  className="text-xs font-semibold text-[#006B3C] hover:underline cursor-pointer"
                >
                  Back to Connect Suppliers
                </button>
              </div>
              <DedicatedSupplierWorkspace
                supplierId={workspaceSupplierId}
                bootstrap={bootstrap}
                permissions={permissions}
                onBootstrapUpdate={setBootstrap}
                onOpenImportedProduct={(id) => {
                  setWorkspaceSupplierId(null);
                  setSelectedEditorProductId(id);
                  onSelectSubmenu('dropship_products');
                }}
                onNavigateSubmenu={(tab) => {
                  setWorkspaceSupplierId(null);
                  onSelectSubmenu(tab);
                }}
                showToast={showToast}
              />
            </div>
          ) : (
            <>
              {activeSubmenu === 'dropship_dashboard' && (
                <SupplierDashboardView
                  bootstrap={bootstrap}
                  onNavigateSubmenu={onSelectSubmenu}
                  onBootstrapUpdate={setBootstrap}
                  showToast={showToast}
                />
              )}
              {activeSubmenu === 'dropship_connect' && (
                <ConnectSuppliersView
                  bootstrap={bootstrap}
                  permissions={permissions}
                  onBootstrapUpdate={setBootstrap}
                  onOpenSupplierWorkspace={(sid) => setWorkspaceSupplierId(sid)}
                  showToast={showToast}
                />
              )}
              {activeSubmenu === 'dropship_cj' && (
                <DedicatedSupplierWorkspace
                  supplierId="cjdropshipping"
                  bootstrap={bootstrap}
                  permissions={permissions}
                  onBootstrapUpdate={setBootstrap}
                  onOpenImportedProduct={(id) => {
                    setSelectedEditorProductId(id);
                    onSelectSubmenu('dropship_products');
                  }}
                  onNavigateSubmenu={onSelectSubmenu}
                  showToast={showToast}
                />
              )}
              {activeSubmenu === 'dropship_aliexpress' && (
                <DedicatedSupplierWorkspace
                  supplierId="aliexpress"
                  bootstrap={bootstrap}
                  permissions={permissions}
                  onBootstrapUpdate={setBootstrap}
                  onOpenImportedProduct={(id) => {
                    setSelectedEditorProductId(id);
                    onSelectSubmenu('dropship_products');
                  }}
                  onNavigateSubmenu={onSelectSubmenu}
                  showToast={showToast}
                />
              )}
          {activeSubmenu === 'dropship_import' && (
            <DropshipImportAndCompare
              bootstrap={bootstrap}
              permissions={permissions}
              onBootstrapUpdate={setBootstrap}
              onOpenImportedProduct={(id) => {
                setSelectedEditorProductId(id);
                onSelectSubmenu('dropship_products');
              }}
              showToast={showToast}
            />
          )}
          {activeSubmenu === 'dropship_products' && (
            <DropshipProductEditorView
              bootstrap={bootstrap}
              permissions={permissions}
              onBootstrapUpdate={setBootstrap}
              onPublishProductToStore={onPublishProductToStore}
              showToast={showToast}
              initialSelectedId={selectedEditorProductId}
              onClearInitialSelectedId={() => setSelectedEditorProductId(null)}
            />
          )}
          {activeSubmenu === 'dropship_sync' && (
            <PriceAndStockSyncView
              bootstrap={bootstrap}
              permissions={permissions}
              onBootstrapUpdate={setBootstrap}
              showToast={showToast}
            />
          )}
          {activeSubmenu === 'dropship_orders' && (
            <SupplierOrdersView
              bootstrap={bootstrap}
              permissions={permissions}
              storeOrders={storeOrders}
              onBootstrapUpdate={setBootstrap}
              showToast={showToast}
            />
          )}
          {activeSubmenu === 'dropship_tracking' && (
            <ShipmentTrackingView
              bootstrap={bootstrap}
              permissions={permissions}
              onBootstrapUpdate={setBootstrap}
              showToast={showToast}
            />
          )}
          {activeSubmenu === 'dropship_analytics' && (
            <SupplierAnalyticsDashboard
              bootstrap={bootstrap}
              orders={storeOrders}
              products={storeProducts}
              onNavigateToSupplierOrders={() => onSelectSubmenu('dropship_orders')}
              showToast={showToast}
            />
          )}
          {activeSubmenu === 'dropship_history' && (
            <ImportHistoryView bootstrap={bootstrap} />
          )}
              {activeSubmenu === 'dropship_settings' && (
                <IntegrationSettingsView
                  bootstrap={bootstrap}
                  permissions={permissions}
                  onBootstrapUpdate={setBootstrap}
                  showToast={showToast}
                />
              )}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
};
