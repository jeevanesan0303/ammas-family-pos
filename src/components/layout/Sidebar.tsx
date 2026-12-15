import { useSidebarHidden } from './useSidebar';

import React from 'react';

import {
  LayoutDashboard,
  ShoppingBag,
  ClipboardList,
  Users,
  Package,
  Layers,
  Tag,
  Truck,
  UserCheck,
  BarChart3,
  Receipt,
  Settings,
  LogOut,
  Wallet,
  PackageCheck,
  ArchiveX,
  UserRound,
} from 'lucide-react';

import { useApp } from '../../context/AppContext';
import { ActiveView } from '../../types';

import logoImg from '../../assets/logo.png';


/* =========================================================
   NAVIGATION ITEMS
   ========================================================= */

interface NavigationItem {
  id: ActiveView;
  label: string;
  icon: React.ReactNode;
}

const navItems: NavigationItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: <LayoutDashboard />,
  },
  {
    id: 'pos',
    label: 'POS Sales',
    icon: <ShoppingBag />,
  },
  {
    id: 'orders',
    label: 'Orders',
    icon: <ClipboardList />,
  },
  {
    id: 'deactivatedOrders',
    label: 'Deactivated Orders',
    icon: <ArchiveX />,
  },
  {
    id: 'customers',
    label: 'Customers',
    icon: <Users />,
  },
  {
    id: 'categories',
    label: 'Categories',
    icon: <Layers />,
  },
  {
    id: 'products',
    label: 'Products',
    icon: <Package />,
  },
  {
    id: 'inventory',
    label: 'Stock Management',
    icon: <PackageCheck />,
  },
  {
    id: 'offers',
    label: 'Offers',
    icon: <Tag />,
  },
  {
    id: 'suppliers',
    label: 'Suppliers',
    icon: <Truck />,
  },
  {
    id: 'employees',
    label: 'Employees',
    icon: <UserCheck />,
  },
  {
    id: 'salary',
    label: 'Salary',
    icon: <Wallet />,
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: <BarChart3 />,
  },
  {
    id: 'expenses',
    label: 'Expenses',
    icon: <Receipt />,
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: <Settings />,
  },
];


/* =========================================================
   NAVIGATION PERMISSIONS
   ========================================================= */

const permissionForView: Partial<
  Record<ActiveView, string>
> = {
  pos: 'pos',
  orders: 'pos',
  deactivatedOrders: 'pos',

  customers: 'customers',
  categories: 'categories',
  products: 'products',
  inventory: 'inventory',
  offers: 'offers',
  suppliers: 'suppliers',
  reports: 'reports',
  expenses: 'expenses',
};


/* Administrator-only navigation */

const adminOnlyViews = new Set<ActiveView>([
  'dashboard',
  'deactivatedOrders',
  'employees',
  'salary',
  'settings',
]);


/* =========================================================
   SIDEBAR COMPONENT
   ========================================================= */

export const Sidebar: React.FC = () => {
  const sidebarHidden = useSidebarHidden();

  const {
    currentUser,
    activeView,
    setActiveView,
    cashierPermissions,
    logout,
  } = useApp();


  /* =======================================================
     STAFF PERMISSIONS
     ======================================================= */

  const assignedPermissions = new Set<string>(
    Array.isArray(currentUser?.permissions)
      ? currentUser.permissions
      : [],
  );

  const hasPermission = (
    permission: string,
  ): boolean => {

    // Individual staff permissions have priority.

    if (currentUser?.permissions !== undefined) {
      return assignedPermissions.has(permission);
    }

    // Fall back to general cashier permissions.

    return Boolean(
      cashierPermissions[permission],
    );
  };


  /* =======================================================
     FILTER NAVIGATION ITEMS
     ======================================================= */

  const filteredNavItems = navItems.filter(
    (item) => {

      if (!currentUser) {
        return false;
      }

      // Administrators have access to all pages.

      if (currentUser.role === 'Admin') {
        return true;
      }

      // Restrict administrator-only pages.

      if (adminOnlyViews.has(item.id)) {
        return false;
      }

      const requiredPermission =
        permissionForView[item.id];

      if (!requiredPermission) {
        return false;
      }

      return hasPermission(requiredPermission);
    },
  );


  /* =======================================================
     USER INFORMATION
     ======================================================= */

  const userName =
    currentUser?.name || 'Staff';

  const userRole =
    currentUser?.role === 'Admin'
      ? 'Administrator'
      : currentUser?.role || 'Staff';


  /* =======================================================
     SIDEBAR LAYOUT
     ======================================================= */

  return (

    <aside
      id="ammas-sidebar"
      aria-hidden={sidebarHidden}
      style={sidebarHidden ? { width: 0, visibility: 'hidden', borderWidth: 0, overflow: 'hidden' } : undefined}
      aria-label="Application sidebar"
      className="
        relative
        flex
        flex-col
        w-60
        motion-safe:transition-[width] motion-safe:duration-200
        h-dvh
        shrink-0
        select-none
        overflow-x-hidden
        overflow-y-auto
        bg-linear-to-b
        from-[#78090D]
        via-[#590407]
        to-brand-950
        border-r
        border-gold-400/20
        shadow-sm
        scrollbar-none!
        [-ms-overflow-style:none]
        [&::-webkit-scrollbar]:hidden!
        [&::-webkit-scrollbar]:w-0!
        [&::-webkit-scrollbar]:h-0!
        [&::-webkit-scrollbar-button]:hidden!
        [&::-webkit-scrollbar-track]:hidden!
        [&::-webkit-scrollbar-thumb]:hidden!
        [&::-webkit-scrollbar-corner]:hidden!
      "
    >

      {/* =================================================
          BRAND AND NAVIGATION
          ================================================= */}

      <div className="shrink-0">

        {/* BRAND HEADER */}

        <div
          className="
            px-4
            py-5
            flex
            items-center
            justify-center
            border-b
            border-gold-400/20
            bg-black/10
          "
        >

          <div className="flex items-center gap-3">

            {/* RESTAURANT LOGO */}

            <div
              className="
                w-12
                h-12
                shrink-0
                rounded-full
                flex
                items-center
                justify-center
                bg-[#280103]
                border
                border-gold-400/40
                shadow-md
              "
            >

              <img
                src={logoImg}
                alt="Amma's Family Restaurant"
                draggable={false}
                className="
                  w-full
                  h-full
                  rounded-full
                  object-contain
                  p-0.5
                "
              />

            </div>


            {/* RESTAURANT NAME */}

            <div className="flex flex-col min-w-0">

              <span
                className="
                  font-serif
                  font-bold
                  text-[15px]
                  leading-tight
                  tracking-tight
                  text-[#FFF6E7]
                "
              >
                Amma&apos;s Family
              </span>

              <span
                className="
                  font-serif
                  font-bold
                  text-[15px]
                  leading-tight
                  text-[#FFF6E7]
                "
              >
                Restaurant
              </span>

              <span
                className="
                  mt-1
                  text-[9px]
                  font-medium
                  tracking-[0.16em]
                  uppercase
                  text-gold-400
                "
              >
                Restaurant POS
              </span>

            </div>

          </div>

        </div>


        {/* =================================================
            NAVIGATION SECTION
            ================================================= */}

        <div className="px-3 py-4">

          <p
            className="
              px-3
              mb-3
              text-[10px]
              font-bold
              tracking-[0.15em]
              uppercase
              text-gold-400
            "
          >
            Main Menu
          </p>


          <nav
            aria-label="Main navigation"
            className="space-y-1"
          >

            {filteredNavItems.map((item) => {

              const isActive =
                activeView === item.id;

              return (

                <button
                  key={item.id}
                  type="button"
                  aria-current={
                    isActive ? 'page' : undefined
                  }
                  onClick={() => {
                    setActiveView(item.id);
                  }}
                  className={`
                    group
                    relative
                    flex
                    items-center
                    w-full
                    gap-3
                    px-3.5
                    py-2.5
                    rounded-xl
                    text-xs
                    text-left
                    cursor-pointer
                    transition-all
                    duration-200
                    ease-out
                    focus-visible:outline-2
                    focus-visible:outline-offset-2
                    focus-visible:outline-gold-400
                    motion-reduce:transition-none

                    ${
                      isActive

                        ? `
                          bg-linear-to-r
                          from-[#F1D17D]
                          to-[#D4A437]
                          text-brand-900
                          font-bold
                          shadow-[0_4px_12px_rgba(0,0,0,0.15)]
                        `

                        : `
                          text-[#F4E1D5]
                          font-medium
                          hover:bg-white/10
                          hover:text-white
                        `
                    }
                  `}
                >

                  {/* NAVIGATION ICON */}

                  <span
                    className={`
                      flex
                      items-center
                      justify-center
                      shrink-0
                      [&>svg]:w-4.25
                      [&>svg]:h-4.25
                      [&>svg]:stroke-[1.8]
                      transition-transform
                      duration-200
                      group-hover:scale-110
                      motion-reduce:transform-none

                      ${
                        isActive

                          ? 'text-brand-900'

                          : 'text-[#E4B95C]'
                      }
                    `}
                  >
                    {item.icon}
                  </span>


                  {/* NAVIGATION LABEL */}

                  <span className="flex-1">
                    {item.label}
                  </span>


                  {/* ACTIVE INDICATOR */}

                  {isActive && (

                    <span
                      aria-hidden="true"
                      className="
                        w-1.5
                        h-1.5
                        shrink-0
                        rounded-full
                        bg-[#78090D]
                      "
                    />

                  )}

                </button>

              );
            })}

          </nav>

        </div>

      </div>


      {/* =================================================
          BOTTOM ACTIONS AND USER PROFILE

          These sections scroll with the entire sidebar.
          ================================================= */}

      <div
        className="
          mt-auto
          shrink-0
          px-3
          pt-2
          pb-4
          space-y-2
        "
      >

        {/* SEPARATOR */}

        <div className="h-px bg-gold-400/25 mb-2" />


        {/* LOGOUT BUTTON */}

        <button
          type="button"
          onClick={logout}
          className="
            group
            w-full
            flex
            items-center
            gap-3
            px-3.5
            py-2.5
            rounded-xl
            text-xs
            font-semibold
            text-[#F4E1D5]
            hover:bg-white/10
            hover:text-white
            transition-all
            duration-200
            cursor-pointer
            focus-visible:outline-2
            focus-visible:outline-gold-400
          "
        >

          <LogOut
            className="
              w-4.25
              h-4.25
              shrink-0
              text-[#E4B95C]
              transition-transform
              duration-200
              group-hover:-translate-x-0.5
              motion-reduce:transform-none
            "
          />

          <span>Logout</span>

        </button>


        {/* =================================================
            USER PROFILE CARD
            ================================================= */}

        <div
          className="
            flex
            items-center
            gap-3
            p-2.5
            rounded-xl
            bg-white/5
            border
            border-gold-400/20
            transition-colors
            duration-200
            hover:bg-white/10
          "
        >

          {/* USER AVATAR */}

          <div
            className="
              w-9
              h-9
              shrink-0
              rounded-full
              flex
              items-center
              justify-center
              overflow-hidden
              bg-gold-400
              ring-2
              ring-[#D4A437]/30
            "
          >

            {currentUser?.photo ? (

              <img
                src={currentUser.photo}
                alt={userName}
                draggable={false}
                className="
                  w-full
                  h-full
                  rounded-full
                  object-cover
                "
              />

            ) : (

              <UserRound
                className="
                  w-5
                  h-5
                  text-brand-900
                "
              />

            )}

          </div>


          {/* USER DETAILS */}

          <div className="flex-1 min-w-0">

            <p
              className="
                text-xs
                font-bold
                text-[#FFF6E7]
                truncate
                font-sans
              "
            >
              {userName}
            </p>

            <p
              className="
                mt-0.5
                text-[10px]
                font-medium
                text-[#E4B95C]
                truncate
              "
            >
              {userRole}
            </p>

          </div>


          {/* PROFILE STATUS INDICATOR */}

          {currentUser && (
            <span
              aria-hidden="true"
              className="
                w-2
                h-2
                shrink-0
                rounded-full
                bg-gold-400
              "
            />
          )}

        </div>

      </div>

    </aside>

  );
};
