import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  Employee,
  Customer,
  Category,
  Product,
  ComboOffer,
  Offer,
  Supplier,
  Expense,
  Order,
  OrderItem,
  OrderType,
  PaymentMethod,
  StoreSettings,
  NotificationItem,
  ActiveView,
  SalaryRecord,
  HeldOrder,
  InventoryItem,
  InventoryMovement,
  InventoryMovementType,
  CreateInventoryItemInput,
  UpdateInventoryItemInput,
  OrderPaymentStatus,
  OrderStatus,
  SupplierPaymentType,
  CreateSupplierInput,
  UpdateSupplierInput,
  CreateEmployeeInput,
  CreateEmployeeResult,
  UpdateEmployeeInput,
  UpdateEmployeeResult,
  CreateSalaryInput,
  UpdateSalaryInput,
  CreateExpenseInput,
  UpdateExpenseInput,
  UpdateOrderInput,
  } from '../types';
import {
  INITIAL_EMPLOYEES, INITIAL_CUSTOMERS, INITIAL_PRODUCTS,
  INITIAL_COMBOS, INITIAL_OFFERS, INITIAL_SUPPLIERS, INITIAL_EXPENSES,
  INITIAL_ORDERS, DEFAULT_SETTINGS, INITIAL_NOTIFICATIONS, INITIAL_SALARIES
} from '../data/mockData';
import { apiAsync, generateLocalId, readLocal, writeLocal } from '../lib/localStore';
import { categoryService } from '../services/categoryService';
import { productService } from '../services/productService';
import { customerService } from '../services/customerService';
import { getOffers, createOffer, updateOfferById, deleteOfferById } from '../services/offerService';
import { getCombos, createCombo, updateComboById, deleteComboById } from '../services/comboservice';
import {
  createOrder,
  buildBillingOrder,
  getOrders,
  updateOrder as updateOrderLocally,
  updateOrderStatus as updateOrderStatusLocally,
  updateOrderPaymentStatus as updateOrderPaymentStatusLocally,
  deactivateOrder as deactivateOrderLocally,
  restoreOrder as restoreOrderLocally,
  permanentlyDeleteOrder as permanentlyDeleteOrderLocally,
} from '../services/orderService';
// import { OrderPaymentStatus, OrderStatus } from '../types';
import { employeeService } from '../services/employeeService';
import { salaryService } from '../services/salaryService';
import { expenseService } from '../services/expenseService';
import { settingsService } from '../services/settingsService';
import { authService } from '../services/authService';
import { getBillingCache, saveBillingCache, clearBillingCache } from '../offline/billingCache';
import { checkNetworkConnection, getNetworkState, startNetworkMonitor, stopNetworkMonitor, subscribeNetwork } from '../offline/networkMonitor';
import { saveOfflineOrder } from '../offline/offlineOrders';
import { startSyncEngine, stopSyncEngine, syncNow, subscribeSyncStatus } from '../offline/syncEngine';
import { requestPersistentStorage } from '../offline/database';
import type { OfflineCashier } from '../offline/types';
import { readLocalAsync } from '../lib/localStore';

const OFFLINE_ENABLED = import.meta.env.VITE_OFFLINE_BILLING === '1';

const mapSupplier = (row: any): Supplier => ({
  id: row.id,
  companyName: row.company_name,
  owner: row.owner,
  phone: row.phone,
  email: row.email,
  address: row.address,
  products: row.products,
  quantitySupplied:
    row.quantity_supplied || '',
  buyingPrice: Number(row.buying_price),
  // balance: Number(row.balance),
  // logo: row.logo || '',
  paymentType:
    row.payment_type as SupplierPaymentType,
  // status: row.status,
  createdAt: row.created_at,
  updatedAt: row.updated_at
});

const mapInventoryItem = (
  row: any
): InventoryItem => ({
  id: row.id,
  name: row.name,
  category: row.category,
  stock: Number(row.stock),
  lowStockAlert: Number(row.low_stock_alert),
  unit: row.unit,
  sku: row.sku || undefined,
  price: Number(row.price),
  status: row.status,
  createdAt: row.created_at,
  updatedAt: row.updated_at
});

const mapInventoryMovement = (
  row: any
): InventoryMovement => ({
  id: row.id,
  inventoryItemId:
    row.inventory_item_id || undefined,
  itemName: row.item_name,
  movementType: row.movement_type,
  quantity: Number(row.quantity),
  previousStock: Number(row.previous_stock),
  newStock: Number(row.new_stock),
  reason: row.reason || undefined,
  performedBy: row.performed_by || undefined,
  performedByName: row.performed_by_name,
  createdAt: row.created_at
});

interface AppContextType {
  currentUser: Employee | null;
  offlineMode: boolean;
  offlineReady: boolean;
  pendingBills: number;
  setCurrentUser: (user: Employee | null) => void;
  activeView: ActiveView;
  setActiveView: (view: ActiveView) => void;

  // Cart / POS State
  cart: OrderItem[];
  cartOrderType: OrderType;
  setCartOrderType: (type: OrderType) => void;
  cartDiscount: number;
  setCartDiscount: (discount: number) => void;
  selectedCustomer: Customer | null;
  setSelectedCustomer: (customer: Customer | null) => void;
  addToCart: (product: Product) => void;
  addComboToCart: (combo: ComboOffer) => void;
  updateCartQuantity: (productId: string, quantity: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;

  // Active Receipt Modal
  activeReceiptOrder: Order | null;
  setActiveReceiptOrder: (order: Order | null) => void;

  // Payment Modal
  isPaymentModalOpen: boolean;
  setIsPaymentModalOpen: (open: boolean) => void;
  processPayment: (
    method: PaymentMethod,
    notes?: string
  ) => Promise<void>;

  // PIN Login Modal
  isPinModalOpen: boolean;
  setIsPinModalOpen: (open: boolean) => void;
  loginWithPin: (pin: string, employeeId?: string) => boolean;

  // Hold / Resume Orders
  heldOrders: HeldOrder[];
  holdCurrentCart: (notes?: string) => void;
  resumeHeldOrder: (id: string) => void;
  deleteHeldOrder: (id: string) => void;

  // Global Search
  isSearchOpen: boolean;
  setIsSearchOpen: (open: boolean) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;

  // Data Collections
  products: Product[];
  categories: Category[];
  orders: Order[];
  ordersLoading: boolean;
  customers: Customer[];
  offers: Offer[];
  combos: ComboOffer[];
  suppliers: Supplier[];
  employees: Employee[];
  expenses: Expense[];
  settings: StoreSettings;
  notifications: NotificationItem[];

  refreshOrders: () => Promise<void>;
  updateOrder: (id: string, updates: UpdateOrderInput) => Promise<void>;
  updateOrderStatus: (id: string, status: OrderStatus) => Promise<void>;
  updateOrderPaymentStatus: (id: string, status: OrderPaymentStatus) => Promise<void>;
  deactivateOrder: (id: string) => Promise<void>;
  restoreOrder: (id: string) => Promise<void>;
  permanentlyDeleteOrder: (id: string) => Promise<void>;

  // CRUD Actions
  addProduct: (
    product: Omit<Product, 'id'>
  ) => Promise<void>;

  updateProduct: (
    id: string,
    product: Partial<Product>
  ) => Promise<void>;

  deleteProduct: (
    id: string
  ) => Promise<void>;

  refreshProducts: () => Promise<void>;

  addCategory: (
    category: Omit<
      Category,
      'id' | 'productsCount'
    >
  ) => Promise<void>;

  updateCategory: (
    id: string,
    category: Partial<Category>
  ) => Promise<void>;

  deleteCategory: (
    id: string
  ) => Promise<void>;

  refreshCategories: () => Promise<void>;

  addCustomer: (
    customer: Omit<
      Customer,
      'id'
      | 'totalOrders'
      | 'totalSpent'
      | 'walletBalance'
      | 'createdAt'
      | 'updatedAt'
    >
  ) => Promise<void>;

  updateCustomer: (
    id: string,
    customer: Partial<Customer>
  ) => Promise<void>;

  deleteCustomer: (
    id: string
  ) => Promise<void>;

  refreshCustomers: () => Promise<void>;

  addOffer: (offer: Omit<Offer, 'id'>) => Promise<Offer>;
  updateOffer: (
    id: string,
    offer: Partial<Omit<Offer, 'id'>>
  ) => Promise<Offer>;
  deleteOffer: (id: string) => Promise<void>;

  addCombo: (combo: Omit<ComboOffer, 'id'>) => Promise<ComboOffer>;
  updateCombo: (id: string, combo: Partial<Omit<ComboOffer, 'id'>>) => Promise<ComboOffer>;
  deleteCombo: (id: string) => Promise<void>;

  suppliersLoading: boolean;

  refreshSuppliers: () => Promise<void>;

  addSupplier: (
    supplier: CreateSupplierInput
  ) => Promise<void>;

  updateSupplier: (
    id: string,
    supplier: UpdateSupplierInput
  ) => Promise<void>;

  deleteSupplier: (
    id: string
  ) => Promise<void>;

  employeesLoading: boolean;
  refreshEmployees: () => Promise<void>;
  addEmployee: (
    employee: CreateEmployeeInput,
  ) => Promise<CreateEmployeeResult>;

  updateEmployee: (
  id: string,
  employee: UpdateEmployeeInput,
) => Promise<UpdateEmployeeResult>;

deleteEmployee: (id: string) => Promise<void>;

setEmployeeStatus: (
  id: string,
  status: Employee['status'],
) => Promise<void>;

    salaries: SalaryRecord[];
    salariesLoading: boolean;

    refreshSalaries: () => Promise<void>;

    addSalary: (
      salary: CreateSalaryInput,
    ) => Promise<SalaryRecord>;
    updateSalary: (
  id: string,
  salary: UpdateSalaryInput,
) => Promise<SalaryRecord>;

    deleteSalary: (
      id: string,
    ) => Promise<void>;
  cashierPermissions: { [key: string]: boolean };
  updateCashierPermissions: (perms: { [key: string]: boolean }) => void;

  expensesLoading: boolean;

    refreshExpenses: () => Promise<void>;

    addExpense: (
      expense: CreateExpenseInput,
    ) => Promise<Expense>;

    updateExpense: (
      id: string,
      expense: UpdateExpenseInput,
    ) => Promise<Expense>;

    deleteExpense: (
      id: string,
    ) => Promise<void>;

  settingsLoading: boolean;

refreshSettings: () => Promise<void>;

updateSettings: (
  newSettings: StoreSettings,
) => Promise<StoreSettings>;

changeAdminPassword: (input: {
  currentPassword: string;
  newPassword: string;
}) => Promise<void>;

changeAdminEmail: (
  newEmail: string,
) => Promise<void>;

updateEmployeePermissions: (
  employeeId: string,
  permissions: string[],
) => Promise<Employee>;

  authLoading: boolean;

  loginWithCredentials: (
    email: string,
    password: string
  ) => Promise<{
    success: boolean;
    message?: string;
  }>;

  logout: () => Promise<void>;
  requestPasswordReset: (
    email: string
  ) => Promise<{
    success: boolean;
    message: string;
  }>;
  getProductPrice: (product: Product) => number;
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;
  clearNotifications: () => void;

  // Separate Inventory
  inventoryItems: InventoryItem[];
  inventoryMovements: InventoryMovement[];
  inventoryLoading: boolean;

  refreshInventory: () => Promise<void>;

  addInventoryItem: (
    item: CreateInventoryItemInput
  ) => Promise<void>;

  updateInventoryItem: (
    id: string,
    item: UpdateInventoryItemInput
  ) => Promise<void>;

  deleteInventoryItem: (
    id: string
  ) => Promise<void>;

  adjustInventoryStock: (
    inventoryItemId: string,
    movementType: InventoryMovementType,
    quantity: number,
    reason?: string
  ) => Promise<void>;

}
const requestPasswordReset = async (
  email: string
): Promise<{
  success: boolean;
  message: string;
}> => {
  const cleanEmail = email.trim().toLowerCase();

  if (!cleanEmail) {
    return {
      success: false,
      message: 'Please enter your email address.'
    };
  }

  return {
    success: true,
    message:
      'If this email is registered, a password-reset link has been sent.'
  };
};
// Migrate legacy branding without resetting other restaurant settings.
const migrateRestaurantSettings = (
  stored: Partial<StoreSettings> | null,
): StoreSettings => {
  const migrated: StoreSettings = {
    ...DEFAULT_SETTINGS,
    ...stored,
  };

  const oldRestaurantNames = [
    'Kaanthaaram TEA',
    'Ã Â®â€¢Ã Â®Â¾Ã Â®Â¨Ã Â¯ÂÃ Â®Â¤Ã Â®Â¾Ã Â®Â°Ã Â®Â®Ã Â¯Â TEA',
    'ÃƒÂ Ã‚Â®Ã¢â‚¬Â¢ÃƒÂ Ã‚Â®Ã‚Â¾ÃƒÂ Ã‚Â®Ã‚Â¨ÃƒÂ Ã‚Â¯ÃƒÂ Ã‚Â®Ã‚Â¤ÃƒÂ Ã‚Â®Ã‚Â¾ÃƒÂ Ã‚Â®Ã‚Â°ÃƒÂ Ã‚Â®Ã‚Â®ÃƒÂ Ã‚Â¯ TEA',
    'Amma Family Resturant',
  ];

  if (!migrated.storeName || oldRestaurantNames.includes(migrated.storeName)) {
    migrated.storeName = DEFAULT_SETTINGS.storeName;
  }

  if (!migrated.receiptHeaderTitle || oldRestaurantNames.includes(migrated.receiptHeaderTitle)) {
    migrated.receiptHeaderTitle = DEFAULT_SETTINGS.receiptHeaderTitle;
  }

  if (!migrated.logo || migrated.logo.includes('photo-1576092768241-dec231879fc3')) {
    migrated.logo = DEFAULT_SETTINGS.logo;
  }

  if (migrated.banner?.includes('photo-1597481499750-3e6b22637e12')) {
    migrated.banner = DEFAULT_SETTINGS.banner;
  }

  if (migrated.address === '123, Tea Garden Road, Mulannar, Sri Lanka') {
    migrated.address = DEFAULT_SETTINGS.address;
  }

  if (migrated.phone === '+94 9876543210') {
    migrated.phone = DEFAULT_SETTINGS.phone;
  }

  if (migrated.email === 'info@ammafamilyresturant.com') {
    migrated.email = DEFAULT_SETTINGS.email;
  }

  if (!migrated.receiptHeaderTagline || migrated.receiptHeaderTagline === 'Pure Spiced Cardamom Chai') {
    migrated.receiptHeaderTagline = DEFAULT_SETTINGS.receiptHeaderTagline;
  }

  if (!migrated.receiptFooter || migrated.receiptFooter === 'Thank You! Visit Again') {
    migrated.receiptFooter = DEFAULT_SETTINGS.receiptFooter;
  }

  return migrated;
};

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Persistence helpers
  const getStored = <T,>(key: string, fallback: T): T => {
    try {
      const saved = localStorage.getItem(`amma_family_pos_${key}`);
      return saved ? JSON.parse(saved) : fallback;
    } catch {
      return fallback;
    }
  };

  const setStored = (key: string, value: any) => {
    try {
      localStorage.setItem(`amma_family_pos_${key}`, JSON.stringify(value));
    } catch (e) {
      console.error(e);
    }
  };

  // State
  const [network, setNetwork] = useState(getNetworkState);
  const [offlineReady, setOfflineReady] = useState(false);
  const [pendingBills, setPendingBills] = useState(0);
  const offlineMode = OFFLINE_ENABLED && network.status !== 'online';
  const paymentLock = React.useRef(false);
  useEffect(() => {
    if (!OFFLINE_ENABLED) return;
    const unsubscribe = subscribeNetwork(setNetwork);
    startNetworkMonitor();
    return () => { unsubscribe(); stopNetworkMonitor(); };
  }, []);
  const [currentUser, setCurrentUser] =
    useState<Employee | null>(null);

  const [authLoading, setAuthLoading] =
    useState<boolean>(true);
  const [activeView, setActiveView] = useState<ActiveView>(() => {
    const user = getStored<Employee | null>('user', null);
    return user?.role === 'Admin' ? 'dashboard' : 'pos';
  });
  
  const [
  settingsLoading,
  setSettingsLoading,
] = useState<boolean>(false);


  const [products, setProducts] = useState<Product[]>([]);
  const [inventoryItems, setInventoryItems] =
    useState<InventoryItem[]>([]);

  const [
    inventoryMovements,
    setInventoryMovements
  ] = useState<InventoryMovement[]>([]);

  const [inventoryLoading, setInventoryLoading] =
    useState<boolean>(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] =
    useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [offersLoading, setOffersLoading] = useState(false);
  const [combos, setCombos] = useState<ComboOffer[]>([]);
  const [suppliers, setSuppliers] =
    useState<Supplier[]>([]);

  const [
    suppliersLoading,
    setSuppliersLoading
  ] = useState<boolean>(false);

  const [employees, setEmployees] =
  useState<Employee[]>([]);

const [employeesLoading, setEmployeesLoading] =
  useState<boolean>(false);
  const [expenses, setExpenses] =
      useState<Expense[]>([]);

    const [
      expensesLoading,
      setExpensesLoading,
    ] = useState<boolean>(false);
  const [salaries, setSalaries] =
  useState<SalaryRecord[]>([]);

const [
  salariesLoading,
  setSalariesLoading,
] = useState<boolean>(false);
  const [settings, setSettings] = useState<StoreSettings>(() => {
    const stored = getStored<StoreSettings | null>('settings', null);
    return migrateRestaurantSettings(stored);
  });
  const [notifications, setNotifications] = useState<NotificationItem[]>(() => []);
  const [cashierPermissions, setCashierPermissions] = useState<{ [key: string]: boolean }>(() => {
    const saved = localStorage.getItem('amma_family_pos_cashier_permissions');
    if (saved) {
      try { return JSON.parse(saved); } catch (e) { }
    }
    return {
      pos: true,
      discounts: false,
      holdBills: true,
      products: true,
      customers: true,
      offers: true,
      inventory: false,
      receipts: true,
      reports: false,
      suppliers: false,
      expenses: false
    };
  });

  // Cart
  const [cart, setCart] = useState<OrderItem[]>([]);
  const [cartOrderType, setCartOrderType] = useState<OrderType>('Takeaway');
  const [cartDiscount, setCartDiscount] = useState<number>(0.00);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);

  // Modals
  const [activeReceiptOrder, setActiveReceiptOrder] = useState<Order | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [heldOrders, setHeldOrders] = useState<HeldOrder[]>(() => []);

  const refreshCategories = async (): Promise<void> => {
    try {
      const loadedCategories =
        await categoryService.getAll();

      setCategories(loadedCategories);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to load categories.';

      console.error(
        'Category loading error:',
        message
      );

      throw new Error(message);
    }
  };

  useEffect(() => {
    if (currentUser && !offlineMode) {
      void refreshCategories().catch(
        (error) => {
          console.error(error);
        }
      );
    } else {
      setCategories([]);
    }
  }, [currentUser?.id, offlineMode]);


  const refreshProducts =
    async (): Promise<void> => {
      try {
        const loadedProducts =
          await productService.getAll();

        setProducts(loadedProducts);
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Unable to load products.';

        console.error(
          'Product loading error:',
          message
        );

        throw new Error(message);
      }
    };
  useEffect(() => {
    if (currentUser && !offlineMode) {
      void refreshProducts().catch(
        (error) => {
          console.error(error);
        }
      );
    } else {
      setProducts([]);
    }
  }, [currentUser?.id, offlineMode]);

  const refreshCustomers =
    async (): Promise<void> => {
      try {
        const loadedCustomers =
          await customerService.getAll();

        setCustomers(loadedCustomers);
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Unable to load Customers.';

        console.error(
          'Customer loading error:',
          message
        );

        throw new Error(message);
      }
    };
  useEffect(() => {
    if (currentUser && !offlineMode) {
      void refreshCustomers().catch(
        (error) => {
          console.error(error);
        }
      );
    } else {
      setCustomers([]);
    }
  }, [currentUser?.id, offlineMode]);

  const refreshEmployees =
  async (): Promise<void> => {
    setEmployeesLoading(true);

    try {
      const loadedEmployees =
        await employeeService.getAll();

      setEmployees(loadedEmployees);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to load staff members.';

      console.error(
        'Employee loading error:',
        message,
      );

      throw new Error(message);
    } finally {
      setEmployeesLoading(false);
    }
  };
useEffect(() => {
  if (authLoading || offlineMode) return;

  if (!currentUser) {
    setEmployees([]);
    setEmployeesLoading(false);
    return;
  }

  void refreshEmployees().catch((error) => {
    console.error('Employee loading failed:', error);
  });
}, [
  authLoading,
  currentUser?.id,
  currentUser?.role, offlineMode
]);
  // Persist whenever state changes

  // useEffect(() => setStored('products', products), [products]);
  // useEffect(() => setStored('categories', categories), [categories]);
  // useEffect(() => setStored('orders', orders), [orders]);
  // useEffect(() => setStored('customers', customers), [customers]);
  // useEffect(() => setStored('offers', offers), [offers]);
  // Combo deals are saved locally.

  // useEffect(() => setStored('employees', employees), [employees]);
  // useEffect(() => setStored('expenses', expenses), [expenses]);
  // useEffect(() => setStored('salaries', salaries), [salaries]);
  useEffect(() => {
    localStorage.setItem('amma_family_pos_cashier_permissions', JSON.stringify(cashierPermissions));
  }, [cashierPermissions]);
  // useEffect(() => setStored('settings', settings), [settings]);
  useEffect(() => {
    if (!currentUser || offlineMode) return;
    const controller = new AbortController();
    void Promise.all([
      readLocalAsync<HeldOrder[]>('held_orders', [], controller.signal),
      readLocalAsync<NotificationItem[]>('notifications', [], controller.signal),
    ]).then(([held, notices]) => {
      if (controller.signal.aborted) return;
      setHeldOrders(held);
      setNotifications(notices);
    }).catch(error => {
      if (!controller.signal.aborted) console.error(error);
    });
    return () => controller.abort();
  }, [currentUser?.id, offlineMode]);

  // Restore the server-side session without blocking the browser.
  useEffect(() => {
    const controller = new AbortController();

    const restoreSession = async (): Promise<void> => {
      try {
        const savedUser = await apiAsync<Employee | null>(
          'auth/me',
          'GET',
          undefined,
          controller.signal
        );

        if (controller.signal.aborted) return;

        setCurrentUser(savedUser);
        if (savedUser) {
          setActiveView(savedUser.role === 'Admin' ? 'dashboard' : 'pos');
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error('Session verification failed:', error);
        setCurrentUser(null);
      } finally {
        if (!controller.signal.aborted) {
          setAuthLoading(false);
        }
      }
    };

    void restoreSession();
    return () => controller.abort();
  }, []);

  // Cache only complete, successfully fetched billing data for the signed-in cashier.
  useEffect(() => {
    if (!OFFLINE_ENABLED || !currentUser) { setOfflineReady(false); return; }
    let cancelled = false;
    const user = currentUser;
    const hydrate = async () => {
      try {
        if (offlineMode) {
          const cache = await getBillingCache(user.id);
          if (cancelled) return;
          setOfflineReady(Boolean(cache));
          if (!cache) return;
          setProducts(cache.products); setCategories(cache.categories);
          setCustomers(cache.customers); setOffers(cache.offers);
          setCombos(cache.combos); setSettings(cache.settings);
          setActiveView('pos'); setIsSearchOpen(false); setIsPinModalOpen(false);
          return;
        }
        const verified = await apiAsync<Employee | null>('auth/me');
        if (!verified || verified.id !== user.id) { if (!cancelled) setOfflineReady(false); return; }
        const cashier: OfflineCashier = {
          id: verified.id, name: verified.name, role: verified.role,
          permissions: verified.permissions || [], verifiedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        };
        if (cashier.role !== 'Admin' && !cashier.permissions.includes('pos')) return;
        const [products, categories, customers, offers, combos, settings] = await Promise.all([
          readLocalAsync<Product[]>('products', []), readLocalAsync<Category[]>('categories', []),
          readLocalAsync<Customer[]>('customers', []), readLocalAsync<Offer[]>('offers', []),
          readLocalAsync<ComboOffer[]>('combos', []), settingsService.get(),
        ]);
        if (cancelled) return;
        await saveBillingCache({ products, categories, customers, offers, combos, settings: migrateRestaurantSettings(settings), cashier });
        if (!cancelled) setOfflineReady(true);
        void requestPersistentStorage();
      } catch (error) { console.error('Billing cache:', error); if (!cancelled) setOfflineReady(false); }
    };
    void hydrate();
    return () => { cancelled = true; };
  }, [currentUser?.id, offlineMode]);

  useEffect(() => {
    if (!OFFLINE_ENABLED || !currentUser) return;
    const id = currentUser.id;
    void startSyncEngine(id).catch(console.error);
    const unsubscribe = subscribeSyncStatus(summary => {
      setPendingBills(summary.pending + summary.syncing + summary.failed + summary.conflicts + summary.authenticationRequired);
    });
    return () => { unsubscribe(); stopSyncEngine(); };
  }, [currentUser?.id]);

  // Cart actions
  const addToCart = (product: Product) => {
    const finalPrice = getProductPrice(product);
    setCart(prev => {
      const existingIndex = prev.findIndex(item => item.product.id === product.id);
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + 1
        };
        return updated;
      }
      return [...prev, { product, quantity: 1, price: finalPrice }];
    });
  };


  const addComboToCart = (combo: ComboOffer) => {
    const items = combo.productItems ?? [];
    if (!items.length) {
      alert('This combo has no products. Edit the combo and select products first.');
      return;
    }

    const resolved = items.map(item => ({
      ...item,
      product: products.find(product => product.id === item.productId),
    }));

    if (resolved.some(item => !item.product)) {
      alert('One or more products in this combo are no longer available.');
      return;
    }

    const regularTotal = resolved.reduce((sum, item) => {
      const product = item.product as Product;
      return sum + getProductPrice(product) * Math.max(1, Number(item.quantity) || 1);
    }, 0);

    const comboPrice = Math.max(0, Number(combo.price) || 0);
    const comboSaving = Math.max(0, regularTotal - comboPrice);

    setCart(previous => {
      const next = [...previous];
      resolved.forEach(item => {
        const product = item.product as Product;
        const quantity = Math.max(1, Number(item.quantity) || 1);
        const finalPrice = getProductPrice(product);
        const index = next.findIndex(cartItem => cartItem.product.id === product.id);
        if (index >= 0) {
          next[index] = { ...next[index], quantity: next[index].quantity + quantity };
        } else {
          next.push({ product, quantity, price: finalPrice });
        }
      });
      return next;
    });

    if (comboSaving > 0) {
      setCartDiscount(previous => Math.round((previous + comboSaving) * 100) / 100);
    }
  };

  const updateCartQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(productId);
      return;
    }
    setCart(prev => prev.map(item => item.product.id === productId ? { ...item, quantity } : item));
  };

  const removeFromCart = (productId: string) => {
    setCart(prev => prev.filter(item => item.product.id !== productId));
  };

  const clearCart = () => {
    setCart([]);
    setCartDiscount(0.00);
    setSelectedCustomer(null);
  };

  // Process payment and save the order items locally.
  const processPayment = async (
    paymentMethod: PaymentMethod,
    notes?: string
  ): Promise<void> => {
    if (cart.length === 0) {
      alert('The cart is empty.');
      return;
    }

    if (paymentLock.current) return;
    paymentLock.current = true;
    try {
      const input = {
          customerId: selectedCustomer?.id,
          customerName: selectedCustomer?.name ?? 'Walk-in Customer',
          customerPhone: selectedCustomer?.mobile ?? '',
          items: cart,
          discount: Math.round(Number(cartDiscount || 0) * 100) / 100,
          taxPercentage: 0,
          orderType: cartOrderType,
          paymentMethod,
          paymentStatus: 'Paid' as const,
          notes,
      };
      let savedOrder: Order;
      if (OFFLINE_ENABLED && paymentMethod === 'Cash') {
        if (!currentUser) throw new Error('Sign in required.');
        const cache = await getBillingCache(currentUser.id);
        if (!cache) throw new Error('Billing authorization or cache is unavailable. Reconnect and sign in.');
        savedOrder = buildBillingOrder(input, currentUser.name);
        await saveOfflineOrder(savedOrder, cache.cashier);
        setPendingBills(previous => previous + 1);
        void syncNow().catch(console.error);
      } else {
        if (OFFLINE_ENABLED && (await checkNetworkConnection()).status !== 'online') {
          throw new Error('Only cash payments are available offline.');
        }
        savedOrder = await createOrder(input, products);
      }

      setOrders(previous => [savedOrder, ...previous]);
      setActiveReceiptOrder(savedOrder);
      setIsPaymentModalOpen(false);
      clearCart();
    } catch (error) {
      console.error('Payment/order save failed:', error);
      throw error;
    } finally { paymentLock.current = false; }
  };

  // Secure asynchronous authentication.
  const loginWithCredentials = async (
    email: string,
    password: string
  ): Promise<{ success: boolean; message?: string }> => {
    try {
      const user = await apiAsync<Employee>('auth/login', 'POST', {
        email: email.trim(),
        password,
      });

      if (!user?.id) {
        throw new Error('Invalid authentication response.');
      }

      setCurrentUser(user);
      setActiveView(user.role === 'Admin' ? 'dashboard' : 'pos');
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error
          ? error.message
          : 'Login failed. Please try again.',
      };
    }
  };

  // Staff PIN switching requires server-side authorization.
  const loginWithPin = (_pin: string, _employeeId?: string): boolean => false;

  // Clear session-specific state only after server logout succeeds.
  const logout = async (): Promise<void> => {
    await apiAsync('auth/logout', 'POST', {});
    stopSyncEngine();
    if (currentUser && OFFLINE_ENABLED) await clearBillingCache(currentUser.id);

    setCurrentUser(null);
    setActiveView('pos');
    setCart([]);
    setCartOrderType('Takeaway');
    setCartDiscount(0);
    setSelectedCustomer(null);
    setHeldOrders([]);
    setNotifications([]);
    setActiveReceiptOrder(null);
    setIsPaymentModalOpen(false);
    setIsPinModalOpen(false);
    setIsSearchOpen(false);
    setSearchQuery('');
  };

  const holdCurrentCart = (notes?: string) => {
    if (offlineMode) { alert('Held bills require an online connection.'); return; }
    if (cart.length === 0) return;
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    const newHeldOrder: HeldOrder = {
      id: `HOLD-${Date.now()}`,
      customer: selectedCustomer,
      items: [...cart],
      discount: cartDiscount,
      orderType: cartOrderType,
      time: timeStr,
      date: dateStr,
      notes: notes || `Held Order #${heldOrders.length + 1}`
    };
    const next = [newHeldOrder, ...heldOrders]; writeLocal('held_orders', next); setHeldOrders(next);
    clearCart();
  };

  const resumeHeldOrder = (id: string) => {
    if (offlineMode) { alert('Held bills require an online connection.'); return; }
    const found = heldOrders.find(h => h.id === id);
    if (!found) return;

    setCart(found.items);
    setSelectedCustomer(found.customer);
    setCartDiscount(found.discount);
    setCartOrderType(found.orderType);

    const next = heldOrders.filter(h => h.id !== id); writeLocal('held_orders', next); setHeldOrders(next);
  };

  const deleteHeldOrder = (id: string) => {
    if (offlineMode) { alert('Held bills require an online connection.'); return; }
    const next = heldOrders.filter(h => h.id !== id); writeLocal('held_orders', next); setHeldOrders(next);
  };

  const getProductPrice = (product: Product): number => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    /**
     * Supports both date formats:
     * YYYY-MM-DD date format
     * DD-MM-YYYY Ã¢â‚¬â€ existing frontend format
     */
    const parseOfferDate = (dateValue: string): Date | null => {
      if (!dateValue) return null;

      const parts = dateValue.split('-');

      if (parts.length !== 3) return null;

      let year: number;
      let month: number;
      let day: number;

      if (parts[0].length === 4) {
        // YYYY-MM-DD
        year = Number(parts[0]);
        month = Number(parts[1]);
        day = Number(parts[2]);
      } else {
        // DD-MM-YYYY
        day = Number(parts[0]);
        month = Number(parts[1]);
        year = Number(parts[2]);
      }

      if (
        !Number.isInteger(year) ||
        !Number.isInteger(month) ||
        !Number.isInteger(day) ||
        month < 1 ||
        month > 12 ||
        day < 1 ||
        day > 31
      ) {
        return null;
      }

      const parsedDate = new Date(year, month - 1, day);

      // Prevent invalid dates such as 31-02-2026.
      if (
        parsedDate.getFullYear() !== year ||
        parsedDate.getMonth() !== month - 1 ||
        parsedDate.getDate() !== day
      ) {
        return null;
      }

      return parsedDate;
    };

    const matchingOffers = offers.filter(offer => {
      if (offer.status !== 'Active') return false;

      // Product-specific offer wins. If no product is selected, a category
      // offer applies only to products in that category. With neither selected,
      // the offer applies to all products.
      if (offer.productId && offer.productId !== product.id) return false;
      if (!offer.productId && offer.categoryId && offer.categoryId !== product.categoryId) return false;

      const startDate = parseOfferDate(offer.startDate);
      const endDate = parseOfferDate(offer.endDate);

      // Ignore offers containing invalid dates.
      if (!startDate || !endDate) {
        return false;
      }

      startDate.setHours(0, 0, 0, 0);
      endDate.setHours(23, 59, 59, 999);

      // Offer must be inside its validity period.
      if (today < startDate || today > endDate) {
        return false;
      }

      const discount = Number(offer.discount);

      // Ignore invalid discount values.
      if (!Number.isFinite(discount) || discount < 0) {
        return false;
      }

      // Percentage cannot exceed 100%.
      if (
        offer.type === 'Percentage' &&
        discount > 100
      ) {
        return false;
      }

      return true;
    });

    if (!matchingOffers.length) return Number(product.price);

    // Prefer product-specific over category-specific over store-wide.
    const activeOffer = [...matchingOffers].sort((a, b) => {
      const score = (offer: Offer) => offer.productId ? 3 : offer.categoryId ? 2 : 1;
      return score(b) - score(a);
    })[0];

    const originalPrice = Number(product.price);
    const discount = Number(activeOffer.discount);

    if (
      !Number.isFinite(originalPrice) ||
      originalPrice < 0
    ) {
      return 0;
    }

    let finalPrice: number;

    if (activeOffer.type === 'Percentage') {
      finalPrice =
        originalPrice -
        originalPrice * (discount / 100);
    } else {
      finalPrice = originalPrice - discount;
    }

    // Prevent negative prices and floating-point values
    // such as 18.0000000004.
    return Math.max(
      0,
      Math.round(finalPrice * 100) / 100
    );
  };

  // CRUD Implementations
  const addProduct = async (
    product: Omit<Product, 'id'>
  ): Promise<void> => {
    const selectedCategory =
      categories.find(
        (category) =>
          category.name.toLowerCase() ===
          product.category.toLowerCase()
      );

    if (!selectedCategory) {
      throw new Error(
        'Please select a valid category.'
      );
    }

    const createdProduct =
      await productService.create({
        name: product.name,
        categoryId: selectedCategory.id,
        description:
          product.description || '',
        price: product.price,
        image: product.image
      });

    setProducts((previousProducts) => [
      createdProduct,
      ...previousProducts
    ]);
  };
  const loadOffers = async (): Promise<void> => {
    try {
      setOffersLoading(true);

      const savedOffers = await getOffers();

      setOffers(savedOffers);
    } catch (error) {
      console.error('Unable to load offers:', error);

      const message =
        error instanceof Error
          ? error.message
          : 'Unable to load offers.';

      alert(message);
    } finally {
      setOffersLoading(false);
    }
  };
  useEffect(() => {
    if (currentUser && !offlineMode) {
      void loadOffers();
    } else {
      setOffers([]);
    }
  }, [currentUser?.id, offlineMode]);


  const loadCombos = async (): Promise<void> => {
    try {
      setCombos(await getCombos());
    } catch (error) {
      console.error('Unable to load combo deals:', error);
      setCombos([]);
    }
  };

  useEffect(() => {
    if (currentUser && !offlineMode) {
      void loadCombos();
    } else {
      setCombos([]);
    }
  }, [currentUser?.id, offlineMode]);

  const updateProduct = async (
    id: string,
    updatedProduct: Partial<Product>
  ): Promise<void> => {
    const currentProduct =
      products.find(
        (product) => product.id === id
      );

    if (!currentProduct) {
      throw new Error(
        'The selected Product was not found.'
      );
    }

    let selectedCategoryId:
      | string
      | undefined;

    if (updatedProduct.category) {
      const selectedCategory =
        categories.find(
          (category) =>
            category.name.toLowerCase() ===
            updatedProduct.category!
              .toLowerCase()
        );

      if (!selectedCategory) {
        throw new Error(
          'Please select a valid category.'
        );
      }

      selectedCategoryId =
        selectedCategory.id;
    }

    const savedProduct =
      await productService.update(id, {
        name: updatedProduct.name,
        categoryId: selectedCategoryId,
        description:
          updatedProduct.description,
        price: updatedProduct.price,
        image: updatedProduct.image
      });

    setProducts((previousProducts) =>
      previousProducts.map((product) =>
        product.id === id
          ? {
            ...product,
            ...savedProduct
          }
          : product
      )
    );
  };
  const deleteProduct = async (
    id: string
  ): Promise<void> => {
    await productService.remove(id);

    setProducts((previousProducts) =>
      previousProducts.filter(
        (product) => product.id !== id
      )
    );
  };

  const addCategory = async (
    category: Omit<
      Category,
      'id' | 'productsCount'
    >
  ): Promise<void> => {
    const createdCategory =
      await categoryService.create({
        name: category.name,
        description: category.description,
        image: category.image
      });

    setCategories((previousCategories) =>
      [
        ...previousCategories,
        createdCategory
      ].sort((firstCategory, secondCategory) =>
        firstCategory.name.localeCompare(
          secondCategory.name
        )
      )
    );
  };
  const updateCategory = async (
    id: string,
    updatedCategory: Partial<Category>
  ): Promise<void> => {
    const existingCategory =
      categories.find(
        (category) => category.id === id
      );

    if (!existingCategory) {
      throw new Error(
        'The selected category was not found.'
      );
    }

    const savedCategory =
      await categoryService.update(id, {
        name: updatedCategory.name,
        description:
          updatedCategory.description,
        image: updatedCategory.image
      });

    setCategories((previousCategories) =>
      previousCategories.map((category) =>
        category.id === id
          ? {
            ...category,
            ...savedCategory
          }
          : category
      )
    );

    // Update the category name inside existing
    // local frontend products.

    if (
      updatedCategory.name &&
      existingCategory.name !==
      updatedCategory.name
    ) {
      setProducts((previousProducts) =>
        previousProducts.map((product) =>
          product.category.toLowerCase() ===
            existingCategory.name.toLowerCase()
            ? {
              ...product,
              category:
                updatedCategory.name as string
            }
            : product
        )
      );
    }
  };
const deleteCategory = async (
  id: string
): Promise<void> => {
  try {
    // Deletes only the selected category.
    // Remove products linked to this category ID.
    await categoryService.remove(id);

    setCategories((previousCategories) =>
      previousCategories.filter(
        (category) => category.id !== id
      )
    );

    // Reload remaining products without clearing all products.
    await refreshProducts();
  } catch (error) {
    console.error(
      'Unable to delete category:',
      error
    );

    throw new Error(
      error instanceof Error
        ? error.message
        : 'Unable to delete category.'
    );
  }
};

  const addCustomer = async (
    customer: Omit<
      Customer,
      'id'
      | 'totalOrders'
      | 'totalSpent'
      | 'walletBalance'
      | 'createdAt'
      | 'updatedAt'
    >
  ): Promise<void> => {
    const createdCustomer =
      await customerService.create({
        name: customer.name,
        mobile: customer.mobile,
        email: customer.email,
        dob: customer.dob,
        gender: customer.gender,
        address: customer.address,
        photo: customer.photo,
        status: customer.status,
        notes: customer.notes
      });

    setCustomers((previousCustomers) => [
      createdCustomer,
      ...previousCustomers
    ]);

    setSelectedCustomer(createdCustomer);
  };


  const updateCustomer = async (
    id: string,
    updatedCustomer: Partial<Customer>
  ): Promise<void> => {
    const savedCustomer =
      await customerService.update(
        id,
        updatedCustomer
      );

    setCustomers((previousCustomers) =>
      previousCustomers.map(
        (customerItem) =>
          customerItem.id === id
            ? savedCustomer
            : customerItem
      )
    );

    setSelectedCustomer(
      (currentSelectedCustomer) =>
        currentSelectedCustomer?.id === id
          ? savedCustomer
          : currentSelectedCustomer
    );
  };


  const deleteCustomer = async (
    id: string
  ): Promise<void> => {
    await customerService.remove(id);

    setCustomers((previousCustomers) =>
      previousCustomers.filter(
        (customerItem) =>
          customerItem.id !== id
      )
    );

    setSelectedCustomer(
      (currentSelectedCustomer) =>
        currentSelectedCustomer?.id === id
          ? null
          : currentSelectedCustomer
    );
  };

  const addOffer = async (
    offer: Omit<Offer, 'id'>
  ): Promise<Offer> => {
    try {
      const createdOffer = await createOffer(offer);

      setOffers(previousOffers => [
        createdOffer,
        ...previousOffers,
      ]);

      return createdOffer;
    } catch (error) {
      console.error('Unable to add offer:', error);

      const message =
        error instanceof Error
          ? error.message
          : 'Unable to add offer.';

      throw new Error(message);
    }
  };

  const updateOffer = async (
    id: string,
    updates: Partial<Omit<Offer, 'id'>>
  ): Promise<Offer> => {
    try {
      const updatedOffer = await updateOfferById(
        id,
        updates
      );

      setOffers(previousOffers =>
        previousOffers.map(offer =>
          offer.id === id ? updatedOffer : offer
        )
      );

      return updatedOffer;
    } catch (error) {
      console.error('Unable to update offer:', error);

      const message =
        error instanceof Error
          ? error.message
          : 'Unable to update offer.';

      throw new Error(message);
    }
  };

  const deleteOffer = async (
    id: string
  ): Promise<void> => {
    try {
      await deleteOfferById(id);

      setOffers(previousOffers =>
        previousOffers.filter(offer => offer.id !== id)
      );
    } catch (error) {
      console.error('Unable to delete offer:', error);

      const message =
        error instanceof Error
          ? error.message
          : 'Unable to delete offer.';

      throw new Error(message);
    }
  };

  const refreshOrders = async (): Promise<void> => {
    try {
      setOrdersLoading(true);
      setOrders(await getOrders(products));
    } catch (error) {
      console.error('Load orders error:', error);
      throw new Error(
        error instanceof Error ? error.message : 'Unable to load orders.'
      );
    } finally {
      setOrdersLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser && !offlineMode) {
      void refreshOrders().catch(console.error);
    } else if (!currentUser) {
      setOrders([]);
    }
  }, [currentUser?.id, offlineMode]);

  const updateOrder = async (
    orderNumber: string,
    updates: UpdateOrderInput
  ): Promise<void> => {
    const savedOrder = await updateOrderLocally(orderNumber, updates, products);
    setOrders(previous => previous.map(order => order.id === orderNumber ? savedOrder : order));
    setActiveReceiptOrder(previous => previous?.id === orderNumber ? savedOrder : previous);
    // The transaction has committed. A failed refresh must not be reported as a failed save.
    const results = await Promise.allSettled([productService.getAll(), customerService.getAll()]);
    if (results[0].status === 'fulfilled') setProducts(results[0].value);
    if (results[1].status === 'fulfilled') {
      const refreshed = results[1].value;
      setCustomers(refreshed);
      setSelectedCustomer(previous => previous ? refreshed.find(c => c.id === previous.id) ?? null : null);
    }
    if (results.some(result => result.status === 'rejected')) {
      window.alert('Order saved. Stock/customer refresh failed; refresh the page before the next sale. Do not save the edit again.');
    }
  };

  const updateOrderStatus = async (
    id: string,
    status: OrderStatus
  ): Promise<void> => {
    await updateOrderStatusLocally(id, status);
    setOrders(previous => previous.map(order =>
      order.id === id ? { ...order, status } : order
    ));
  };

  const updateOrderPaymentStatus = async (
    id: string,
    status: OrderPaymentStatus
  ): Promise<void> => {
    await updateOrderPaymentStatusLocally(id, status);
    setOrders(previous => previous.map(order =>
      order.id === id ? { ...order, paymentStatus: status } : order
    ));
  };

  const deactivateOrder = async (id: string): Promise<void> => {
    await deactivateOrderLocally(id);
    setOrders(previous => previous.map(order =>
      order.id === id ? { ...order, status: 'Cancelled' } : order
    ));
    setActiveReceiptOrder(previous => previous?.id === id ? null : previous);
  };

  const restoreOrder = async (id: string): Promise<void> => {
    await restoreOrderLocally(id);
    setOrders(previous => previous.map(order =>
      order.id === id ? { ...order, status: 'Completed' } : order
    ));
  };

  const permanentlyDeleteOrder = async (id: string): Promise<void> => {
    await permanentlyDeleteOrderLocally(id);
    setOrders(previous => previous.filter(order => order.id !== id));
    setActiveReceiptOrder(previous => previous?.id === id ? null : previous);
  };

  const addCombo = async (combo: Omit<ComboOffer, 'id'>): Promise<ComboOffer> => {
    const saved = await createCombo(combo);
    setCombos(previous => [saved, ...previous]);
    return saved;
  };

  const updateCombo = async (
    id: string,
    updates: Partial<Omit<ComboOffer, 'id'>>
  ): Promise<ComboOffer> => {
    const saved = await updateComboById(id, updates);
    setCombos(previous => previous.map(combo => combo.id === id ? saved : combo));
    return saved;
  };

  const deleteCombo = async (id: string): Promise<void> => {
    await deleteComboById(id);
    setCombos(previous => previous.filter(combo => combo.id !== id));
  };


  const refreshSuppliers = async (): Promise<void> => {
    setSuppliersLoading(true);
    try {
      setSuppliers(await readLocalAsync<Supplier[]>('suppliers', INITIAL_SUPPLIERS));
    } finally {
      setSuppliersLoading(false);
    }
  };

  const addSupplier = async (
    supplier: CreateSupplierInput
  ): Promise<void> => {
    if (!supplier.companyName.trim()) {
      throw new Error('Company name is required.');
    }
    if (supplier.buyingPrice < 0) {
      throw new Error('Buying price cannot be negative.');
    }

    const now = new Date().toISOString();
    const createdSupplier: Supplier = {
      id: generateLocalId('sup'),
      companyName: supplier.companyName.trim(),
      owner: supplier.owner.trim(),
      phone: supplier.phone.trim(),
      email: supplier.email.trim(),
      address: supplier.address.trim(),
      products: supplier.products.trim(),
      quantitySupplied: supplier.quantitySupplied.trim(),
      buyingPrice: supplier.buyingPrice,
      paymentType: supplier.paymentType,
      createdAt: now,
      updatedAt: now,
    };

    const next = [createdSupplier, ...suppliers]; writeLocal('suppliers', next); setSuppliers(next);
  };

  const updateSupplier = async (
    id: string,
    supplier: UpdateSupplierInput
  ): Promise<void> => {
    const next = suppliers.map(current =>
        current.id === id
          ? {
              ...current,
              ...(supplier.companyName !== undefined ? { companyName: supplier.companyName.trim() } : {}),
              ...(supplier.owner !== undefined ? { owner: supplier.owner.trim() } : {}),
              ...(supplier.phone !== undefined ? { phone: supplier.phone.trim() } : {}),
              ...(supplier.email !== undefined ? { email: supplier.email.trim() } : {}),
              ...(supplier.address !== undefined ? { address: supplier.address.trim() } : {}),
              ...(supplier.products !== undefined ? { products: supplier.products.trim() } : {}),
              ...(supplier.quantitySupplied !== undefined ? { quantitySupplied: supplier.quantitySupplied.trim() } : {}),
              ...(supplier.buyingPrice !== undefined ? { buyingPrice: supplier.buyingPrice } : {}),
              ...(supplier.paymentType !== undefined ? { paymentType: supplier.paymentType } : {}),
              updatedAt: new Date().toISOString(),
            }
          : current
      );
    writeLocal('suppliers', next); setSuppliers(next);
  };

  const deleteSupplier = async (
    id: string
  ): Promise<void> => {
    const next = suppliers.filter(supplier => supplier.id !== id); writeLocal('suppliers', next); setSuppliers(next);
  };
  useEffect(() => {
    if (currentUser && !offlineMode) {
      void refreshSuppliers().catch(error => {
        console.error(error);
      });
    } else {
      setSuppliers([]);
    }
  }, [currentUser?.id, offlineMode]);

  const addEmployee = async (
  employee: CreateEmployeeInput,
): Promise<CreateEmployeeResult> => {
  const result =
    await employeeService.create(employee);

  setEmployees((previous) => [
    result.employee,
    ...previous,
  ]);

  return result;
};

  const updateEmployee = async (
  id: string,
  employee: UpdateEmployeeInput,
): Promise<UpdateEmployeeResult> => {
  const result = await employeeService.update(
    id,
    employee,
  );

  setEmployees((previousEmployees) =>
    previousEmployees.map((currentEmployee) =>
      currentEmployee.id === id
        ? result.employee
        : currentEmployee,
    ),
  );

  setCurrentUser((currentEmployee) =>
    currentEmployee?.id === id
      ? result.employee
      : currentEmployee,
  );

  return result;
};

const deleteEmployee = async (id: string): Promise<void> => {
  if (offlineMode) throw new Error("Staff deletion requires an online connection.");
  await employeeService.remove(id);
  setEmployees(previous => previous.filter(member => member.id !== id));
};

const setEmployeeStatus = async (
  id: string,
  status: Employee['status'],
): Promise<void> => {
  const result =
    await employeeService.setStatus(
      id,
      status,
    );

  setEmployees((previousEmployees) =>
    previousEmployees.map((employee) =>
      employee.id === id
        ? result.employee
        : employee,
    ),
  );

  setCurrentUser((currentEmployee) =>
    currentEmployee?.id === id
      ? result.employee
      : currentEmployee,
  );
};

  const refreshSalaries =
  async (): Promise<void> => {
    setSalariesLoading(true);

    try {
      const loadedSalaries =
        await salaryService.getAll();

      setSalaries(loadedSalaries);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to load salary history.';

      console.error(
        'Salary loading error:',
        message,
      );

      throw new Error(message);
    } finally {
      setSalariesLoading(false);
    }
  };

const addSalary = async (
  salary: CreateSalaryInput,
): Promise<SalaryRecord> => {
  const createdSalary =
    await salaryService.create(salary);

  setSalaries((previous) => [
    createdSalary,
    ...previous,
  ]);

  return createdSalary;
};

const updateSalary = async (
  id: string,
  salary: UpdateSalaryInput,
): Promise<SalaryRecord> => {
  const updatedSalary =
    await salaryService.update(id, salary);

  setSalaries((previousSalaries) =>
    previousSalaries.map((currentSalary) =>
      currentSalary.id === id
        ? updatedSalary
        : currentSalary,
    ),
  );

  return updatedSalary;
};

const deleteSalary = async (
  id: string,
): Promise<void> => {
  await salaryService.remove(id);

  setSalaries((previous) =>
    previous.filter(
      (salary) => salary.id !== id,
    ),
  );
};

useEffect(() => {
  if (
    currentUser &&
    currentUser.role === 'Admin' && !offlineMode
  ) {
    void refreshSalaries().catch(
      (error) => {
        console.error(error);
      },
    );
  } else {
    setSalaries([]);
  }
}, [currentUser?.id, currentUser?.role, offlineMode]);

  const refreshExpenses =
  async (): Promise<void> => {
    setExpensesLoading(true);

    try {
      const loadedExpenses =
        await expenseService.getAll();

      setExpenses(loadedExpenses);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to load expenses.';

      console.error(
        'Expense loading error:',
        message,
      );

      throw new Error(message);
    } finally {
      setExpensesLoading(false);
    }
  };

const addExpense = async (
  expense: CreateExpenseInput,
): Promise<Expense> => {
  const createdExpense =
    await expenseService.create(expense);

  setExpenses((previousExpenses) => [
    createdExpense,
    ...previousExpenses,
  ]);

  return createdExpense;
};

const updateExpense = async (
  id: string,
  expense: UpdateExpenseInput,
): Promise<Expense> => {
  const updatedExpense =
    await expenseService.update(
      id,
      expense,
    );

  setExpenses((previousExpenses) =>
    previousExpenses.map(
      (currentExpense) =>
        currentExpense.id === id
          ? updatedExpense
          : currentExpense,
    ),
  );

  return updatedExpense;
};

const deleteExpense = async (
  id: string,
): Promise<void> => {
  await expenseService.remove(id);

  setExpenses((previousExpenses) =>
    previousExpenses.filter(
      (expense) => expense.id !== id,
    ),
  );
};

useEffect(() => {
  if (
    currentUser &&
    currentUser.role === 'Admin' && !offlineMode
  ) {
    void refreshExpenses().catch(
      (error) => {
        console.error(error);
      },
    );
  } else {
    setExpenses([]);
  }
}, [currentUser?.id, currentUser?.role, offlineMode]);

  const refreshSettings =
  async (): Promise<void> => {
    setSettingsLoading(true);

    try {
      const loadedSettings =
        await settingsService.get();

      setSettings(migrateRestaurantSettings(loadedSettings));
    } catch (error) {
      console.error(
        'Settings loading error:',
        error,
      );

      throw error;
    } finally {
      setSettingsLoading(false);
    }
  };

const updateSettings = async (
  newSettings: StoreSettings,
): Promise<StoreSettings> => {
  const savedSettings =
    await settingsService.update(
      migrateRestaurantSettings(newSettings),
    );

  const migratedSettings = migrateRestaurantSettings(savedSettings);
  setSettings(migratedSettings);

  return migratedSettings;
};

const changeAdminPassword = async (
  input: {
    currentPassword: string;
    newPassword: string;
  },
): Promise<void> => {
  if (offlineMode) throw new Error("Password changes require an online connection.");
  await authService.changePassword(input);
  await logout();
};

const changeAdminEmail = async (
  newEmail: string,
): Promise<void> => {
  await authService.changeEmail(newEmail);
};

const updateEmployeePermissions = async (
  employeeId: string,
  permissions: string[],
): Promise<Employee> => {
  const result =
    await employeeService.updatePermissions(
      employeeId,
      permissions,
    );

  setEmployees((previousEmployees) =>
    previousEmployees.map((employee) =>
      employee.id === employeeId
        ? result.employee
        : employee,
    ),
  );

  setCurrentUser((currentEmployee) =>
    currentEmployee?.id === employeeId
      ? result.employee
      : currentEmployee,
  );

  return result.employee;
};

useEffect(() => {
  if (currentUser && !offlineMode) {
    void refreshSettings().catch(
      console.error,
    );
  }
}, [currentUser?.id, offlineMode]);

  const markNotificationAsRead = (id: string) => {
    const next = notifications.map(n => n.id === id ? {...n,read:true}:n); writeLocal('notifications',next); setNotifications(next);
  };

  const markAllNotificationsAsRead = () => {
    const next = notifications.map(n => ({...n,read:true})); writeLocal('notifications',next); setNotifications(next);
  };

  const clearNotifications = () => {
    writeLocal('notifications',[]); setNotifications([]);
  };

  const updateCashierPermissions = (perms: { [key: string]: boolean }) => {
    setCashierPermissions(perms);
  };

  const resolvedCashierPermissions =
  React.useMemo(() => {
    if (!currentUser) {
      return cashierPermissions;
    }

    if (currentUser.role === 'Admin') {
      return cashierPermissions;
    }

    const modules = [
      'pos',
      'discounts',
      'holdBills',
      'products',
      'categories',
      'customers',
      'offers',
      'inventory',
      'suppliers',
      'expenses',
      'receipts',
      'reports',
    ];

    const permissionMap: {
      [key: string]: boolean;
    } = {};

    const assignedPermissions =
      Array.isArray(
        currentUser.permissions,
      )
        ? currentUser.permissions
        : [];

    modules.forEach((module) => {
      permissionMap[module] =
        assignedPermissions.includes(
          module,
        );
    });

    return permissionMap;
  }, [
    currentUser,
    cashierPermissions,
  ]);

  const refreshInventory = async (): Promise<void> => {
    try {
      setInventoryLoading(true);

      const [items, movements] = await Promise.all([
        readLocalAsync<InventoryItem[]>('inventory_items', []),
        readLocalAsync<InventoryMovement[]>('inventory_movements', []),
      ]);
      setInventoryItems(items);
      setInventoryMovements(movements);
    } finally {
      setInventoryLoading(false);
    }
  };

  const addInventoryItem = async (
    item: CreateInventoryItemInput
  ): Promise<void> => {
    const now = new Date().toISOString();
    const createdItem: InventoryItem = {
      id: generateLocalId('inv'),
      name: item.name.trim(),
      category: item.category.trim(),
      stock: item.stock,
      lowStockAlert: item.lowStockAlert,
      unit: item.unit.trim(),
      sku: item.sku?.trim() || undefined,
      price: item.price,
      status: item.status || 'Active',
      createdAt: now,
      updatedAt: now,
    };

    setInventoryItems(previous => {
      const next = [createdItem, ...previous];
      writeLocal('inventory_items', next);
      return next;
    });
  };

  const updateInventoryItem = async (
    id: string,
    item: UpdateInventoryItemInput
  ): Promise<void> => {
    setInventoryItems(previous => {
      const next = previous.map(current =>
        current.id === id
          ? {
              ...current,
              ...(item.name !== undefined ? { name: item.name.trim() } : {}),
              ...(item.category !== undefined ? { category: item.category.trim() } : {}),
              ...(item.lowStockAlert !== undefined ? { lowStockAlert: item.lowStockAlert } : {}),
              ...(item.unit !== undefined ? { unit: item.unit.trim() } : {}),
              ...(item.sku !== undefined ? { sku: item.sku.trim() || undefined } : {}),
              ...(item.price !== undefined ? { price: item.price } : {}),
              ...(item.status !== undefined ? { status: item.status } : {}),
              updatedAt: new Date().toISOString(),
            }
          : current
      );
      writeLocal('inventory_items', next);
      return next;
    });
  };

  const deleteInventoryItem = async (
    id: string
  ): Promise<void> => {
    setInventoryItems(previous => {
      const next = previous.filter(item => item.id !== id);
      writeLocal('inventory_items', next);
      return next;
    });
  };

  const adjustInventoryStock = async (
    inventoryItemId: string,
    movementType: InventoryMovementType,
    quantity: number,
    reason?: string
  ): Promise<void> => {
    if (quantity <= 0) {
      throw new Error('Quantity must be greater than zero.');
    }

    const target = inventoryItems.find(i => i.id === inventoryItemId);
    if (!target) {
      throw new Error('Inventory item not found.');
    }

    const previousStock = target.stock;
    const newStock =
      movementType === 'Stock In'
        ? previousStock + quantity
        : Math.max(0, previousStock - quantity);

    setInventoryItems(previous => {
      const next = previous.map(item =>
        item.id === inventoryItemId
          ? { ...item, stock: newStock, updatedAt: new Date().toISOString() }
          : item
      );
      writeLocal('inventory_items', next);
      return next;
    });

    const movement: InventoryMovement = {
      id: generateLocalId('mov'),
      inventoryItemId,
      itemName: target.name,
      movementType,
      quantity,
      previousStock,
      newStock,
      reason: reason?.trim() || undefined,
      performedByName: currentUser?.name || 'Admin',
      createdAt: new Date().toISOString(),
    };

    setInventoryMovements(previous => {
      const next = [movement, ...previous].slice(0, 100);
      writeLocal('inventory_movements', next);
      return next;
    });
  };
  useEffect(() => {
    if (currentUser && !offlineMode) {
      void refreshInventory().catch(error => {
        console.error(
          'Inventory loading failed:',
          error
        );
      });
    } else {
      setInventoryItems([]);
      setInventoryMovements([]);
    }
  }, [currentUser?.id, offlineMode]);

  return (
    <AppContext.Provider value={{
      currentUser,
      setCurrentUser,
      authLoading,
      offlineMode, offlineReady, pendingBills,

      // Navigation
      activeView,
      setActiveView,

      // Cart and POS
      cart,
      cartOrderType,
      setCartOrderType,
      cartDiscount,
      setCartDiscount,
      selectedCustomer,
      setSelectedCustomer,
      addToCart,
      addComboToCart,
      updateCartQuantity,
      removeFromCart,
      clearCart,

      // Receipt
      activeReceiptOrder,
      setActiveReceiptOrder,

      // Payment modal
      isPaymentModalOpen,
      setIsPaymentModalOpen,
      processPayment,

      // PIN modal
      isPinModalOpen,
      setIsPinModalOpen,
      loginWithPin,

      // Search
      isSearchOpen,
      setIsSearchOpen,
      searchQuery,
      setSearchQuery,

      // Held orders
      heldOrders,
      holdCurrentCart,
      resumeHeldOrder,
      deleteHeldOrder,

      // Main data
      products,
      categories,
      orders,
      ordersLoading,
      customers,
      offers,
      combos,
      
      expenses,
      settings,
      notifications,

      // Inventory management
      inventoryItems,
      inventoryMovements,
      inventoryLoading,
      refreshInventory,
      addInventoryItem,
      updateInventoryItem,
      deleteInventoryItem,
      adjustInventoryStock,

      // Order management
      refreshOrders,
      updateOrder,
      updateOrderStatus,
      updateOrderPaymentStatus,
      deactivateOrder,
      restoreOrder,
      permanentlyDeleteOrder,

      // Product management
      addProduct,
      updateProduct,
      deleteProduct,
      refreshProducts,

      // Category management
      addCategory,
      updateCategory,
      deleteCategory,
      refreshCategories,

      // Customer management
      addCustomer,
      updateCustomer,
      deleteCustomer,
      refreshCustomers,

      // Offer management
      addOffer,
      updateOffer,
      deleteOffer,

      // Combo functions
      addCombo,
      updateCombo,
      deleteCombo,

      // Supplier management
      suppliers,
      suppliersLoading,
      refreshSuppliers,
      addSupplier,
      updateSupplier,
      deleteSupplier,

      // Employee functions
      employees,
      employeesLoading,
      refreshEmployees,
      addEmployee,
      updateEmployee,
      setEmployeeStatus,
      deleteEmployee,

      // Expense functions
expensesLoading,
refreshExpenses,
addExpense,
updateExpense,
deleteExpense,

      // Settings
settingsLoading,
refreshSettings,
updateSettings,
changeAdminPassword,
changeAdminEmail,
updateEmployeePermissions,

      // Authentication functions
      loginWithCredentials,
      requestPasswordReset,
      logout,

      // Product price
      getProductPrice,

      // Notifications
      markNotificationAsRead,
      markAllNotificationsAsRead,
      clearNotifications,

      // Salary
      // Salary functions
      // Salary functions
salaries,
salariesLoading,
refreshSalaries,
addSalary,
updateSalary,
deleteSalary,

      // Permissions
      cashierPermissions:
        resolvedCashierPermissions,

      updateCashierPermissions
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider');
  return context;
};
