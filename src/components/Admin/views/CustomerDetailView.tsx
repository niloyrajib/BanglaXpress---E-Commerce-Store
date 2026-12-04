import React, { useState } from 'react';
import {
  ArrowLeft,
  ShieldCheck,
  AlertCircle,
  Mail,
  Phone,
  MapPin,
  ShoppingBag,
  RotateCcw,
  Star,
  Heart,
  Activity,
  StickyNote,
  Edit3,
  KeyRound,
  Ban,
  CheckCircle2,
  Trash2,
  Archive,
  Save,
  ExternalLink
} from 'lucide-react';
import type { Product } from '../../../types';
import type { AdminCustomerDetailPayload, CustomerAccountStatus } from '../../../types/customer';
import {
  adminAddCustomerNote,
  adminChangeCustomerStatus,
  adminDeleteCustomerAccount,
  adminSendCustomerPasswordReset,
  adminUpdateCustomerProfile,
  adminUpdateReturnRequestStatus
} from '../../../utils/customerApi';

interface CustomerDetailViewProps {
  detail: AdminCustomerDetailPayload;
  products: Product[];
  onBack: () => void;
  onDetailUpdated: (detail: AdminCustomerDetailPayload) => void;
  onDeleted: () => void;
  onOpenOrder?: (orderId: string) => void;
  showToast: (msg: string) => void;
}

type DetailTab =
  | 'overview'
  | 'orders'
  | 'addresses'
  | 'returns'
  | 'reviews'
  | 'wishlist'
  | 'activity'
  | 'notes';

export const CustomerDetailView: React.FC<CustomerDetailViewProps> = ({
  detail,
  products,
  onBack,
  onDetailUpdated,
  onDeleted,
  onOpenOrder,
  showToast
}) => {
  const { customer } = detail;
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [isBusy, setIsBusy] = useState(false);

  // Edit profile state (permitted fields only)
  const [isEditing, setIsEditing] = useState(false);
  const [editFullName, setEditFullName] = useState(customer.fullName);
  const [editMobile, setEditMobile] = useState(customer.mobileLocal || customer.mobile);
  const [editEmail, setEditEmail] = useState(customer.email);
  const [editDistrict, setEditDistrict] = useState(customer.district);
  const [editMarketingSms, setEditMarketingSms] = useState(customer.receiveMarketingSms);

  // Admin notes state
  const [noteInput, setNoteInput] = useState('');

  // Status / Delete confirmation modal state
  const [confirmAction, setConfirmAction] = useState<{
    type: 'suspend' | 'activate' | 'archive' | 'delete';
    reason: string;
  } | null>(null);

  const wishlistedProducts = products.filter((p) => detail.wishlistProductIds.includes(p.id));

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsBusy(true);
    try {
      const res = await adminUpdateCustomerProfile(customer.id, {
        fullName: editFullName.trim(),
        mobile: editMobile.trim(),
        email: editEmail.trim(),
        district: editDistrict.trim(),
        receiveMarketingSms: editMarketingSms
      });
      onDetailUpdated(res.detail);
      setIsEditing(false);
      showToast('Customer profile updated & audit logged.');
    } catch (err: any) {
      showToast(err?.message || 'Failed to update customer profile.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSendResetEmail = async () => {
    setIsBusy(true);
    try {
      const res = await adminSendCustomerPasswordReset(customer.id);
      onDetailUpdated(res.detail);
      showToast(res.message);
    } catch (err: any) {
      showToast(err?.message || 'Unable to send password reset email.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleExecuteConfirmAction = async () => {
    if (!confirmAction) return;
    setIsBusy(true);
    try {
      if (confirmAction.type === 'delete') {
        await adminDeleteCustomerAccount(customer.id);
        setConfirmAction(null);
        showToast('Customer account permanently deleted.');
        onDeleted();
        return;
      }
      const nextStatus: CustomerAccountStatus =
        confirmAction.type === 'suspend'
          ? 'suspended'
          : confirmAction.type === 'archive'
          ? 'archived'
          : 'active';
      const res = await adminChangeCustomerStatus(
        customer.id,
        nextStatus,
        confirmAction.reason.trim() || undefined
      );
      onDetailUpdated(res.detail);
      setConfirmAction(null);
      showToast(`Customer account marked as ${nextStatus.toUpperCase()}.`);
    } catch (err: any) {
      showToast(err?.message || 'Action failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    setIsBusy(true);
    try {
      const res = await adminAddCustomerNote(customer.id, noteInput.trim());
      onDetailUpdated(res.detail);
      setNoteInput('');
      showToast('Internal admin note added.');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save note.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleUpdateReturn = async (
    returnId: string,
    status: 'approved' | 'rejected' | 'refunded'
  ) => {
    setIsBusy(true);
    try {
      const res = await adminUpdateReturnRequestStatus(
        returnId,
        status,
        `Return ${status} by Shop Admin`
      );
      if (res.detail) onDetailUpdated(res.detail);
      showToast(`Return request marked as ${status}.`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to update return request.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      {/* Top Bar */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-gray-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-lg border border-gray-200 hover:bg-gray-100 text-gray-700 cursor-pointer shrink-0"
            title="Back to Customer Directory"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg font-bold text-gray-900">{customer.fullName}</h1>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-gray-100 text-gray-700 font-semibold">
                {customer.id}
              </span>
              {customer.isVerified ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-[#004F2D]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Unverified
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                  customer.status === 'active'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : customer.status === 'suspended'
                    ? 'bg-rose-100 text-[#B9151B] border border-rose-200'
                    : 'bg-gray-200 text-gray-700'
                }`}
              >
                {customer.status}
              </span>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Registered {new Date(customer.createdAt).toLocaleString()} • Last Login:{' '}
              {customer.lastLoginAt ? new Date(customer.lastLoginAt).toLocaleString() : 'Never'}
            </p>
          </div>
        </div>

        {/* Admin Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={handleSendResetEmail}
            className="px-3 py-1.5 bg-white border border-gray-300 hover:bg-gray-50 text-gray-800 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#006B3C]" />
            <span>Send Password Reset Email</span>
          </button>

          {customer.status !== 'suspended' ? (
            <button
              type="button"
              onClick={() => setConfirmAction({ type: 'suspend', reason: '' })}
              className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-[#B9151B] border border-rose-200 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Ban className="w-3.5 h-3.5" />
              <span>Suspend</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmAction({ type: 'activate', reason: '' })}
              className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-[#006B3C] border border-emerald-200 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Reactivate</span>
            </button>
          )}

          {customer.status !== 'archived' && (
            <button
              type="button"
              onClick={() => setConfirmAction({ type: 'archive', reason: '' })}
              className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Archive</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setConfirmAction({ type: 'delete', reason: '' })}
            className="px-3 py-1.5 bg-[#E31B23] hover:bg-[#B9151B] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      {/* Confirmation Dialog */}
      {confirmAction && (
        <div className="bg-amber-50 border border-amber-300 p-4 rounded-xl space-y-3">
          <p className="text-xs font-bold text-gray-900">
            {confirmAction.type === 'suspend' &&
              `Confirm suspension of "${customer.fullName}"? Active customer sessions will be terminated immediately.`}
            {confirmAction.type === 'activate' &&
              `Reactivate customer account "${customer.fullName}"?`}
            {confirmAction.type === 'archive' &&
              `Archive customer account "${customer.fullName}"? Historical orders remain preserved.`}
            {confirmAction.type === 'delete' &&
              `Permanently delete "${customer.fullName}"? Accounts with existing order/invoice records are protected by retention policy.`}
          </p>
          {confirmAction.type === 'suspend' && (
            <input
              type="text"
              value={confirmAction.reason}
              onChange={(e) => setConfirmAction({ ...confirmAction, reason: e.target.value })}
              placeholder="Reason for suspension (shown in audit log & customer notice)..."
              className="w-full px-3 py-2 bg-white border border-amber-300 rounded-lg text-xs outline-none"
            />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={handleExecuteConfirmAction}
              className="px-4 py-1.5 bg-[#E31B23] text-white font-bold rounded-lg text-xs cursor-pointer"
            >
              {isBusy ? 'Processing...' : 'Confirm'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmAction(null)}
              className="px-4 py-1.5 bg-white border border-gray-300 text-gray-700 font-semibold rounded-lg text-xs cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* 8 Navigation Tabs */}
      <div className="bg-white p-2 rounded-xl border border-gray-200 shadow-xs flex items-center gap-1.5 overflow-x-auto text-xs font-semibold">
        {(
          [
            { id: 'overview', label: 'Overview', icon: ShieldCheck },
            { id: 'orders', label: `Order History (${detail.orders.length})`, icon: ShoppingBag },
            { id: 'addresses', label: `Address Book (${detail.addresses.length})`, icon: MapPin },
            {
              id: 'returns',
              label: `Returns & Cancellations (${detail.returns.length + detail.cancellations.length})`,
              icon: RotateCcw
            },
            { id: 'reviews', label: `Reviews (${detail.reviews.length})`, icon: Star },
            { id: 'wishlist', label: `Wishlist (${detail.wishlistProductIds.length})`, icon: Heart },
            { id: 'activity', label: `Activity & Security (${detail.activityLogs.length})`, icon: Activity },
            { id: 'notes', label: `Admin Notes (${detail.adminNotes.length})`, icon: StickyNote }
          ] as Array<{ id: DetailTab; label: string; icon: any }>
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-2 rounded-lg whitespace-nowrap flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#006B3C] text-white font-bold shadow-2xs'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-sm font-bold text-gray-900">Customer Profile & Contact</h3>
              <button
                type="button"
                onClick={() => setIsEditing(!isEditing)}
                className="text-xs text-[#006B3C] font-bold flex items-center gap-1 hover:underline cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{isEditing ? 'Cancel Edit' : 'Edit Permitted Fields'}</span>
              </button>
            </div>

            {isEditing ? (
              <form onSubmit={handleSaveProfile} className="space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-gray-700 block mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      value={editFullName}
                      onChange={(e) => setEditFullName(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-gray-700 block mb-1">District</label>
                    <input
                      type="text"
                      required
                      value={editDistrict}
                      onChange={(e) => setEditDistrict(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-gray-700 block mb-1">Mobile (BD)</label>
                    <input
                      type="text"
                      required
                      value={editMobile}
                      onChange={(e) => setEditMobile(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-gray-700 block mb-1">
                      Email (Changing resets email verification)
                    </label>
                    <input
                      type="email"
                      required
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editMarketingSms}
                    onChange={(e) => setEditMarketingSms(e.target.checked)}
                  />
                  <span>Subscribed to marketing alerts</span>
                </label>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="px-4 py-2 bg-[#006B3C] text-white font-bold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Changes</span>
                </button>
              </form>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1">
                  <span className="text-gray-400 font-semibold">Email Address</span>
                  <p className="font-semibold text-gray-900 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-gray-400" />
                    {customer.email}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-gray-400 font-semibold">Mobile Number</span>
                  <p className="font-mono font-semibold text-gray-900 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-gray-400" />
                    {customer.mobile}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-gray-400 font-semibold">District</span>
                  <p className="font-semibold text-gray-900">{customer.district || 'Dhaka'}</p>
                </div>
                <div className="space-y-1">
                  <span className="text-gray-400 font-semibold">Password Recovery Status</span>
                  <p className="font-semibold text-gray-700">
                    {detail.passwordResetStatus.hasPendingToken
                      ? 'Pending reset token active'
                      : 'No pending reset token'}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-3 text-xs">
            <h3 className="text-sm font-bold text-gray-900 border-b border-gray-100 pb-2">
              Lifetime Statistics
            </h3>
            <div className="flex justify-between">
              <span className="text-gray-500">Total Orders</span>
              <span className="font-mono font-bold text-gray-900">{customer.totalOrders}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Total Purchase Value</span>
              <span className="font-mono font-bold text-[#006B3C]">
                ৳{customer.totalPurchaseValue.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Login Count</span>
              <span className="font-mono font-bold text-gray-900">{customer.loginCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Saved Addresses</span>
              <span className="font-mono font-bold text-gray-900">{detail.addresses.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Reviews Written</span>
              <span className="font-mono font-bold text-gray-900">{detail.reviews.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Wishlist Items</span>
              <span className="font-mono font-bold text-gray-900">{detail.wishlistProductIds.length}</span>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'orders' && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-x-auto">
          {detail.orders.length === 0 ? (
            <p className="p-8 text-center text-xs text-gray-400">No orders placed by this customer yet.</p>
          ) : (
            <table className="w-full text-left text-xs text-gray-600">
              <thead className="bg-gray-50 text-gray-700 font-bold border-b border-gray-200 uppercase text-[10.5px]">
                <tr>
                  <th className="p-3.5">Order ID</th>
                  <th className="p-3.5">Date</th>
                  <th className="p-3.5">Items</th>
                  <th className="p-3.5">Total</th>
                  <th className="p-3.5">Payment</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {detail.orders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-gray-50">
                    <td className="p-3.5 font-mono font-bold text-gray-900">#{ord.id}</td>
                    <td className="p-3.5">{ord.createdAt}</td>
                    <td className="p-3.5">{ord.items.length} item(s)</td>
                    <td className="p-3.5 font-mono font-bold text-[#E31B23]">৳{ord.total.toLocaleString()}</td>
                    <td className="p-3.5 uppercase">{ord.paymentMethod}</td>
                    <td className="p-3.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-100 text-[#004F2D]">
                        {ord.status}
                      </span>
                    </td>
                    <td className="p-3.5">
                      {onOpenOrder && (
                        <button
                          type="button"
                          onClick={() => onOpenOrder(ord.id)}
                          className="text-blue-600 font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <span>View Order</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'addresses' && (
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs">
          {detail.addresses.length === 0 ? (
            <p className="text-center text-xs text-gray-400 py-6">No saved addresses.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {detail.addresses.map((addr) => (
                <div key={addr.id} className="p-4 border border-gray-200 rounded-xl space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 bg-gray-100 rounded text-[10px] font-bold uppercase">{addr.label}</span>
                    {addr.isDefaultShipping && (
                      <span className="px-2 py-0.5 bg-emerald-100 text-[#004F2D] rounded text-[10px] font-bold">
                        Default Shipping
                      </span>
                    )}
                    {addr.isDefaultBilling && (
                      <span className="px-2 py-0.5 bg-sky-100 text-sky-800 rounded text-[10px] font-bold">
                        Default Billing
                      </span>
                    )}
                  </div>
                  <p className="font-bold text-gray-900 pt-1">{addr.fullName}</p>
                  <p>{addr.address}</p>
                  <p>
                    {addr.city}, {addr.district}
                  </p>
                  <p className="font-mono text-gray-500">{addr.phone}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'returns' && (
        <div className="space-y-4">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-3">
            <h4 className="text-sm font-bold text-gray-900">Return Requests ({detail.returns.length})</h4>
            {detail.returns.length === 0 ? (
              <p className="text-xs text-gray-400">No return requests submitted.</p>
            ) : (
              detail.returns.map((ret) => (
                <div key={ret.id} className="p-3.5 border border-gray-200 rounded-xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-mono font-bold text-gray-900">
                      Order #{ret.orderId} • {ret.id} • ৳{ret.refundAmount.toLocaleString()}
                    </p>
                    <p className="font-semibold text-gray-700">{ret.reason}</p>
                    {ret.details && <p className="text-gray-500">{ret.details}</p>}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold uppercase text-[10px]">
                      {ret.status}
                    </span>
                    {ret.status === 'requested' && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateReturn(ret.id, 'approved')}
                          className="px-2.5 py-1 bg-[#006B3C] text-white rounded text-[11px] font-bold cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUpdateReturn(ret.id, 'rejected')}
                          className="px-2.5 py-1 bg-rose-600 text-white rounded text-[11px] font-bold cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {ret.status === 'approved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleUpdateReturn(ret.id, 'refunded')}
                        className="px-2.5 py-1 bg-emerald-700 text-white rounded text-[11px] font-bold cursor-pointer"
                      >
                        Mark Refunded
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-3">
            <h4 className="text-sm font-bold text-gray-900">Cancellations ({detail.cancellations.length})</h4>
            {detail.cancellations.length === 0 ? (
              <p className="text-xs text-gray-400">No cancelled orders.</p>
            ) : (
              detail.cancellations.map((can) => (
                <div key={can.id} className="p-3 border border-gray-200 rounded-xl text-xs">
                  <p className="font-mono font-bold text-gray-900">
                    Order #{can.orderId} • ৳{can.orderTotal.toLocaleString()}
                  </p>
                  <p className="text-gray-600">Reason: {can.reason}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === 'reviews' && (
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-3">
          {detail.reviews.length === 0 ? (
            <p className="text-center text-xs text-gray-400 py-6">No reviews posted by this customer.</p>
          ) : (
            detail.reviews.map((rev) => {
              const status = rev.status || 'approved';
              return (
                <div key={rev.id} className="p-3.5 border border-gray-200 rounded-xl text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-gray-900">{rev.productName}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          status === 'approved'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : status === 'rejected'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {status === 'approved' ? 'Approved' : status === 'rejected' ? 'Rejected' : 'Pending Approval'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          rev.verifiedPurchase
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : 'bg-slate-100 text-slate-600 border border-slate-200'
                        }`}
                      >
                        {rev.verifiedPurchase ? 'Verified Purchase' : 'Customer Review'}
                      </span>
                    </div>
                    <span className="font-bold text-amber-600">{rev.rating} / 5 Stars</span>
                  </div>
                  <p className="text-gray-700">{rev.comment}</p>
                  {rev.adminReply && (
                    <div className="p-2 rounded-lg bg-emerald-50/60 border border-emerald-100 text-[11px] text-emerald-900">
                      <span className="font-bold">Admin Reply: </span>
                      {rev.adminReply}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-3 text-[10px] text-gray-400 font-mono">
                    {rev.orderId ? <span>Order #{rev.orderId}</span> : <span>Direct Product Review</span>}
                    <span>Helpful: {rev.helpfulCount ?? 0}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {activeTab === 'wishlist' && (
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs">
          {wishlistedProducts.length === 0 ? (
            <p className="text-center text-xs text-gray-400 py-6">Customer wishlist is empty.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {wishlistedProducts.map((p) => (
                <div key={p.id} className="p-3 border border-gray-200 rounded-xl flex items-center gap-3 text-xs">
                  <img src={p.images[0]} alt={p.name} className="w-12 h-12 rounded-lg object-cover border" />
                  <div className="min-w-0">
                    <p className="font-bold text-gray-900 truncate">{p.name}</p>
                    <p className="font-mono text-[#E31B23] font-bold">৳{p.price.toLocaleString()}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'activity' && (
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-2">
          {detail.activityLogs.length === 0 ? (
            <p className="text-center text-xs text-gray-400 py-6">No activity recorded.</p>
          ) : (
            detail.activityLogs.map((act) => (
              <div key={act.id} className="p-3 border border-gray-100 rounded-lg text-xs flex justify-between gap-3">
                <div>
                  <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 font-mono text-[10px] uppercase mr-2">
                    {act.eventType}
                  </span>
                  <span className="text-gray-800">{act.description}</span>
                </div>
                <span className="text-[10px] text-gray-400 font-mono shrink-0">
                  {new Date(act.createdAt).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'notes' && (
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-gray-900">Internal Admin Notes (Hidden from Customer)</h4>
          </div>
          <form onSubmit={handleAddNote} className="flex gap-2">
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Write an internal support or risk note..."
              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-xs outline-none focus:border-[#006B3C]"
            />
            <button
              type="submit"
              disabled={isBusy || !noteInput.trim()}
              className="px-4 py-2 bg-[#006B3C] text-white font-bold rounded-lg text-xs cursor-pointer disabled:opacity-50"
            >
              Add Note
            </button>
          </form>
          <div className="space-y-2">
            {detail.adminNotes.length === 0 ? (
              <p className="text-xs text-gray-400 py-4 text-center">No admin notes recorded yet.</p>
            ) : (
              detail.adminNotes.map((n) => (
                <div key={n.id} className="p-3 bg-amber-50/50 border border-amber-200 rounded-lg text-xs space-y-1">
                  <p className="text-gray-900">{n.note}</p>
                  <p className="text-[10px] text-gray-500 font-mono">
                    By {n.adminName} • {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
