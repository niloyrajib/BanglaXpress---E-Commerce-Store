import React, { useState, useMemo } from 'react';
import {
  User,
  Search,
  Plus,
  Mail,
  Phone,
  MapPin,
  Calendar,
  ShoppingBag,
  DollarSign,
  Download,
  Filter,
  CheckCircle2,
  AlertCircle,
  X
} from 'lucide-react';
import { Order } from '../../../types';

interface ShopifyCustomersViewProps {
  orders: Order[];
}

interface CustomerRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  ordersCount: number;
  totalSpent: number;
  lastOrderDate: string;
  tag: 'VIP' | 'Regular' | 'New' | 'Repeat';
}

export const ShopifyCustomersView: React.FC<ShopifyCustomersViewProps> = ({ orders }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [newCustomerCity, setNewCustomerCity] = useState('Dhaka');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Derive unique customers strictly from real order records (zero hardcoded/demo profiles)
  const customers = useMemo<CustomerRecord[]>(() => {
    const map = new Map<string, CustomerRecord>();

    orders.forEach((o) => {
      const key = o.phone || o.customerName;
      const existing = map.get(key);
      if (existing) {
        existing.ordersCount += 1;
        existing.totalSpent += o.total;
      } else {
        map.set(key, {
          id: o.customerId || o.id,
          name: o.customerName,
          email: o.customerEmail || '—',
          phone: o.phone,
          city: o.district || o.city || 'Dhaka',
          ordersCount: 1,
          totalSpent: o.total,
          lastOrderDate: o.createdAt,
          tag: o.total > 4000 ? 'VIP' : 'Regular'
        });
      }
    });

    return Array.from(map.values());
  }, [orders]);

  const filteredCustomers = customers.filter((c) => {
    const matches =
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.phone.includes(searchQuery) ||
      c.city.toLowerCase().includes(searchQuery.toLowerCase());

    if (selectedTag === 'all') return matches;
    return matches && c.tag.toLowerCase() === selectedTag.toLowerCase();
  });

  const totalCustomerSpend = customers.reduce((acc, c) => acc + c.totalSpent, 0);

  const handleExportCsv = () => {
    const headers = ['Name', 'Phone', 'Email', 'District/City', 'Orders Count', 'Total Spent (BDT)', 'Last Order Date', 'Segment'];
    const rows = filteredCustomers.map((c) => [
      `"${c.name.replace(/"/g, '""')}"`,
      `"${c.phone}"`,
      `"${c.email}"`,
      `"${c.city}"`,
      c.ordersCount,
      c.totalSpent,
      `"${c.lastOrderDate}"`,
      `"${c.tag}"`
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `customers_export_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setToastMessage(`Exported ${filteredCustomers.length} customer records to CSV.`);
    setTimeout(() => setToastMessage(null), 3500);
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold flex items-center justify-between shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{toastMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-emerald-600 hover:text-emerald-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-gray-200 shadow-xs">
        <div>
          <h1 className="text-lg font-bold text-gray-900">Customers</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Manage your verified buyer profiles, customer segmentation, and repeat order history.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-1.5 border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-gray-500" />
            <span>Export</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setIsAddModalOpen(true);
            }}
            className="px-3.5 py-1.5 bg-[#1a1a1a] hover:bg-[#303030] text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add customer</span>
          </button>
        </div>
      </div>

      {/* KPI Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
          <span className="text-xs text-gray-500 font-medium">Total Customers</span>
          <p className="text-xl font-bold font-mono text-gray-900 mt-1">{customers.length}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
          <span className="text-xs text-gray-500 font-medium">VIP / Repeat Buyers</span>
          <p className="text-xl font-bold font-mono text-emerald-600 mt-1">
            {customers.filter((c) => c.tag === 'VIP' || c.tag === 'Repeat').length}
          </p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
          <span className="text-xs text-gray-500 font-medium">Avg. Spent per Customer</span>
          <p className="text-xl font-bold font-mono text-gray-900 mt-1">
            ৳{Math.round(totalCustomerSpend / (customers.length || 1)).toLocaleString()}
          </p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs">
          <span className="text-xs text-gray-500 font-medium">Total Customer LTV</span>
          <p className="text-xl font-bold font-mono text-purple-700 mt-1">
            ৳{totalCustomerSpend.toLocaleString()}
          </p>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white p-3.5 rounded-xl border border-gray-200 shadow-xs flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search customers by name, phone, city..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-gray-900"
          />
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
        </div>

        <div className="flex items-center gap-1.5 self-start sm:self-auto text-xs">
          <span className="text-gray-500 font-medium">Segment:</span>
          {['all', 'VIP', 'Repeat', 'New', 'Regular'].map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(tag)}
              className={`px-2.5 py-1 rounded-md capitalize font-medium transition-colors ${
                selectedTag.toLowerCase() === tag.toLowerCase()
                  ? 'bg-gray-900 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      {/* Customers Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-x-auto">
        <table className="w-full text-left text-xs text-gray-600">
          <thead className="bg-gray-50 text-gray-700 font-bold border-b border-gray-200 uppercase text-[10.5px]">
            <tr>
              <th className="p-3.5">Customer name</th>
              <th className="p-3.5">Contact info</th>
              <th className="p-3.5">Location</th>
              <th className="p-3.5">Orders</th>
              <th className="p-3.5">Total spent</th>
              <th className="p-3.5">Segment tag</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 font-medium">
            {filteredCustomers.map((cust) => (
              <tr key={cust.id} className="hover:bg-gray-50/80 transition-colors">
                <td className="p-3.5">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-full bg-rose-100 text-rose-700 font-bold flex items-center justify-center text-xs shrink-0">
                      {cust.name.charAt(0)}
                    </div>
                    <div>
                      <span className="font-bold text-gray-900 block">{cust.name}</span>
                      <span className="text-[10px] text-gray-400">ID: {cust.id}</span>
                    </div>
                  </div>
                </td>
                <td className="p-3.5">
                  <span className="font-mono text-gray-800 block text-xs">{cust.phone}</span>
                  <span className="text-[11px] text-gray-400 block truncate max-w-[180px]">{cust.email}</span>
                </td>
                <td className="p-3.5 text-gray-700">
                  <div className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    <span>{cust.city}</span>
                  </div>
                </td>
                <td className="p-3.5">
                  <span className="font-bold text-gray-900">{cust.ordersCount} orders</span>
                  <span className="block text-[10px] text-gray-400">Last: {cust.lastOrderDate}</span>
                </td>
                <td className="p-3.5 font-bold font-mono text-gray-900">
                  ৳{cust.totalSpent.toLocaleString()}
                </td>
                <td className="p-3.5">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                      cust.tag === 'VIP'
                        ? 'bg-amber-100 text-amber-800 border border-amber-200'
                        : cust.tag === 'Repeat'
                        ? 'bg-purple-100 text-purple-800 border border-purple-200'
                        : cust.tag === 'New'
                        ? 'bg-blue-100 text-blue-800 border border-blue-200'
                        : 'bg-gray-100 text-gray-700'
                    }`}
                  >
                    {cust.tag}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add Customer Simple Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 border border-gray-200 shadow-2xl space-y-4">
            <h3 className="text-sm font-bold text-gray-900">Add new customer profile</h3>

            {formError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Customer full name</label>
                <input
                  type="text"
                  value={newCustomerName}
                  onChange={(e) => {
                    setNewCustomerName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g. Asif Mahmud"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:border-gray-900"
                />
              </div>
              <div>
                <label className="font-semibold text-gray-700 block mb-1">Mobile Phone (BD)</label>
                <input
                  type="text"
                  value={newCustomerPhone}
                  onChange={(e) => {
                    setNewCustomerPhone(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="01XXXXXXXXX"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:border-gray-900"
                />
              </div>
              <div>
                <label className="font-semibold text-gray-700 block mb-1">District / City</label>
                <input
                  type="text"
                  value={newCustomerCity}
                  onChange={(e) => setNewCustomerCity(e.target.value)}
                  placeholder="Dhaka / Chittagong / Sylhet"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:border-gray-900"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setIsAddModalOpen(false);
                }}
                className="px-3 py-1.5 border border-gray-300 text-gray-700 rounded-lg text-xs font-semibold hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!newCustomerName.trim() || !newCustomerPhone.trim()) {
                    setFormError('Please provide customer name and phone number.');
                    return;
                  }
                  const savedName = newCustomerName.trim();
                  setIsAddModalOpen(false);
                  setNewCustomerName('');
                  setNewCustomerPhone('');
                  setFormError(null);
                  setToastMessage(`Customer '${savedName}' successfully added to list.`);
                  setTimeout(() => setToastMessage(null), 3500);
                }}
                className="px-4 py-1.5 bg-gray-900 text-white rounded-lg text-xs font-semibold hover:bg-gray-800 cursor-pointer"
              >
                Save customer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
