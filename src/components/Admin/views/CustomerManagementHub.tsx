import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  UserCheck,
  UserX,
  ShieldAlert,
  Search,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Eye,
  Ban,
  CheckCircle2,
  Trash2,
  Calendar,
  Activity,
  FileBarChart,
  TrendingUp,
  ShoppingBag,
  Repeat
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from 'recharts';
import * as XLSX from 'xlsx';
import type { Product } from '../../../types';
import type { ShopifyNavTab } from '../ShopifySidebar';
import type {
  AdminCustomerAnalyticsData,
  AdminCustomerDetailPayload,
  AdminCustomerListItem,
  CustomerActivityLog,
  CustomerAdminAuditLog
} from '../../../types/customer';
import {
  adminChangeCustomerStatus,
  adminDeleteCustomerAccount,
  fetchAdminCustomerActivity,
  fetchAdminCustomerAnalytics,
  fetchAdminCustomerDetail,
  fetchAdminCustomerExport,
  fetchAdminCustomersList
} from '../../../utils/customerApi';
import { CustomerDetailView } from './CustomerDetailView';

interface CustomerManagementHubProps {
  activeSubmenu: ShopifyNavTab;
  onSelectSubmenu: (tab: ShopifyNavTab) => void;
  products: Product[];
  onOpenOrder?: (orderId: string) => void;
  showToast: (msg: string) => void;
}

type DatePreset = 'all' | 'today' | '7d' | '30d' | 'this_month' | 'last_month' | 'custom';

function getPresetRange(preset: DatePreset): { startDate?: string; endDate?: string } {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const todayStr = `${yyyy}-${mm}-${dd}`;

  if (preset === 'today') return { startDate: todayStr, endDate: todayStr };
  if (preset === '7d') {
    const start = new Date(now.getTime() - 6 * 86_400_000).toISOString().slice(0, 10);
    return { startDate: start, endDate: todayStr };
  }
  if (preset === '30d') {
    const start = new Date(now.getTime() - 29 * 86_400_000).toISOString().slice(0, 10);
    return { startDate: start, endDate: todayStr };
  }
  if (preset === 'this_month') {
    return { startDate: `${yyyy}-${mm}-01`, endDate: todayStr };
  }
  if (preset === 'last_month') {
    const firstThis = new Date(yyyy, now.getMonth(), 1);
    const lastPrev = new Date(firstThis.getTime() - 86_400_000);
    const py = lastPrev.getFullYear();
    const pm = String(lastPrev.getMonth() + 1).padStart(2, '0');
    const pd = String(lastPrev.getDate()).padStart(2, '0');
    return { startDate: `${py}-${pm}-01`, endDate: `${py}-${pm}-${pd}` };
  }
  return {};
}

export const CustomerManagementHub: React.FC<CustomerManagementHubProps> = ({
  activeSubmenu,
  onSelectSubmenu,
  products,
  onOpenOrder,
  showToast
}) => {
  // Selected Customer Detail Drawer/Page
  const [selectedDetail, setSelectedDetail] = useState<AdminCustomerDetailPayload | null>(null);

  // Dashboard Analytics state
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [analytics, setAnalytics] = useState<AdminCustomerAnalyticsData | null>(null);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [emailProvider, setEmailProvider] = useState('resend');
  const [smsOtpConfigured, setSmsOtpConfigured] = useState(false);

  // Directory List state
  const [customers, setCustomers] = useState<AdminCustomerListItem[]>([]);
  const [totalCustomers, setTotalCustomers] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [availableDistricts, setAvailableDistricts] = useState<string[]>([]);
  const [searchQ, setSearchQ] = useState('');
  const [districtFilter, setDistrictFilter] = useState('all');
  const [minOrders, setMinOrders] = useState('');
  const [minSpent, setMinSpent] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'createdAt' | 'fullName' | 'totalOrders' | 'totalPurchaseValue' | 'lastLoginAt'>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [isLoading, setIsLoading] = useState(false);

  // Activity & Audits state
  const [activityQ, setActivityQ] = useState('');
  const [activities, setActivities] = useState<
    Array<CustomerActivityLog & { customerName: string; customerEmail: string }>
  >([]);
  const [audits, setAudits] = useState<CustomerAdminAuditLog[]>([]);

  // Quick Confirm modal on table row
  const [rowConfirm, setRowConfirm] = useState<{
    customer: AdminCustomerListItem;
    type: 'suspend' | 'activate' | 'delete';
    reason: string;
  } | null>(null);

  const segmentFromSubmenu: 'all' | 'verified' | 'unverified' | 'active' | 'suspended' =
    activeSubmenu === 'customers_verified'
      ? 'verified'
      : activeSubmenu === 'customers_unverified'
      ? 'unverified'
      : activeSubmenu === 'customers_active'
      ? 'active'
      : activeSubmenu === 'customers_suspended'
      ? 'suspended'
      : 'all';

  const loadAnalytics = useCallback(async () => {
    setIsLoading(true);
    try {
      const range =
        datePreset === 'custom'
          ? { startDate: customStart || undefined, endDate: customEnd || undefined }
          : getPresetRange(datePreset);
      const res = await fetchAdminCustomerAnalytics(range);
      setAnalytics(res.analytics);
      setEmailConfigured(res.emailConfigured);
      setEmailProvider(res.emailProvider);
      setSmsOtpConfigured(res.smsOtpConfigured);
    } catch (err: any) {
      showToast(err?.message || 'Failed to load customer analytics.');
    } finally {
      setIsLoading(false);
    }
  }, [datePreset, customStart, customEnd, showToast]);

  const loadDirectory = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchAdminCustomersList({
        q: searchQ.trim(),
        segment: segmentFromSubmenu,
        district: districtFilter,
        minOrders,
        minSpent,
        dateFrom,
        dateTo,
        sortBy,
        sortDir,
        page,
        limit: 15
      });
      setCustomers(res.customers);
      setTotalCustomers(res.total);
      setTotalPages(res.totalPages);
      setAvailableDistricts(res.availableDistricts);
    } catch (err: any) {
      showToast(err?.message || 'Failed to load customer list.');
    } finally {
      setIsLoading(false);
    }
  }, [searchQ, segmentFromSubmenu, districtFilter, minOrders, minSpent, dateFrom, dateTo, sortBy, sortDir, page, showToast]);

  const loadActivityLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchAdminCustomerActivity(activityQ);
      setActivities(res.activities);
      setAudits(res.audits);
    } catch (err: any) {
      showToast(err?.message || 'Failed to load activity logs.');
    } finally {
      setIsLoading(false);
    }
  }, [activityQ, showToast]);

  // Clear detail view when switching top sidebar submenu
  useEffect(() => {
    setSelectedDetail(null);
    setPage(1);
  }, [activeSubmenu]);

  useEffect(() => {
    if (selectedDetail) return;
    if (activeSubmenu === 'customer_dashboard' || activeSubmenu === 'customer_reports') {
      void loadAnalytics();
    } else if (activeSubmenu === 'customer_activity') {
      void loadActivityLogs();
    } else {
      void loadDirectory();
    }
  }, [activeSubmenu, selectedDetail, loadAnalytics, loadDirectory, loadActivityLogs]);

  const handleOpenDetail = async (id: string) => {
    setIsLoading(true);
    try {
      const res = await fetchAdminCustomerDetail(id);
      setSelectedDetail(res.detail);
    } catch (err: any) {
      showToast(err?.message || 'Could not load customer details.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleExport = async (format: 'xlsx' | 'csv', segment = segmentFromSubmenu) => {
    try {
      const res = await fetchAdminCustomerExport(segment);
      const rows = res.rows;
      if (!rows || rows.length === 0) {
        showToast('No customers available in this segment to export.');
        return;
      }
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Customers');
      const stamp = new Date().toISOString().slice(0, 10);
      const filename = `banglaxpress-customers-${segment}-${stamp}.${format}`;
      XLSX.writeFile(wb, filename, { bookType: format });
      showToast(`Exported ${rows.length} customer records to ${filename}`);
    } catch (err: any) {
      showToast(err?.message || 'Export failed.');
    }
  };

  const handleExecuteRowConfirm = async () => {
    if (!rowConfirm) return;
    setIsLoading(true);
    try {
      if (rowConfirm.type === 'delete') {
        await adminDeleteCustomerAccount(rowConfirm.customer.id);
        showToast('Customer deleted.');
      } else {
        const status = rowConfirm.type === 'suspend' ? 'suspended' : 'active';
        await adminChangeCustomerStatus(
          rowConfirm.customer.id,
          status,
          rowConfirm.reason.trim() || undefined
        );
        showToast(`Customer ${status}.`);
      }
      setRowConfirm(null);
      await loadDirectory();
    } catch (err: any) {
      showToast(err?.message || 'Action failed.');
    } finally {
      setIsLoading(false);
    }
  };

  if (selectedDetail) {
    return (
      <CustomerDetailView
        detail={selectedDetail}
        products={products}
        onBack={() => setSelectedDetail(null)}
        onDetailUpdated={(next) => setSelectedDetail(next)}
        onDeleted={() => {
          setSelectedDetail(null);
          void loadDirectory();
        }}
        onOpenOrder={onOpenOrder}
        showToast={showToast}
      />
    );
  }

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Sub-navigation quick pills */}
      <div className="bg-white p-3 rounded-xl border border-gray-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto text-xs font-semibold">
          {(
            [
              { id: 'customer_dashboard', label: 'Dashboard' },
              { id: 'customers', label: 'All Customers' },
              { id: 'customers_verified', label: 'Verified' },
              { id: 'customers_unverified', label: 'Unverified' },
              { id: 'customers_active', label: 'Active' },
              { id: 'customers_suspended', label: 'Suspended' },
              { id: 'customer_activity', label: 'Activity Logs' },
              { id: 'customer_reports', label: 'Reports & Export' }
            ] as Array<{ id: ShopifyNavTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectSubmenu(t.id)}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                activeSubmenu === t.id
                  ? 'bg-[#006B3C] text-white font-bold'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            if (activeSubmenu === 'customer_dashboard' || activeSubmenu === 'customer_reports') {
              void loadAnalytics();
            } else if (activeSubmenu === 'customer_activity') {
              void loadActivityLogs();
            } else {
              void loadDirectory();
            }
          }}
          className="px-3 py-1.5 border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* ================================================================
       * VIEW 1: CUSTOMER DASHBOARD
       * ================================================================ */}
      {activeSubmenu === 'customer_dashboard' && (
        <div className="space-y-5">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h1 className="text-lg font-bold text-gray-900">Customer Management Dashboard</h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Live customer metrics, verification funnel, and regional distribution from the BanglaXpress database.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  { id: 'all', label: 'All Time' },
                  { id: 'today', label: 'Today' },
                  { id: '7d', label: 'Last 7 Days' },
                  { id: '30d', label: 'Last 30 Days' },
                  { id: 'this_month', label: 'This Month' },
                  { id: 'last_month', label: 'Last Month' },
                  { id: 'custom', label: 'Custom' }
                ] as Array<{ id: DatePreset; label: string }>
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setDatePreset(p.id)}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    datePreset === p.id
                      ? 'bg-[#006B3C] text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {datePreset === 'custom' && (
            <div className="bg-white p-4 rounded-xl border border-gray-200 flex flex-wrap items-center gap-3 text-xs">
              <Calendar className="w-4 h-4 text-[#006B3C]" />
              <span>From:</span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2.5 py-1.5 border border-gray-300 rounded-lg"
              />
              <span>To:</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2.5 py-1.5 border border-gray-300 rounded-lg"
              />
            </div>
          )}

          {/* Email & SMS Configuration Transparency Banner */}
          <div className="bg-white p-4 rounded-xl border border-gray-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${emailConfigured ? 'bg-emerald-500' : 'bg-amber-500'}`}
                />
                <strong>Email Transport ({emailProvider}):</strong>{' '}
                {emailConfigured ? 'Configured & Ready' : 'Awaiting RESEND_API_KEY in server env'}
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${smsOtpConfigured ? 'bg-emerald-500' : 'bg-gray-400'}`}
                />
                <strong>SMS OTP Gateway:</strong>{' '}
                {smsOtpConfigured ? 'Configured' : 'Not Configured (Email recovery active)'}
              </span>
            </div>
          </div>

          {/* 10+ KPI Metrics Cards */}
          {analytics && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
                  <span className="text-[11px] font-semibold text-gray-500">Total Registered</span>
                  <p className="text-2xl font-black font-mono text-gray-900 mt-1">
                    {analytics.metrics.totalRegistered}
                  </p>
                  <span className="text-[10px] text-gray-400">Non-archived accounts</span>
                </div>
                <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
                  <span className="text-[11px] font-semibold text-gray-500">New Today</span>
                  <p className="text-2xl font-black font-mono text-[#006B3C] mt-1">
                    {analytics.metrics.newToday}
                  </p>
                  <span className="text-[10px] text-gray-400">UTC day registrations</span>
                </div>
                <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
                  <span className="text-[11px] font-semibold text-gray-500">New This Month</span>
                  <p className="text-2xl font-black font-mono text-[#006B3C] mt-1">
                    {analytics.metrics.newThisMonth}
                  </p>
                  <span className="text-[10px] text-gray-400">Current calendar month</span>
                </div>
                <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
                  <span className="text-[11px] font-semibold text-gray-500">Verified Customers</span>
                  <p className="text-2xl font-black font-mono text-emerald-700 mt-1">
                    {analytics.metrics.verifiedCustomers}
                  </p>
                  <span className="text-[10px] text-gray-400">Completed verification</span>
                </div>
                <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
                  <span className="text-[11px] font-semibold text-gray-500">Unverified Customers</span>
                  <p className="text-2xl font-black font-mono text-amber-600 mt-1">
                    {analytics.metrics.unverifiedCustomers}
                  </p>
                  <span className="text-[10px] text-gray-400">Pending email verification</span>
                </div>
                <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
                  <span className="text-[11px] font-semibold text-gray-500">Active Accounts</span>
                  <p className="text-2xl font-black font-mono text-gray-900 mt-1">
                    {analytics.metrics.activeCustomers}
                  </p>
                  <span className="text-[10px] text-gray-400">Eligible to sign in</span>
                </div>
                <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
                  <span className="text-[11px] font-semibold text-gray-500">Suspended Accounts</span>
                  <p className="text-2xl font-black font-mono text-[#E31B23] mt-1">
                    {analytics.metrics.suspendedCustomers}
                  </p>
                  <span className="text-[10px] text-gray-400">Blocked from portal</span>
                </div>
                <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
                  <span className="text-[11px] font-semibold text-gray-500">Purchasing Buyers</span>
                  <p className="text-2xl font-black font-mono text-sky-700 mt-1">
                    {analytics.metrics.purchasingCustomers}
                  </p>
                  <span className="text-[10px] text-gray-400">Placed 1+ non-cancelled order</span>
                </div>
                <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
                  <span className="text-[11px] font-semibold text-gray-500">Repeat Buyers (2+)</span>
                  <p className="text-2xl font-black font-mono text-purple-700 mt-1">
                    {analytics.metrics.repeatCustomers}
                  </p>
                  <span className="text-[10px] text-gray-400">Multi-order retention</span>
                </div>
                <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
                  <span className="text-[11px] font-semibold text-gray-500">Registered Without Orders</span>
                  <p className="text-2xl font-black font-mono text-gray-600 mt-1">
                    {analytics.metrics.customersWithoutOrders}
                  </p>
                  <span className="text-[10px] text-gray-400">
                    Revenue: ৳{analytics.metrics.totalCustomerRevenue.toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Charts Row 1 */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs">
                  <h3 className="text-sm font-bold text-gray-900 mb-3">Daily Customer Registrations (14 Days)</h3>
                  <div className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={analytics.charts.dailyRegistrations}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Area
                          type="monotone"
                          dataKey="count"
                          name="Registrations"
                          stroke="#006B3C"
                          fill="#006B3C"
                          fillOpacity={0.18}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs">
                  <h3 className="text-sm font-bold text-gray-900 mb-3">Monthly Customer Growth</h3>
                  <div className="h-60">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.charts.monthlyGrowth}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                        <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="newCustomers" name="New Customers" fill="#006B3C" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="cumulative" name="Cumulative" fill="#E31B23" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Charts Row 2 */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs">
                  <h3 className="text-sm font-bold text-gray-900 mb-3">Verified vs Unverified</h3>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={analytics.charts.verificationBreakdown}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={42}
                          outerRadius={70}
                          paddingAngle={3}
                        >
                          {analytics.charts.verificationBreakdown.map((entry, idx) => (
                            <Cell key={idx} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs">
                  <h3 className="text-sm font-bold text-gray-900 mb-3">Purchasing Segmentation</h3>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={analytics.charts.purchasingBreakdown}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={42}
                          outerRadius={70}
                          paddingAngle={3}
                        >
                          {analytics.charts.purchasingBreakdown.map((entry, idx) => (
                            <Cell key={idx} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs">
                  <h3 className="text-sm font-bold text-gray-900 mb-3">District Distribution</h3>
                  <div className="h-56">
                    {analytics.charts.districtDistribution.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-gray-400">
                        No district data yet
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={analytics.charts.districtDistribution} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10 }} />
                          <YAxis type="category" dataKey="district" width={80} tick={{ fontSize: 10 }} />
                          <Tooltip />
                          <Bar dataKey="customers" name="Customers" fill="#004F2D" radius={[0, 4, 4, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ================================================================
       * VIEW 2: CUSTOMER DIRECTORY TABLES (All / Verified / Unverified / Active / Suspended)
       * ================================================================ */}
      {(activeSubmenu === 'customers' ||
        activeSubmenu === 'customers_verified' ||
        activeSubmenu === 'customers_unverified' ||
        activeSubmenu === 'customers_active' ||
        activeSubmenu === 'customers_suspended') && (
        <div className="space-y-4">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-bold text-gray-900 capitalize">
                {segmentFromSubmenu === 'all' ? 'All Customers' : `${segmentFromSubmenu} Customers`} ({totalCustomers})
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Live registered accounts from the BanglaXpress Customer Portal database. Zero sample profiles.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleExport('xlsx')}
                className="px-3 py-1.5 bg-[#006B3C] hover:bg-[#004F2D] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>
              <button
                type="button"
                onClick={() => handleExport('csv')}
                className="px-3 py-1.5 border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* Search & Multi-Filters */}
          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => {
                  setSearchQ(e.target.value);
                  setPage(1);
                }}
                placeholder="Search ID, name, mobile, email..."
                className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg outline-none focus:border-[#006B3C]"
              />
            </div>

            <select
              value={districtFilter}
              onChange={(e) => {
                setDistrictFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-2 border border-gray-300 rounded-lg bg-white outline-none"
            >
              <option value="all">All Districts</option>
              {availableDistricts.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <input
              type="number"
              min={0}
              value={minOrders}
              onChange={(e) => {
                setMinOrders(e.target.value);
                setPage(1);
              }}
              placeholder="Min orders"
              className="px-2.5 py-2 border border-gray-300 rounded-lg outline-none"
            />

            <input
              type="number"
              min={0}
              value={minSpent}
              onChange={(e) => {
                setMinSpent(e.target.value);
                setPage(1);
              }}
              placeholder="Min spent (৳)"
              className="px-2.5 py-2 border border-gray-300 rounded-lg outline-none"
            />

            <select
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [f, d] = e.target.value.split(':') as any;
                setSortBy(f);
                setSortDir(d);
              }}
              className="px-2.5 py-2 border border-gray-300 rounded-lg bg-white outline-none"
            >
              <option value="createdAt:desc">Newest Registered</option>
              <option value="createdAt:asc">Oldest Registered</option>
              <option value="totalPurchaseValue:desc">Highest Spend</option>
              <option value="totalOrders:desc">Most Orders</option>
              <option value="fullName:asc">Name (A-Z)</option>
              <option value="lastLoginAt:desc">Recent Login</option>
            </select>
          </div>

          {rowConfirm && (
            <div className="bg-amber-50 border border-amber-300 p-4 rounded-xl space-y-2 text-xs">
              <p className="font-bold text-gray-900">
                {rowConfirm.type === 'suspend' &&
                  `Suspend customer "${rowConfirm.customer.fullName}" (${rowConfirm.customer.id})?`}
                {rowConfirm.type === 'activate' &&
                  `Reactivate customer "${rowConfirm.customer.fullName}"?`}
                {rowConfirm.type === 'delete' &&
                  `Permanently delete "${rowConfirm.customer.fullName}"? (Blocked automatically if orders exist.)`}
              </p>
              {rowConfirm.type === 'suspend' && (
                <input
                  type="text"
                  value={rowConfirm.reason}
                  onChange={(e) => setRowConfirm({ ...rowConfirm, reason: e.target.value })}
                  placeholder="Suspension reason..."
                  className="w-full px-3 py-1.5 bg-white border border-amber-300 rounded-lg"
                />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleExecuteRowConfirm}
                  className="px-3.5 py-1.5 bg-[#E31B23] text-white font-bold rounded-lg cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setRowConfirm(null)}
                  className="px-3.5 py-1.5 bg-white border border-gray-300 text-gray-700 font-semibold rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Table */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-600">
              <thead className="bg-gray-50 text-gray-700 font-bold border-b border-gray-200 uppercase text-[10.5px]">
                <tr>
                  <th className="p-3.5">Customer ID & Name</th>
                  <th className="p-3.5">Contact</th>
                  <th className="p-3.5">Registered</th>
                  <th className="p-3.5">Verification</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5">Orders / LTV</th>
                  <th className="p-3.5">Last Login</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {customers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-10 text-center text-gray-400">
                      {isLoading
                        ? 'Loading customer records...'
                        : 'No registered customers found matching this filter.'}
                    </td>
                  </tr>
                ) : (
                  customers.map((c) => (
                    <tr key={c.id} className="hover:bg-gray-50/80 transition-colors">
                      <td className="p-3.5">
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(c.id)}
                          className="text-left group cursor-pointer"
                        >
                          <span className="font-bold text-gray-900 group-hover:text-[#006B3C] group-hover:underline block">
                            {c.fullName}
                          </span>
                          <span className="text-[10.5px] font-mono text-gray-400">
                            {c.id} • {c.district}
                          </span>
                        </button>
                      </td>
                      <td className="p-3.5">
                        <span className="font-mono text-gray-800 block">{c.mobile}</span>
                        <span className="text-[11px] text-gray-500 block truncate max-w-[180px]">
                          {c.email}
                        </span>
                      </td>
                      <td className="p-3.5 text-[11px]">
                        {new Date(c.createdAt).toLocaleDateString()}
                      </td>
                      <td className="p-3.5">
                        {c.isVerified ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-[#004F2D]">
                            Verified
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                            Unverified
                          </span>
                        )}
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            c.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : c.status === 'suspended'
                              ? 'bg-rose-100 text-[#B9151B]'
                              : 'bg-gray-200 text-gray-700'
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <span className="font-bold text-gray-900 block">{c.totalOrders} orders</span>
                        <span className="font-mono text-[11px] text-[#006B3C] font-bold">
                          ৳{c.totalPurchaseValue.toLocaleString()}
                        </span>
                      </td>
                      <td className="p-3.5 text-[11px] text-gray-500">
                        {c.lastLoginAt ? new Date(c.lastLoginAt).toLocaleDateString() : 'Never'}
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenDetail(c.id)}
                            className="px-2.5 py-1 bg-gray-900 hover:bg-black text-white rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>View</span>
                          </button>
                          {c.status !== 'suspended' ? (
                            <button
                              type="button"
                              onClick={() => setRowConfirm({ customer: c, type: 'suspend', reason: '' })}
                              className="p-1.5 border border-rose-200 text-[#B9151B] hover:bg-rose-50 rounded cursor-pointer"
                              title="Suspend Account"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setRowConfirm({ customer: c, type: 'activate', reason: '' })}
                              className="p-1.5 border border-emerald-200 text-[#006B3C] hover:bg-emerald-50 rounded cursor-pointer"
                              title="Reactivate Account"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setRowConfirm({ customer: c, type: 'delete', reason: '' })}
                            className="p-1.5 border border-gray-200 text-gray-400 hover:text-[#E31B23] rounded cursor-pointer"
                            title="Delete Account"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs bg-white px-4 py-2.5 rounded-xl border border-gray-200">
              <span className="text-gray-500">
                Page {page} of {totalPages} ({totalCustomers} total)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 border border-gray-300 rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1 border border-gray-300 rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================
       * VIEW 3: CUSTOMER ACTIVITY & ADMIN AUDIT LOGS
       * ================================================================ */}
      {activeSubmenu === 'customer_activity' && (
        <div className="space-y-4">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-bold text-gray-900">Customer Activity & Security Audit</h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Live security events, customer actions, and administrator audit trail.
              </p>
            </div>
            <input
              type="text"
              value={activityQ}
              onChange={(e) => setActivityQ(e.target.value)}
              placeholder="Filter logs by customer ID, email, action..."
              className="px-3 py-2 border border-gray-300 rounded-lg text-xs w-full sm:w-72 outline-none focus:border-[#006B3C]"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-3">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#006B3C]" />
                <span>Customer Events ({activities.length})</span>
              </h3>
              <div className="max-h-[460px] overflow-y-auto space-y-2 pr-1">
                {activities.length === 0 ? (
                  <p className="text-xs text-gray-400 py-6 text-center">No customer events recorded yet.</p>
                ) : (
                  activities.map((act) => (
                    <div key={act.id} className="p-3 border border-gray-100 rounded-lg text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-gray-900">{act.customerName}</span>
                        <span className="px-1.5 py-0.5 bg-gray-100 rounded font-mono text-[10px] uppercase">
                          {act.eventType}
                        </span>
                      </div>
                      <p className="text-gray-700">{act.description}</p>
                      <p className="text-[10px] text-gray-400 font-mono">
                        {act.customerId} • {new Date(act.createdAt).toLocaleString()}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-3">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#E31B23]" />
                <span>Admin Action Audit Trail ({audits.length})</span>
              </h3>
              <div className="max-h-[460px] overflow-y-auto space-y-2 pr-1">
                {audits.length === 0 ? (
                  <p className="text-xs text-gray-400 py-6 text-center">No admin actions audited yet.</p>
                ) : (
                  audits.map((aud) => (
                    <div key={aud.id} className="p-3 border border-gray-100 rounded-lg text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#004F2D]">{aud.action}</span>
                        <span className="text-[10px] font-mono text-gray-500">{aud.adminName}</span>
                      </div>
                      <p className="text-gray-700">{aud.details}</p>
                      <p className="text-[10px] text-gray-400 font-mono">
                        Target: {aud.customerId} • {new Date(aud.timestamp).toLocaleString()}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
       * VIEW 4: CUSTOMER REPORTS & EXPORTS
       * ================================================================ */}
      {activeSubmenu === 'customer_reports' && (
        <div className="space-y-4">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs">
            <h1 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <FileBarChart className="w-5 h-5 text-[#006B3C]" />
              <span>Customer Reports & Sanitized Data Export</span>
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              Download authorized customer segmentation reports in Excel (.xlsx) or CSV. Passwords, hashes, reset tokens, and OTPs are strictly excluded and every export is logged.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {(
              [
                {
                  seg: 'all',
                  title: 'All Registered Customers',
                  count: analytics?.metrics.totalRegistered ?? 0,
                  desc: 'Complete active & suspended directory excluding passwords/secrets'
                },
                {
                  seg: 'verified',
                  title: 'Verified Customers',
                  count: analytics?.metrics.verifiedCustomers ?? 0,
                  desc: 'Customers with confirmed email verification'
                },
                {
                  seg: 'unverified',
                  title: 'Unverified Customers',
                  count: analytics?.metrics.unverifiedCustomers ?? 0,
                  desc: 'Accounts awaiting verification completion'
                },
                {
                  seg: 'active',
                  title: 'Active Accounts',
                  count: analytics?.metrics.activeCustomers ?? 0,
                  desc: 'Enabled accounts eligible for portal checkout'
                },
                {
                  seg: 'suspended',
                  title: 'Suspended Accounts',
                  count: analytics?.metrics.suspendedCustomers ?? 0,
                  desc: 'Accounts restricted by administrator action'
                }
              ] as const
            ).map((card) => (
              <div key={card.seg} className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-900">{card.title}</h3>
                  <span className="font-mono text-lg font-black text-[#006B3C]">{card.count}</span>
                </div>
                <p className="text-xs text-gray-500">{card.desc}</p>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleExport('xlsx', card.seg)}
                    className="flex-1 py-2 bg-[#006B3C] hover:bg-[#004F2D] text-white font-bold rounded-lg text-xs cursor-pointer"
                  >
                    Download Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('csv', card.seg)}
                    className="flex-1 py-2 border border-gray-300 text-gray-700 hover:bg-gray-50 font-semibold rounded-lg text-xs cursor-pointer"
                  >
                    Download CSV
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
