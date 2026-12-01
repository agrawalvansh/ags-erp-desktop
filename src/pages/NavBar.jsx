import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { useAuth } from '../AuthContext';
import { 
  FileText, List, 
  User, 
  LogOut, Store, Package, ReceiptIndianRupee, ChevronDown, Bell, PanelLeftOpen, PanelLeftClose
} from 'lucide-react';

// Navigation items grouped by section
const navSections = [
  {
    label: 'SALES',
    items: [
      { title: 'Estimate', path: '/invoice', icon: <FileText size={20} /> },
      {
        title: 'Quick Sales',
        icon: <ReceiptIndianRupee size={20} />,
        dropdown: [
          { title: 'New Quick Sale', path: '/quick-sales/create' },
          { title: 'View Quick Sales', path: '/quick-sales/list' }
        ]
      },
    ]
  },
  {
    label: 'CATALOG',
    items: [
      { title: 'Price List', path: '/price-list', icon: <List size={20} /> },
    ]
  },
  {
    label: 'ACCOUNTS',
    items: [
      {
        title: 'Accounts',
        icon: <User size={20} />,
        dropdown: [
          { title: 'Customers', path: '/accounts/customers' },
          { title: 'Suppliers', path: '/accounts/suppliers' }
        ]
      },
    ]
  },
  {
    label: 'ORDERS',
    items: [
      {
        title: 'Orders',
        icon: <Package size={20} />,
        dropdown: [
          { title: 'Customer Orders', path: '/orders/customers' },
          { title: 'Supplier Orders', path: '/orders/suppliers' },
        ]
      },
    ]
  }
];

const SIDEBAR_RAIL = 72;
const SIDEBAR_OPEN = 240;
const PIN_KEY = 'ags.sidebar.pinned';
const readPinned = () => { try { return localStorage.getItem(PIN_KEY) === '1'; } catch { return false; } };

const Layout = ({ children }) => {
  return (
    <div className="flex min-h-screen overflow-x-hidden">
      <NavBar />
      <main className="flex-1 app-content">
        {children}
      </main>
    </div>
  );
};

const NavBar = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { logout } = useAuth();
  
  const [expandedDropdowns, setExpandedDropdowns] = useState({});
  const [unreadCount, setUnreadCount] = useState(0);

  // Sidebar: a slim icon rail that opens while the pointer (or keyboard focus) is on it. It opens OVER the page, so
  // the page never moves or re-wraps on hover. "Pin" keeps it open and the page makes room for it (the old look).
  const [pinned, setPinned] = useState(readPinned);
  const [hovered, setHovered] = useState(false);
  const [kbFocus, setKbFocus] = useState(false);
  const timer = useRef(null);
  const open = pinned || hovered || kbFocus;
  const rowW = open ? 'w-full' : 'w-12'; // in the rail every row is a 48px square (a clean active pill), not a clipped bar
  const fade = `transition-opacity duration-150 ${open ? 'opacity-100 delay-75' : 'opacity-0'}`;

  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--sidebar-w', pinned ? `${SIDEBAR_OPEN}px` : `${SIDEBAR_RAIL}px`);
    try { localStorage.setItem(PIN_KEY, pinned ? '1' : '0'); } catch { /* storage unavailable: just not remembered */ }
  }, [pinned]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const hoverIn = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setHovered(true), 70); };
  const hoverOut = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setHovered(false), 160); };

  // Fetch unread notification count on mount + listen for live updates
  useEffect(() => {
    const fetchCount = async () => {
      try {
        const data = await window.api.invoke('notifications:getUnreadCount');
        if (data && typeof data.count === 'number') setUnreadCount(data.count);
      } catch { /* silent */ }
    };
    fetchCount();
    // Listen for updates from main process (startup scan)
    const cleanup = window.api.onNotificationCountUpdate?.((payload) => {
      const count = typeof payload === 'number' ? payload : (typeof payload?.count === 'number' ? payload.count : 0);
      setUnreadCount(count);
    });
    // Listen for local updates from NotificationsPage (mark read / delete)
    const handleLocalUpdate = (e) => setUnreadCount(e.detail ?? 0);
    window.addEventListener('notifications:localUpdate', handleLocalUpdate);
    return () => {
      if (cleanup) cleanup();
      window.removeEventListener('notifications:localUpdate', handleLocalUpdate);
    };
  }, []);

  // Highlight link when current path matches exactly or is a sub-route
  const isActive = (path) =>
    location.pathname === path || location.pathname.startsWith(`${path}/`);
  const isParentActive = (dropdown) => dropdown?.some(item => isActive(item.path));

  // Auto-expand dropdowns that contain the active path
  useEffect(() => {
    const expanded = {};
    navSections.forEach(section => {
      section.items.forEach(item => {
        if (item.dropdown && isParentActive(item.dropdown)) {
          expanded[item.title] = true;
        }
      });
    });
    setExpandedDropdowns(prev => ({ ...prev, ...expanded }));
  }, [location.pathname]);

  const toggleDropdown = (title) => {
    setExpandedDropdowns(prev => ({ ...prev, [title]: !prev[title] }));
  };

  // Paths that should trigger "new document" behavior when clicked while already on that page
  const forceNewPaths = ['/invoice', '/quick-sales/create'];

  const handleNavClick = (path) => {
    if (path === '/logout') {
      logout();
      navigate('/login');
      toast.success('Logged out successfully');
    } else if (forceNewPaths.includes(path) && location.pathname.startsWith(path)) {
      // Already on Invoice or Quick Sale create page — signal a "new document" request
      // The target component will check for unsaved changes before resetting
      navigate(path, { state: { forceNew: true, _ts: Date.now() }, replace: true });
    } else {
      navigate(path);
    }
  };

  return (
    <nav
      aria-label="Main navigation"
      onMouseEnter={hoverIn}
      onMouseLeave={hoverOut}
      onFocus={(e) => { if (e.target.matches?.(':focus-visible')) setKbFocus(true); }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setKbFocus(false); }}
      style={{ width: open ? SIDEBAR_OPEN : SIDEBAR_RAIL }}
      className={`fixed top-0 left-0 h-screen bg-white border-r border-[#E2E8F0] z-[60] overflow-hidden print:hidden transition-[width,box-shadow] duration-200 ease-out ${
        open && !pinned ? 'shadow-[10px_0_30px_-14px_rgba(15,23,42,0.35)]' : ''
      }`}
    >
     {/* fixed-width panel: the rail only reveals more of it, so text never re-wraps while the width animates */}
     <div className="flex h-full flex-col" style={{ width: SIDEBAR_OPEN }}>
      {/* Logo Section */}
      <div className="flex items-center gap-3 px-4 py-5 border-b border-[#E2E8F0] flex-shrink-0">
        <div className="w-10 h-10 rounded-xl bg-[#2563EB] flex items-center justify-center flex-shrink-0 shadow-sm">
          <Store className="w-5 h-5 text-white" />
        </div>
        <div className={`min-w-0 ${fade}`}>
          <h1 className="text-sm font-bold text-[#0F172A] truncate leading-tight">
            Amit General Stores
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">AGS ERP</p>
        </div>
      </div>

      {/* Navigation Items - Scrollable (hidden scrollbar) */}
      <div className="py-3 flex-1 overflow-y-auto scrollbar-hide">
        {navSections.map((section, sIdx) => (
          <div key={sIdx} className="mb-1">
            {/* Section Label */}
            <p className="relative px-5 pt-4 pb-2 text-[10px] font-semibold tracking-wider text-[#64748B] uppercase select-none whitespace-nowrap">
              <span className={fade}>{section.label}</span>
              {sIdx > 0 && (
                <span aria-hidden="true" className={`absolute left-6 top-6 w-6 border-t border-[#E2E8F0] transition-opacity duration-150 ${open ? 'opacity-0' : 'opacity-100 delay-75'}`} />
              )}
            </p>

            <ul className="space-y-0.5 px-3">
              {section.items.map((item, iIdx) => (
                <li key={iIdx}>
                  {item.dropdown ? (
                    <div>
                      {/* Dropdown Parent */}
                      <button
                        onClick={() => toggleDropdown(item.title)}
                        className={`cursor-pointer ${rowW} flex items-center px-3.5 py-2.5 rounded-lg transition-all duration-200 group ${
                          isParentActive(item.dropdown)
                            ? 'bg-[#2563EB] text-white shadow-sm'
                            : 'text-[#434655] hover:bg-[#F2F4F6]'
                        }`}
                      >
                        <span className={`w-5 h-5 mr-3 flex items-center justify-center ${
                          isParentActive(item.dropdown) ? 'text-white' : 'text-[#94A3B8] group-hover:text-[#434655]'
                        }`}>
                          {item.icon}
                        </span>
                        <span className={`flex-1 text-left text-[13px] font-medium whitespace-nowrap ${fade}`}>
                          {item.title}
                        </span>
                        <ChevronDown 
                          size={14} 
                          className={`${fade} transition-transform duration-200 ${
                            expandedDropdowns[item.title] ? 'rotate-180' : ''
                          } ${isParentActive(item.dropdown) ? 'text-white/70' : 'text-[#94A3B8]'}`}
                        />
                      </button>

                      {/* Dropdown Items — CSS grid animation (no framer-motion) */}
                      <div className={`nav-dropdown ${expandedDropdowns[item.title] && open ? 'nav-dropdown-open' : ''}`}>
                        <div className="min-h-0">
                          <div className="ml-8 mt-1 space-y-1">
                            {item.dropdown.map((dropItem, dIdx) => (
                              <button
                                key={dIdx}
                                onClick={() => handleNavClick(dropItem.path)}
                                className={`cursor-pointer block w-full text-left px-4 py-2 rounded-lg text-[13px] transition-all duration-200 ${
                                  isActive(dropItem.path)
                                    ? 'bg-[#1E40AF]/12 text-[#1E40AF] font-semibold'
                                    : 'text-[#434655] hover:bg-[#F2F4F6] hover:text-[#191C1E] font-medium'
                                }`}
                              >
                                {dropItem.title}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Regular Nav Item */
                    <button
                      onClick={() => handleNavClick(item.path)}
                      className={`cursor-pointer ${rowW} flex items-center px-3.5 py-2.5 rounded-lg transition-all duration-200 group ${
                        isActive(item.path)
                          ? 'bg-[#2563EB] text-white shadow-sm'
                          : 'text-[#434655] hover:bg-[#F2F4F6]'
                      }`}
                    >
                      <span className={`w-5 h-5 mr-3 flex items-center justify-center ${
                        isActive(item.path) ? 'text-white' : 'text-[#94A3B8] group-hover:text-[#434655]'
                      }`}>
                        {item.icon}
                      </span>
                      <span className={`text-[13px] font-medium whitespace-nowrap ${fade}`}>
                        {item.title}
                      </span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {/* Notifications + Logout Section — bottom */}
      <div className="border-t border-[#E2E8F0] p-3 flex-shrink-0 space-y-0.5">
        <button
          type="button"
          onClick={() => setPinned((v) => !v)}
          aria-pressed={pinned}
          title={pinned ? 'Unpin sidebar' : 'Keep sidebar open'}
          className={`cursor-pointer ${rowW} flex items-center px-3.5 py-2.5 rounded-lg text-[#434655] hover:bg-[#F2F4F6] transition-all duration-200 group`}
        >
          <span className="w-5 h-5 mr-3 flex items-center justify-center text-[#94A3B8] group-hover:text-[#434655]">
            {pinned ? <PanelLeftClose size={20} aria-hidden="true" /> : <PanelLeftOpen size={20} aria-hidden="true" />}
          </span>
          <span className={`flex-1 text-left text-[13px] font-medium whitespace-nowrap ${fade}`}>
            {pinned ? 'Unpin sidebar' : 'Keep sidebar open'}
          </span>
        </button>
        <button
          onClick={() => handleNavClick('/notifications')}
          className={`cursor-pointer ${rowW} flex items-center px-3.5 py-2.5 rounded-lg transition-all duration-200 group ${
            isActive('/notifications')
              ? 'bg-[#2563EB] text-white shadow-sm'
              : 'text-[#434655] hover:bg-[#F2F4F6]'
          }`}
        >
          <span className={`relative w-5 h-5 mr-3 flex items-center justify-center ${
            isActive('/notifications') ? 'text-white' : 'text-[#94A3B8] group-hover:text-[#434655]'
          }`}>
            <Bell size={20} />
            {unreadCount > 0 && !open && (
              <span aria-hidden="true" className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-[#DC2626] ring-2 ring-white" />
            )}
          </span>
          <span className={`flex-1 text-left text-[13px] font-medium whitespace-nowrap ${fade}`}>
            Notifications
          </span>
          {unreadCount > 0 && (
            <span className="min-w-[20px] h-5 flex items-center justify-center bg-[#DC2626] text-white text-[10px] font-bold rounded-full px-1.5">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
        <button
          onClick={() => handleNavClick('/logout')}
          className={`cursor-pointer ${rowW} flex items-center px-3.5 py-2.5 rounded-lg text-[#DC2626] hover:bg-red-50 transition-all duration-200`}
        >
          <span className="w-5 h-5 mr-3 flex items-center justify-center">
            <LogOut size={20} />
          </span>
          <span className={`text-[13px] font-medium whitespace-nowrap ${fade}`}>
            Logout
          </span>
        </button>
      </div>
     </div>
    </nav>
  );
};

export { Layout };
export default NavBar;