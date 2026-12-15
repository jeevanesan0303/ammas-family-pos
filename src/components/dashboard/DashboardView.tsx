import React, {
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  TrendingUp,
  ShoppingBag,
  Users,
  Package,
  Utensils,
  CheckCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getDashboardData } from '../../services/dashboardservice';
import { SalesOverviewChart } from './SalesOverviewChart';
const MenuItemImage: React.FC<{ image?: string | null; name: string }> = ({ image, name }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [image]);

  return image && !failed ? (
    <img src={image} alt={name} onError={() => setFailed(true)} className="w-7 h-7 rounded-lg object-cover shrink-0" />
  ) : (
    <span className="w-7 h-7 rounded-lg bg-[#F3E6D0] text-[#900910] flex items-center justify-center shrink-0">
      <Utensils className="w-4 h-4" />
    </span>
  );
};

export const DashboardView: React.FC = () => {
  const {
    orders,
    ordersLoading,
    products,
    customers,
    categories,
    offers,
    suppliers,
    inventoryItems,
    inventoryLoading,
    setActiveView,
    settings,
  } = useApp();

  // Calculate metrics from shared database-backed state.
  const dashboardData = useMemo(
    () => getDashboardData({ orders, customers, offers, products }),
    [orders, customers, offers, products],
  );

  const { metrics } = dashboardData;
  const salesChange = metrics.salesChangePercentage;

  const lowStockInventoryItems = inventoryItems.filter(
    (item) => item.status === 'Active' && item.stock <= item.lowStockAlert,
  );

  const formatMoney = (value: number) =>
    Number(value || 0).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const activeOffers = offers.filter(
    (offer) => offer.status?.trim().toLowerCase() === 'active',
  );

  return (
    <div className="p-6 space-y-6 bg-[#FAF7F2] min-h-screen">
      {/* 4 Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1: Today's Sales */}
        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-2xs hover:shadow-xs transition-all flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 shadow-3xs">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500 font-semibold truncate">Today's Sales</span>
              <span className={`text-xs font-bold flex items-center gap-0.5 ${salesChange < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                {salesChange >= 0 ? '↑' : '↓'}{' '}
                {Math.abs(salesChange).toFixed(1)}%
              </span>
            </div>
            <p className="text-lg font-black text-gray-900 mt-1 font-mono leading-none">
              {ordersLoading
                ? 'Loading...'
                : `${settings.currency} ${formatMoney(
                    metrics.todaySales,
                  )}`}
            </p>
            <p className="text-[10px] text-gray-400 mt-1.5 font-medium leading-none">vs yesterday</p>
          </div>
        </div>

        {/* Metric 2: Orders */}
        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-2xs hover:shadow-xs transition-all flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0 shadow-3xs">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500 font-semibold truncate">Orders</span>
             <span className="text-[10px] font-bold text-gray-500">
  Today
</span>
            </div>
            <p className="text-lg font-black text-gray-900 mt-1 font-mono leading-none">
                        {ordersLoading
            ? '...'
            : metrics.todayOrderCount}
            </p>
            <p className="text-[10px] text-gray-400 mt-1.5 font-medium leading-none">vs yesterday</p>
          </div>
        </div>

        {/* Metric 3: Customers */}
        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-2xs hover:shadow-xs transition-all flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 shadow-3xs">
            <Users className="w-6 h-6" />
          </div>
         <div className="flex-1 min-w-0">
  <div className="flex items-center justify-between">
    <span className="text-xs text-gray-500 font-semibold truncate">
      Customers
    </span>

    <span className="text-[10px] font-bold text-indigo-600">
      Live total
    </span>
  </div>

  <p className="text-lg font-black text-gray-900 mt-1 font-mono leading-none">
    {customers.length}
  </p>

  <p className="text-[10px] text-gray-400 mt-1.5 font-medium leading-none">
    +{metrics.newCustomerCount} new today
  </p>
</div>

        </div>

        {/* Metric 4: Total Menu Items */}
        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-2xs hover:shadow-xs transition-all flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 shadow-3xs">
            <Package className="w-6 h-6" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-500 font-semibold truncate">Total Menu Items</span>
              <span className="text-[10px] font-bold text-amber-600">
  Live total
</span>
            </div>
          <p className="text-lg font-black text-gray-900 mt-1 font-mono leading-none">
  {products.length}
</p>
           <p className="text-[10px] text-gray-400 mt-1.5 font-medium leading-none">
  {products.filter(product =>
    product.status === 'Active',
  ).length}{' '}
  active menu items
</p>
          </div>
        </div>
      </div>

      {/* Sales Chart & Recent Orders Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Sales Chart */}
       <SalesOverviewChart
  currency={settings.currency}
  refreshKey={orders}
/>

        {/* Low Stock Alerts List */}
        <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-extrabold text-sm text-gray-900 font-serif">Low Stock Alerts</h3>
            <button
              onClick={() => setActiveView('inventory')}
              className="text-xs font-bold text-[#900910] hover:underline"
            >
              Manage Stock
            </button>
          </div>

          <div className="space-y-2.5 overflow-y-auto max-h-56 pr-1">
           {inventoryLoading ? (
  <div className="py-8 text-center text-xs font-semibold text-gray-400">
    Loading inventory...
  </div>
) : lowStockInventoryItems.length > 0 ? (
  lowStockInventoryItems.map(item => (
                 <div
  key={item.id}
  onClick={() => setActiveView('inventory')}
  className="flex items-center justify-between p-2 rounded-xl hover:bg-amber-50/50 cursor-pointer transition-colors text-xs"
>
  <div className="flex items-center gap-2">
    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />

    <div>
      <p className="font-bold text-gray-950">
        {item.name}
      </p>

      <p className="text-[10px] text-gray-400">
        Alert Threshold: {item.lowStockAlert}{' '}
        {item.unit}
      </p>
    </div>
  </div>

  <span className="font-mono font-black text-red-600 bg-red-50 px-2 py-0.5 rounded border border-red-100">
    {item.stock} {item.unit}
  </span>
</div>
                ))
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center space-y-1.5 bg-emerald-50/30 rounded-2xl border border-dashed border-emerald-100 my-auto">
                <CheckCircle className="w-8 h-8 text-emerald-600 animate-bounce" />
                <p className="text-xs font-bold text-emerald-950">All Stock Levels Normal</p>
                <p className="text-[10px] text-emerald-800">All items are above safety thresholds.</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Grid of Management Modules matching bottom layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Column: Product & Category Summaries */}
        <div className="space-y-6">
          {/* Menu Management Summary */}
          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-xs text-gray-900">Menu Management</h4>
              <button
                onClick={() => setActiveView('products')}
                className="px-2.5 py-1 text-[10px] font-bold rounded-lg flex items-center gap-1 transition-opacity hover:opacity-90"
style={{
  backgroundColor: '#900910',
  color: '#ffffff',
  border: '1px solid #900910',
}}
              >
                 View Menu Items
              </button>
            </div>
            <div className="divide-y divide-gray-50 text-xs">
              {products.length === 0 && (
                <p className="py-5 text-center text-gray-400">No menu items added yet.</p>
              )}
              {products.slice(0, 4).map(p => (
                <div key={p.id} className="py-2 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MenuItemImage image={p.image} name={p.name} />
                    <div>
                      <p className="font-bold text-gray-800">{p.name}</p>
                      <p className="text-[10px] text-gray-400">{p.category}</p>
                    </div>
                  </div>
                  <span className="font-bold text-[#900910] font-mono">{settings.currency} {p.price.toFixed(2)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Category Management Summary */}
          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-xs text-gray-900">Category Management</h4>
              <button
                onClick={() => setActiveView('categories')}
                className="px-2.5 py-1 text-[10px] font-bold rounded-lg flex items-center gap-1 transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: '#900910',
                  color: '#ffffff',
                  border: '1px solid #900910',
                }}
              >
                View Categories
              </button>
            </div>
            <div className="divide-y divide-gray-50 text-xs">
              {categories.length === 0 && (
                <p className="py-5 text-center text-gray-400">No menu categories added yet.</p>
              )}
              {categories.slice(0, 4).map(c => (
                <div key={c.id} className="py-2 flex items-center justify-between">
                  <span className="font-bold text-gray-800">{c.name}</span>
                  <span className="text-[10px] text-gray-500">{c.description}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Offers & Supplier Summaries */}
        <div className="space-y-6">
          {/* Offers Summary */}
          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-xs text-gray-900">Offers Management</h4>
              <button
                onClick={() => setActiveView('offers')}
                className="px-2.5 py-1 text-[10px] font-bold rounded-lg flex items-center gap-1 transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: '#900910',
                  color: '#ffffff',
                  border: '1px solid #900910',
                }}
              >
                 View Offers
              </button>
            </div>
            <div className="divide-y divide-gray-50 text-xs">
              {activeOffers.length === 0 && (
                <p className="py-5 text-center text-gray-400">No active offers.</p>
              )}
              {activeOffers.slice(0, 3).map(o => (
                <div key={o.id} className="py-2 flex items-center justify-between">
                  <div>
                    <p className="font-bold text-gray-800">{o.name}</p>
                    <p className="text-[10px] text-emerald-600 font-semibold">
  {o.type === 'Percentage'
    ? `${o.discount}% Discount`
    : `${settings.currency} ${o.discount.toFixed(
        2,
      )} Discount`}
</p>
                  </div>
                  <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-full">Active</span>
                </div>
              ))}
            </div>
          </div>

          {/* Supplier Summary */}
          <div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-xs text-gray-900">Supplier Management</h4>
              <button
                onClick={() => setActiveView('suppliers')}
                className="px-2.5 py-1 text-[10px] font-bold rounded-lg flex items-center gap-1 transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: '#900910',
                  color: '#ffffff',
                  border: '1px solid #900910',
                }}
              >
                 View Suppliers
              </button>
            </div>
            <div className="divide-y divide-gray-50 text-xs">
              {suppliers.length === 0 && (
                <p className="py-5 text-center text-gray-400">No suppliers added yet.</p>
              )}
              {suppliers.slice(0, 3).map(s => (
                <div key={s.id} className="py-2 flex items-center justify-between">
                  <div>
                    <p className="font-bold text-gray-800">{s.companyName}</p>
                    <p className="text-[10px] text-gray-400">{s.phone}</p>
                  </div>
                  <span className="text-gray-600 font-medium">{s.products}</span>
                </div>
              ))}
            </div>
          </div>

         {/* Low Stock Alerts Summary */}
<div className="bg-white rounded-2xl p-4 border border-gray-100 shadow-2xs space-y-3">
  <div className="flex items-center justify-between">
    <div className="flex items-center gap-1.5">
      <span
        className={`w-2 h-2 rounded-full ${
          lowStockInventoryItems.length > 0
            ? 'bg-red-600 animate-pulse'
            : 'bg-emerald-500'
        }`}
      />

      <h4 className="font-bold text-xs text-gray-900">
        Low Stock Alerts
      </h4>
    </div>

    <button
      type="button"
      onClick={() =>
        setActiveView('inventory')
      }
      className="px-2.5 py-1 text-[10px] font-bold rounded-lg flex items-center gap-1 transition-opacity hover:opacity-90"
      style={{
        backgroundColor: '#f87171',
        color: '#7f1d1d',
        border: '1px solid #ef4444',
      }}
    >
      Manage Stock
    </button>
  </div>

  <div className="divide-y divide-gray-50 text-xs">
    {inventoryLoading ? (
      <div className="py-6 text-center text-gray-400 font-medium">
        Loading inventory alerts...
      </div>
    ) : lowStockInventoryItems.length > 0 ? (
      lowStockInventoryItems.map(item => (
        <div
          key={item.id}
          onClick={() =>
            setActiveView('inventory')
          }
          className="py-2 flex items-center justify-between gap-3 cursor-pointer hover:bg-red-50/50 rounded-xl px-2 transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <Package className="w-4 h-4" />
            </div>

            <div className="min-w-0">
              <p className="font-bold text-gray-800 truncate">
                {item.name}
              </p>

              <p className="text-[10px] text-red-600">
                {item.name} stock is below the alert
                quantity.
              </p>

              <p className="text-[10px] text-gray-400">
                Current:{' '}
                <span className="text-red-600 font-bold font-mono">
                  {item.stock} {item.unit}
                </span>

                {' / '}

                Alert:{' '}
                <span className="font-bold font-mono">
                  {item.lowStockAlert}{' '}
                  {item.unit}
                </span>
              </p>
            </div>
          </div>

          <span className="px-2 py-0.5 bg-red-100 text-red-800 text-[10px] font-bold rounded-full shrink-0">
            Low Stock
          </span>
        </div>
      ))
    ) : (
      <div className="py-6 text-center text-gray-400 font-medium">
        <CheckCircle className="w-7 h-7 text-emerald-500 mx-auto mb-2" />

        <p className="text-emerald-700 font-bold">
          All stock levels are safe
        </p>

        <p className="text-[10px] text-gray-400 mt-1">
          No item is below its alert quantity.
        </p>
      </div>
    )}
  </div>
</div>
        </div>
      </div>
    </div>
  );
};
