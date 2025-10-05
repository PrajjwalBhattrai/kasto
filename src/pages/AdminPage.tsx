  
import { useState, useRef, useEffect, useMemo } from 'react';
import { csrfFetch } from '../utils/api';
import { motion } from 'framer-motion';
import { Plus, Edit, Trash2, Package, Users, ShoppingCart, TrendingUp, Search } from 'lucide-react';
import { Pin } from 'lucide-react';
import { mockProducts, Product, persistProducts } from '../data/mockProducts';
import resolveImagePath from '../utils/resolveImagePath';
import API_BASE from '../utils/apiBase';

export const AdminPage = () => {
  // use shared resolver to normalize upload/paste image URLs

  useEffect(() => {
    try {
      console.debug('Admin API_BASE set to', API_BASE || '(empty) — requests will use relative /api/* endpoints');
    } catch (e) {}
  }, []);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'products' | 'orders' | 'customers' | 'settings' | 'submissions' | 'admins'>('dashboard');
  // new admin accounts state
  const [admins, setAdmins] = useState<any[]>([]);
  const [adminsLoading, setAdminsLoading] = useState(false);
  const [adminMessage, setAdminMessage] = useState<string | null>(null);
  const [showCreateAdmin, setShowCreateAdmin] = useState(false);
  const [showSignIn, setShowSignIn] = useState(false);
  const [pendingOpenCreateAfterSignIn, setPendingOpenCreateAfterSignIn] = useState(false);
  const [newAdminForm, setNewAdminForm] = useState({ name: '', email: '', password: '', phone: '' });
  // admin auth token stored in localStorage
  const [adminToken, setAdminToken] = useState<string | null>(() => { try { return localStorage.getItem('kastokool_admin_token'); } catch (e) { return null } });
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  // Helper for fetch with auth and error handling
  const authFetch = async (url: string, opts: any = {}) => {
    const headers = opts.headers || {};
    if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
    // ensure CSRF token is attached for mutating requests
    try {
      if (csrfToken && (!headers['X-CSRF-Token'] && !headers['x-csrf-token'])) {
        headers['X-CSRF-Token'] = csrfToken;
      }
    } catch (e) {}
    opts.headers = headers;
    const resp = await csrfFetch(url, opts);
    if (resp.status === 401 || resp.status === 403) {
      setAdminMessage('Not authorized');
    }
    return resp;
  };
  // sign-in removed: admin actions require an admin token stored in localStorage
  // Load persisted products from localStorage if present, otherwise use mockProducts
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const raw = localStorage.getItem('kastokool_products');
      if (raw) return JSON.parse(raw) as Product[];
    } catch (e) {
      // ignore parse errors
    }
    return mockProducts;
  });
  // Normalize/normalize image urls to return a usable src for <img> and for persisting.
  // This wraps resolveImagePath and returns either a public '/assets/...' path or a full URL.
  const normalizeImageUrl = (raw?: string) => {
    try {
      if (!raw) return '';
      const resolved = resolveImagePath(raw);
      // If resolver returned an http(s) URL, prefer the pathname if it points to /assets/
      if (/^https?:\/\//i.test(resolved)) {
        try {
          const u = new URL(resolved);
          if (u.pathname && u.pathname.startsWith('/assets/')) return u.pathname;
        } catch (e) {}
        return resolved;
      }
      // If resolver returned an absolute assets path, return it
      if (resolved.startsWith('/assets/')) return resolved;
      // If it's an inline relative/bundled URL, try to extract pathname
      try {
        const u = new URL(resolved, window.location.href);
        if (u.pathname) return u.pathname;
      } catch (e) {}
      return String(resolved || raw);
    } catch (e) {
      return String(raw || '');
    }
  };
  // modal visibility flags (separate controls to avoid accidental cross-open)
  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [orders, setOrders] = useState<any[]>([]);
  // helper: put pinned items first so pins are visible at top
  const sortPinnedFirst = (arr: any[]) => {
    if (!Array.isArray(arr)) return arr || [];
    // keep stable order otherwise
    return [...arr].sort((a, b) => {
      const pa = !!(a && a.pinned);
      const pb = !!(b && b.pinned);
      if (pa === pb) return 0;
      return pa ? -1 : 1;
    });
  };
  const [customersList, setCustomersList] = useState<any[]>([]);
  const [selectedOrders, setSelectedOrders] = useState<Set<string>>(new Set());
  const [selectAllOrders, setSelectAllOrders] = useState(false);
  const [selectedCustomers, setSelectedCustomers] = useState<Set<string>>(new Set());
  const [selectAllCustomers, setSelectAllCustomers] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');
  const [customerEdits, setCustomerEdits] = useState<Record<string, any>>({});
  const [savingCustomerId, setSavingCustomerId] = useState<string | null>(null);
  const [customerMessage, setCustomerMessage] = useState<string | null>(null);
  const [selectedProducts, setSelectedProducts] = useState<Set<string>>(new Set());
  const [selectAllProducts, setSelectAllProducts] = useState(false);
  // Confirm modal state
  const [confirmState, setConfirmState] = useState<{ open: boolean; message: string; onConfirm?: () => Promise<void> | void }>({ open: false, message: '', onConfirm: undefined });
  // Confirm modal handling (kept separate state for the modal visibility)
  const showConfirm = (message: string, onConfirm?: () => Promise<void> | void) => {
    setConfirmState({ open: true, message, onConfirm });
    setIsDeleteConfirmOpen(true);
  };
  const closeConfirm = () => {
    setConfirmState({ open: false, message: '', onConfirm: undefined });
    setIsDeleteConfirmOpen(false);
  };

  const loadOrders = async () => {
    try {
      // New preferred populated endpoint
      const resPop = await csrfFetch(`${API_BASE}/api/orders`);
      if (resPop.ok) {
        const pj = await resPop.json();
        if (Array.isArray(pj.orders) && pj.orders.length) {
          console.log('Fetched populated orders /api/orders:', pj.orders);
          setOrders(sortPinnedFirst(pj.orders));
          setSelectedOrders(new Set());
          setSelectAllOrders(false);
          return;
        }
      }
    } catch (e) { console.warn('Error fetching populated /api/orders', e); }
    try {
      // Prefer JSON-backed orders (editable under data/orders.json)
      const resJson = await csrfFetch(`${API_BASE}/api/orders/json`);
      if (resJson.ok) {
        const j = await resJson.json();
        console.log('Fetched orders from /api/orders/json (raw):', j.orders);
        if (Array.isArray(j.orders) && j.orders.length) {
          // Only keep one normalization block below
        // Normalize Mongo orders ( _id, items[] ) into the shape the UI expects
        const normalized = j.orders.map((o: any) => {
          const mongoId = o._id || o.id || o.orderId;
          let productsArr = undefined;
          if (Array.isArray(o.items)) {
            productsArr = o.items.map((it) => {
              const pid = it.productId || it.id || it._id;
              const qty = typeof it.quantity === 'number' ? it.quantity : Number(it.qty ?? 1) || 1;
              const prodMeta = (products || []).find((p) => p.id === pid);
              const price = Number((it.price != null ? it.price : prodMeta?.price) || 0);
              const name = prodMeta?.name || it.name || it.productName || pid;
              return {
                productId: pid,
                name,
                qty,
                price,
                subtotal: price * qty,
                size: it.size || it.productSize || ''
              };
            });
          } else if (Array.isArray(o.products)) {
            productsArr = o.products.map((p) => ({
              productId: p.productId || p.id || p._id,
              name: p.name || p.product || p.productName || p.id,
              qty: Number(p.qty ?? p.quantity ?? 1) || 1,
              price: Number(p.price || 0),
              subtotal: p.subtotal != null ? Number(p.subtotal) || 0 : (Number(p.price || 0) * (Number(p.qty ?? p.quantity ?? 1) || 1)),
              size: p.size || p.productSize || ''
            }));
          }
          const computedTotal = (o.total != null) ? Number(o.total) : (Array.isArray(productsArr) ? productsArr.reduce((s, p) => s + (Number(p.subtotal) || 0), 0) : 0);
          const createdRaw = o.createdAt || o.created || o.timestamp || o.date || o['Date'];
          let isoDate = undefined;
          try {
            const d = new Date(createdRaw);
            isoDate = isNaN(d.getTime()) ? undefined : d.toISOString();
          } catch {}
          const status = o.status || o['Payment Status'] || o.paymentStatus || 'pending';
          return {
            ...o,
            _id: mongoId,
            id: mongoId,
            orderId: mongoId,
            products: productsArr,
            total: computedTotal,
            status,
            'Payment Status': status,
            date: isoDate || o.date || o['Date'],
            'Date': isoDate || o['Date'] || o.date,
            customerId: o.customerId || o.userId || o.customer || o['Customer ID'],
            customerName: o.customerName || o['Customer Name'] || o.customer || o.customerId || '',
            productName: o.productName || (Array.isArray(productsArr) && productsArr[0]?.name) || '',
            customerSize: o.customerSize || (Array.isArray(productsArr) && productsArr[0]?.size) || '',
            phoneNumber: o.phoneNumber || o.phone || '',
            createdBy: o.createdBy || '',
            orderDate: o.orderDate || createdRaw || isoDate
          };
        });
          setOrders(sortPinnedFirst(normalized || []));
          setSelectedOrders(new Set());
          setSelectAllOrders(false);
          return;
        }
      }
    } catch (e) { console.warn('Error fetching /api/orders/json', e); }
    try {
      const res = await csrfFetch(`${API_BASE}/api/orders/legacy`);
      const json = await res.json();
      console.log('Fetched orders from /api/orders/legacy:', json.orders);
      setOrders(sortPinnedFirst(json.orders || []));
      // reset selections when reloading
      setSelectedOrders(new Set());
      setSelectAllOrders(false);
    } catch (e) { console.warn('Error fetching /api/orders', e); }
    // If no orders found, show fallback message
    setTimeout(() => {
      if (!orders || orders.length === 0) {
        setAdminMessage('No orders found. If you just placed an order, try refreshing.');
      }
    }, 500);
  }

  const loadCustomers = async () => {
    try {
      // Prefer JSON-backed customers if available (editable data/customers.json)
      try {
  const resJson = await csrfFetch(`${API_BASE}/api/customers/json`);
        if (resJson.ok) {
          const j = await resJson.json();
          if (Array.isArray(j.customers) && j.customers.length) {
            setCustomersList(sortPinnedFirst(j.customers || []));
            setSelectedCustomers(new Set());
            setSelectAllCustomers(false);
            return;
          }
        }
      } catch (e) {
        // continue to Excel fallback
      }
  const res = await csrfFetch(`${API_BASE}/api/customers`);
  const json = await res.json();
      setCustomersList(sortPinnedFirst(json.customers || []));
      setSelectedCustomers(new Set());
      setSelectAllCustomers(false);
    } catch (e) {}
  }

  // call on mount as well
  useEffect(() => { loadOrders(); loadCustomers(); }, []);

  // Dynamic data for dashboard
  const dashboardStats = useMemo(() => {
    // If products have stock field, count total stock across all products; otherwise count items
  const totalProducts = Array.isArray(products) ? products.reduce((s: number, p: any) => s + (Number(p?.stock || 0) || 0), 0) : 0;
    const totalOrders = Array.isArray(orders) ? orders.length : 0;
    const totalCustomers = Array.isArray(customersList) ? customersList.length : 0;
    const totalRevenue = (Array.isArray(orders) ? orders : []).reduce((acc, o) => {
      // If order has structured products array, sum subtotals or price*qty
      if (Array.isArray(o.products) && o.products.length) {
        const sub = o.products.reduce((s: number, p: any) => {
          let subtotal = 0;
          if (p.subtotal != null) subtotal = Number(p.subtotal) || 0;
          else if (p.price != null) subtotal = (Number(p.price) * (Number(p.qty) || 1)) || 0;
          return s + subtotal;
        }, 0);
        return acc + sub;
      }
      // prefer explicit total field
      const raw = o.total ?? o['Total'] ?? o['Price'] ?? o.price ?? o['Amount'] ?? 0;
      const num = Number(String(raw).toString().replace(/[^0-9.-]+/g, '')) || 0;
      return acc + num;
    }, 0);
    return { totalProducts, totalOrders, totalCustomers, totalRevenue };
  }, [products, orders, customersList]);

  // Settings and submissions state
  const [settings, setSettings] = useState<any>({});
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [submissionsSearch, setSubmissionsSearch] = useState('');
  const [settingsLoading, setSettingsLoading] = useState(false);

  // Load settings and submissions from server
  const loadSettings = async () => {
    setSettingsLoading(true);
    try {
  const res = await csrfFetch(`${API_BASE}/api/data/settings`);
  const json = await res.json();
      setSettings(json);
    } catch (e) {}
    setSettingsLoading(false);
  }

  const loadSubmissions = async () => {
    try {
  const res = await csrfFetch(`${API_BASE}/api/data/submissions`);
  const json = await res.json();
      setSubmissions(sortPinnedFirst(json.submissions || []));
    } catch (e) {}
  }

  // Load admins (users.json via server endpoint)
  const loadAdmins = async () => {
    setAdminsLoading(true);
    try {
      const headers: any = { 'Content-Type': 'application/json' };
      if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
      const res = await csrfFetch((API_BASE || '') + '/api/users', { method: 'GET', headers });
      if (res.ok) {
        const j = await res.json().catch(() => ({}));
        const list = Array.isArray(j.users) ? j.users : [];
        setAdmins(list);
        if (list.length === 0) {
          setAdminMessage('No admin/user accounts found yet. Use "Create Admin" to add the first one.');
        } else {
          setAdminMessage(null);
        }
      } else if (res.status === 401 || res.status === 403) {
        setAdminMessage('Not authorized to list users – sign in or set ADMIN_TOKEN.');
      }
    } catch (e) {
      console.warn('Failed to load admins', e);
      setAdminMessage('Failed to load admin accounts (see console).');
    }
    setAdminsLoading(false);
  }

  // load on mount
  useEffect(() => {
    loadSettings();
    loadSubmissions();
    loadAdmins();
    // fetch CSRF token (server sets cookie and returns token) to allow mutating requests
    (async () => {
      try {
        // use csrfFetch so Authorization header is attached when available
        const r = await csrfFetch(`${API_BASE}/api/csrf-token`, { method: 'GET', credentials: 'include' });
        if (r.ok) {
          const j = await r.json().catch(() => ({}));
          if (j && j.csrfToken) {
            setCsrfToken(j.csrfToken);
            // Set CSRF token on window for csrfFetch to use
            try { (window as any).__KASTOKOOL_CSRF = j.csrfToken; } catch (e) {}
          }
        } else {
          console.error('Failed to fetch CSRF token:', r.status, r.statusText);
        }
      } catch (e) {
        console.error('CSRF token fetch error:', e);
      }
    })();
  }, []);

  // load products from server json if available
  useEffect(() => {
    (async () => {
      try {
  const res = await csrfFetch(`${API_BASE}/api/products/json`);
  const json = await res.json();
        if (json?.products && Array.isArray(json.products) && json.products.length) {
          setProducts(json.products as Product[]);
          persistProducts(json.products as Product[]);
        }
      } catch (e) {}
    })();
  }, []);

  // Map semantic color keys to concrete Tailwind background classes
  const statColorMap: Record<string, string> = {
    'kastokool-neon-green': 'bg-kastokool-neon-green',
    'kastokool-electric-blue': 'bg-kastokool-electric-blue'
  };

  // --- Date range state and helpers for sales by date (default last 7 days, max 30) ---
  const today = new Date();
  const isoDate = (d: Date) => d.toISOString().slice(0,10);
  const defaultEnd = isoDate(today);
  const defaultStart = isoDate(new Date(Date.now() - 1000 * 60 * 60 * 24 * 6)); // last 7 days inclusive
  const [startDateInput, setStartDateInput] = useState<string>(defaultStart);
  const [endDateInput, setEndDateInput] = useState<string>(defaultEnd);

  const parseDate = (s: string) => {
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  };

  const clampRange = (startIso: string, endIso: string) => {
    const s = parseDate(startIso) || parseDate(defaultStart)!;
    const e = parseDate(endIso) || parseDate(defaultEnd)!;
    // ensure start <= end
    let start = s <= e ? s : e;
    let end = e >= s ? e : s;
    // enforce max 30 days
    const maxMs = 1000 * 60 * 60 * 24 * 29; // 30 days inclusive -> 29 days between
    if (end.getTime() - start.getTime() > maxMs) {
      start = new Date(end.getTime() - maxMs);
    }
    return { start, end };
  };

  const setRangeToLastDays = (days: number) => {
    const end = new Date();
    const start = new Date(Date.now() - 1000 * 60 * 60 * 24 * (days - 1));
    setStartDateInput(isoDate(start));
    setEndDateInput(isoDate(end));
  };

  const onStartDateChange = (val: string) => {
    const { start, end } = clampRange(val, endDateInput);
    setStartDateInput(isoDate(start));
    setEndDateInput(isoDate(end));
  };
  const onEndDateChange = (val: string) => {
    const { start, end } = clampRange(startDateInput, val);
    setStartDateInput(isoDate(start));
    setEndDateInput(isoDate(end));
  };

  // filter orders by selected date range (inclusive)
  const ordersFilteredByDate = (() => {
    try {
      const s = parseDate(startDateInput) || parseDate(defaultStart)!;
      const e = parseDate(endDateInput) || parseDate(defaultEnd)!;
      // normalize times to start/end of day
      const sMs = new Date(s.toISOString().slice(0,10)).getTime();
      const eMs = new Date(e.toISOString().slice(0,10)).getTime() + (1000 * 60 * 60 * 24 - 1);
      return (Array.isArray(orders) ? orders : []).filter(o => {
        const dateStr = o['Date'] || o.date || o['Order Date'] || o['Date Created'] || o.created || o.timestamp;
        const d = dateStr ? new Date(dateStr) : null;
        if (!d || isNaN(d.getTime())) return false;
        const t = d.getTime();
        return t >= sMs && t <= eMs;
      });
    } catch (err) {
      return orders;
    }
  })();

  // compute daily revenue for each day in range
  const computeDailySales = (ordersList: any[]) => {
    const start = parseDate(startDateInput) || parseDate(defaultStart)!;
    const end = parseDate(endDateInput) || parseDate(defaultEnd)!;
    const days: { date: string; revenue: number }[] = [];
    const msPerDay = 1000 * 60 * 60 * 24;
    const s = new Date(start.toISOString().slice(0,10));
    const e = new Date(end.toISOString().slice(0,10));
    for (let t = s.getTime(); t <= e.getTime(); t += msPerDay) {
      days.push({ date: new Date(t).toISOString().slice(0,10), revenue: 0 });
    }
    const map = new Map(days.map(d => [d.date, 0]));
    for (const o of ordersList || []) {
      const dateStr = o['Date'] || o.date || o['Order Date'] || o['Date Created'] || o.created || o.timestamp;
      const d = dateStr ? new Date(dateStr) : null;
      if (!d || isNaN(d.getTime())) continue;
      const key = d.toISOString().slice(0,10);
      if (!map.has(key)) continue;
      // compute order revenue
      let orderRevenue = 0;
      if (Array.isArray(o.products) && o.products.length) {
        for (const p of o.products) {
          if (p.subtotal != null) orderRevenue += Number(p.subtotal) || 0;
          else if (p.price != null) orderRevenue += (Number(p.price) * (Number(p.qty) || 1)) || 0;
        }
      } else {
        const raw = o.total ?? o['Total'] ?? o['Price'] ?? o.price ?? o['Amount'] ?? 0;
        orderRevenue = Number(String(raw).toString().replace(/[^0-9.-]+/g, '')) || 0;
      }
      map.set(key, (map.get(key) || 0) + orderRevenue);
    }
    return Array.from(map.entries()).map(([date, revenue]) => ({ date, revenue }));
  };

  // Simple BarChart component (SVG)
  const BarChart = ({ data, height = 240, width = 420 }: { data: { date: string; revenue: number }[]; height?: number; width?: number }) => {
    const max = data.reduce((m, d) => Math.max(m, d.revenue), 0) || 1;
    const w = width;
    const spacing = 8;
    const barWidth = Math.max(12, Math.floor((w - (data.length - 1) * spacing) / data.length));
    return (
      <div className="flex flex-col">
        <svg width={w} height={height}>
          {data.map((d, i) => {
            const x = i * (barWidth + spacing);
            const h = Math.round((d.revenue / max) * (height - 60));
            const y = height - h - 36;
            const revenueLabel = `Rs. ${Math.round(d.revenue).toLocaleString()}`;
            return (
              <g key={d.date}>
                <rect x={x} y={y} width={barWidth} height={h} fill="#06b6d4" rx={4} />
                <text x={x + barWidth / 2} y={y - 6} fontSize={11} fontWeight={700} textAnchor="middle" fill="#0f172a">{revenueLabel}</text>
                <text x={x + barWidth / 2} y={height - 10} fontSize={11} fontWeight={700} textAnchor="middle" fill="#374151">{d.date.slice(5)}</text>
              </g>
            );
          })}
        </svg>
        <div className="text-xs text-gray-700 font-semibold mt-1">Showing {data.length} days ({data[0]?.date} — {data[data.length-1]?.date})</div>
      </div>
    );
  };

  // derive recent orders from orders state (sort by date desc) and limit to 5
  const recentOrders = orders
    .map((o) => {
      // try multiple date fields
      const dateStr = o['Date'] || o.date || o['Order Date'] || o['Date Created'] || o.created;
      const parsed = dateStr ? new Date(dateStr) : null;
      return {
        id: o.orderId || o['Order ID'] || o['OrderID'] || o.id,
        customer: o['Customer Name'] || o.customerName || o.customer || o['Name'],
        amount: Number(o.total ?? o['Price'] ?? o.price ?? o['Amount'] ?? 0),
        status: o.status || o['Payment Status'] || o.paymentStatus || 'pending',
        date: parsed ? parsed.toISOString().slice(0,10) : (dateStr || o.timestamp || '')
      };
    })
    .sort((a,b) => { if (!a.date) return 1; if (!b.date) return -1; return b.date.localeCompare(a.date); })
    .slice(0,5);

  const handleDeleteProduct = (productId: string) => {
    const next = products.filter(p => p.id !== productId);
    setProducts(next);
    persistProducts(next);
  };

  // --- Product sales computation for dashboard pie chart ---
  const computeProductSales = (ordersList: any[]) => {
    const map = new Map();
    for (const o of ordersList || []) {
      if (Array.isArray(o.products) && o.products.length) {
        for (const p of o.products) {
          const name = (p.name || p.product || 'Unknown').toString();
          const qty = Number(p.qty ?? p.quantity ?? 1) || 1;
          map.set(name, (map.get(name) || 0) + qty);
        }
      } else {
        // fallback: single product order stored as string
        const name = (o['Product'] || o.product || 'Unknown').toString();
        const qty = Number(o['Quantity'] || o.quantity || 1) || 1;
        if (name && name !== 'Unknown') map.set(name, (map.get(name) || 0) + qty);
      }
    }
    // convert to array and sort desc
    const arr = Array.from(map.entries()).map(([name, value]) => ({ name, value }));
    arr.sort((a, b) => b.value - a.value);
    return arr;
  };

  const PieChart = ({ data, size = 260, innerRadius = 70 }: { data: { name: string; value: number }[]; size?: number; innerRadius?: number }) => {
    const total = data.reduce((s, d) => s + d.value, 0) || 1;
    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2;
    let acc = 0;
    const colors = ['#06b6d4','#22c55e','#f59e0b','#ef4444','#8b5cf6','#ec4899','#0ea5a4','#a3e635'];

    const describeArc = (cx:number, cy:number, r:number, startAngle:number, endAngle:number) => {
      const start = polarToCartesian(cx, cy, r, endAngle);
      const end = polarToCartesian(cx, cy, r, startAngle);
      const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
      return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x} ${end.y} Z`;
    };
    const polarToCartesian = (cx:number, cy:number, r:number, angleInDegrees:number) => {
      const angleInRadians = (angleInDegrees - 90) * Math.PI / 180.0;
      return { x: cx + (r * Math.cos(angleInRadians)), y: cy + (r * Math.sin(angleInRadians)) };
    };

    return (
      <div className="flex items-center space-x-4">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {data.map((d, i) => {
            const startAngle = (acc / total) * 360;
            acc += d.value;
            const endAngle = (acc / total) * 360;
            const path = describeArc(cx, cy, r, startAngle, endAngle);
            const color = colors[i % colors.length];
            return <path key={d.name} d={path} fill={color} stroke="#fff" strokeWidth={1} />;
          })}
          {/* inner circle to make it a donut */}
          <circle cx={cx} cy={cy} r={innerRadius} fill="#fff" />
        </svg>
        <div className="text-sm">
          {data.map((d, i) => {
            const pct = ((d.value / total) * 100).toFixed(1);
            const color = ['#06b6d4','#22c55e','#f59e0b','#ef4444','#8b5cf6','#ec4899','#0ea5a4','#a3e635'][i % 8];
            return (
              <div key={d.name} className="flex items-center space-x-2 mb-1">
                <span className="w-3 h-3 rounded" style={{ background: color }} />
                <span className="font-medium">{d.name}</span>
                <span className="text-gray-500">{d.value} ({pct}%)</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const handleAddProduct = async (productData: Omit<Product, 'id'>) => {
    try {
      // POST to backend to create single product in MongoDB
      const payload = { ...productData } as any;
      // images/colors/sizes already arrays from caller
      const res = await authFetch(`${API_BASE}/api/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        console.error('Failed to create product', json);
      } else {
        // Refresh products from server so we have canonical IDs
        try {
          const pr = await authFetch(`${API_BASE}/api/products`);
          const pj = await pr.json();
          if (Array.isArray(pj.products)) {
            // Map Mongo _id -> id for local state
            const mapped: Product[] = pj.products.map((p: any) => ({
              id: p._id || p.id || `product-${Date.now()}`,
              name: p.name || '',
              category: p.category || '',
              price: p.price || 0,
              originalPrice: p.originalPrice || undefined,
              images: Array.isArray(p.images) ? p.images : [],
              sizes: Array.isArray(p.sizes) ? p.sizes : [],
              colors: Array.isArray(p.colors) ? p.colors : [],
              stock: p.stock || 0,
              description: p.description || '',
              featured: !!p.featured,
              trending: !!p.trending,
              pinned: !!p.pinned
            }));
            setProducts(mapped);
            persistProducts(mapped);
          }
        } catch (e) { console.warn('Refresh products after create failed', (e as any)?.message || e); }
        setIsAddProductOpen(false);
      }
    } catch (e) {
      console.error('Error creating product', (e as any)?.message || e);
    }
  };

  const filteredProducts = products.filter(product =>
    product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    product.category.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const ProductForm = ({ product, onSave, onCancel }: {
    product?: Product;
    onSave: (product: Omit<Product, 'id'>) => void;
    onCancel: () => void;
  }) => {
    const [formData, setFormData] = useState({
      name: product?.name || '',
      category: product?.category || 'T-Shirts',
      price: product?.price || 0,
      originalPrice: product?.originalPrice || 0,
      description: product?.description || '',
        // use CSV strings in the form and parse on save
        images: (product?.images || ['']).join(', '),
        sizes: (product?.sizes || ['S', 'M', 'L']).join(', '),
        colors: (product?.colors || ['Black']).join(', '),
      stock: product?.stock || 0,
      featured: product?.featured || false,
      trending: product?.trending || false
    });

    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      // parse CSV strings into arrays for images/sizes/colors
      const parsed: any = {
        name: formData.name,
        category: formData.category,
        price: Number(formData.price),
        originalPrice: formData.originalPrice ? Number(formData.originalPrice) : undefined,
        description: formData.description,
        images: String(formData.images).split(',').map(s => s.trim()).filter(Boolean).map(u => normalizeImageUrl(u) || u),
        sizes: String(formData.sizes).split(',').map(s => s.trim()).filter(Boolean),
        colors: String(formData.colors).split(',').map(s => s.trim()).filter(Boolean),
        stock: Number(formData.stock) || 0,
        featured: !!formData.featured,
        trending: !!formData.trending
      };

      onSave(parsed as Omit<Product, 'id'>);
    };

    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
      >
        <div className="bg-white rounded-lg max-w-2xl w-full max-h-[90vh] overflow-y-auto">
          <div className="p-6">
            <h3 className="text-2xl font-bold mb-6">
              {product ? 'Edit Product' : 'Add New Product'}
            </h3>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-2">Product Name</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                    className="w-full p-3 border rounded-lg focus:ring-2 focus:ring-kastokool-neon-green"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">Category</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData(prev => ({ ...prev, category: e.target.value as Product['category'] }))}
                    className="w-full p-3 border rounded-lg focus:ring-2 focus:ring-kastokool-neon-green"
                  >
                    <option value="T-Shirts">T-Shirts</option>
                    <option value="Hoodies">Hoodies</option>
                    <option value="Jackets">Jackets</option>
                    <option value="Accessories">Accessories</option>
                  </select>
                </div>
              </div>
              
                {/* Confirm modal moved to top-level so it's available regardless of ProductForm mount */}
                {/* Sign-in modal */}
                {showSignIn && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 bg-black bg-opacity-40 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-lg w-full max-w-md p-6">
                      <h4 className="text-lg font-bold mb-3">Admin Sign in</h4>
                      <div className="space-y-3">
                        <div>
                          <label className="block text-sm mb-1">Email</label>
                          <input className="w-full p-3 border rounded" value={newAdminForm.email} onChange={e => setNewAdminForm(prev => ({ ...prev, email: e.target.value }))} />
                        </div>
                        <div>
                          <label className="block text-sm mb-1">Password</label>
                          <input type="password" className="w-full p-3 border rounded" value={newAdminForm.password} onChange={e => setNewAdminForm(prev => ({ ...prev, password: e.target.value }))} />
                        </div>
                        <div className="flex space-x-3 pt-2">
                          <button onClick={async () => {
                            const email = newAdminForm.email.trim();
                            const password = newAdminForm.password;
                            if (!email || !password) { setAdminMessage('Email and password required'); return; }
                            setAdminMessage(null);
                            try {
                              const API_BASE_LOCAL = API_BASE || '';
                              const resp = await csrfFetch(API_BASE_LOCAL + '/api/admin/login', { method: 'POST', body: JSON.stringify({ email, password }) });
                              if (!resp.ok) {
                                const j = await resp.json().catch(() => ({}));
                                setAdminMessage(j?.error || 'Sign in failed');
                                return;
                              }
                              const j = await resp.json().catch(() => ({}));
                              if (!j?.success) {
                                setAdminMessage(j?.error || 'Sign in failed');
                                return;
                              }
                              const token = j.token || j.legacyToken || null;
                              if (token) {
                                try { localStorage.setItem('kastokool_admin_token', token); } catch (e) {}
                                setAdminToken(token);
                              }
                              setShowSignIn(false);
                              setAdminMessage('Signed in');
                              await loadAdmins();
                              if (pendingOpenCreateAfterSignIn) {
                                setPendingOpenCreateAfterSignIn(false);
                                setShowCreateAdmin(true);
                              }
                            } catch (err) {
                              console.warn('Admin sign in failed', err);
                              setAdminMessage('Sign in failed — check backend');
                            }
                          }} className="flex-1 bg-kastokool-neon-green text-black py-2 rounded font-bold">Sign in</button>
                          <button onClick={() => { setShowSignIn(false); setAdminMessage(null); }} className="flex-1 bg-gray-200 py-2 rounded">Cancel</button>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-2">Price (Rs.)</label>
                  <input
                    type="number"
                    required
                    value={formData.price}
                    onChange={(e) => setFormData(prev => ({ ...prev, price: Number(e.target.value) }))}
                    className="w-full p-3 border rounded-lg focus:ring-2 focus:ring-kastokool-neon-green"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">Original Price (Rs.)</label>
                  <input
                    type="number"
                    value={formData.originalPrice}
                    onChange={(e) => setFormData(prev => ({ ...prev, originalPrice: Number(e.target.value) }))}
                    className="w-full p-3 border rounded-lg focus:ring-2 focus:ring-kastokool-neon-green"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">Stock</label>
                  <input
                    type="number"
                    required
                    value={formData.stock}
                    onChange={(e) => setFormData(prev => ({ ...prev, stock: Number(e.target.value) }))}
                    className="w-full p-3 border rounded-lg focus:ring-2 focus:ring-kastokool-neon-green"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium mb-2">Description</label>
                <textarea
                  required
                  rows={3}
                  value={formData.description}
                  onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                  className="w-full p-3 border rounded-lg focus:ring-2 focus:ring-kastokool-neon-green"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-2">Images (drag & drop files or paste URLs)</label>
                  {/* Drop area */}
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={async (e) => {
                      e.preventDefault();
                      const files = Array.from(e.dataTransfer.files || []);
                      if (files.length === 0) return;
                      // upload each file
                      const urls: string[] = [];
                      for (const f of files) {
                        try {
                          const fd = new FormData();
                          fd.append('file', f);
                          // Use public upload endpoint for better compatibility
                          const res = await authFetch(`${API_BASE}/api/data/upload/public`, { method: 'POST', body: fd });
                          const json = await res.json();
                          if (json?.url) {
                            urls.push(normalizeImageUrl(json.url));
                          } else if (!res.ok) {
                            console.error('Upload failed:', json);
                          }
                        } catch (err) {
                          console.error('Upload error:', err);
                        }
                      }
                      if (urls.length) setFormData(prev => ({ ...prev, images: ([...String(prev.images).split(',').map(s => normalizeImageUrl(s)).filter(Boolean), ...urls]).join(', ') }));
                    }}
                    className="w-full p-4 border-dashed border-2 border-gray-300 rounded-lg flex items-center justify-center text-center mb-3 hover:border-gray-400"
                  >
                    <div>
                      <div className="text-sm text-gray-600">Drop image files here to upload</div>
                      <div className="text-xs text-gray-400 mt-1">or click to select files</div>
                    </div>
                  </div>

                  {/* File input (clickable fallback) */}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={async (e) => {
                      // React synthetic events are pooled; capture target before awaiting
                      const inputEl = e.currentTarget as HTMLInputElement | null;
                      const fileList = e.currentTarget?.files; // use currentTarget (guaranteed for input)
                      const files = Array.from(fileList || []);
                      if (!files.length) return;
                      const urls: string[] = [];
                      for (const f of files) {
                        try {
                          const fd = new FormData();
                          fd.append('file', f);
                          // Use public upload endpoint for better compatibility
                          const res = await authFetch(`${API_BASE}/api/data/upload/public`, { method: 'POST', body: fd });
                          const json = await res.json().catch(() => ({}));
                          if (json?.url) {
                            urls.push(normalizeImageUrl(json.url));
                          } else if (!res.ok) {
                            console.error('Upload failed:', json);
                          }
                        } catch (err) {
                          console.error('Upload error:', err);
                        }
                      }
                      if (urls.length) {
                        setFormData(prev => ({
                          ...prev,
                          images: ([
                            ...String(prev.images)
                              .split(',')
                              .map(s => normalizeImageUrl(s))
                              .filter(Boolean),
                            ...urls
                          ]).join(', ')
                        }));
                      }
                      // Reset the input value so the same file can be re-selected; guard if unmounted
                      if (inputEl) inputEl.value = '';
                    }}
                    className="w-full text-sm text-gray-600 mb-2"
                  />

                  <input
                    type="text"
                    value={formData.images}
                    onChange={(e) => setFormData(prev => ({ ...prev, images: e.target.value }))}
                    className="w-full p-3 border rounded-lg focus:ring-2 focus:ring-kastokool-neon-green"
                  />
                  <p className="text-xs text-gray-500 mt-1">Uploaded images will be added as URLs above. You can still paste additional URLs here.</p>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">Sizes (comma separated)</label>
                  <input
                    type="text"
                    value={formData.sizes}
                    onChange={(e) => setFormData(prev => ({ ...prev, sizes: e.target.value }))}
                    className="w-full p-3 border rounded-lg focus:ring-2 focus:ring-kastokool-neon-green"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">Colors (comma separated)</label>
                  <input
                    type="text"
                    value={formData.colors}
                    onChange={(e) => setFormData(prev => ({ ...prev, colors: e.target.value }))}
                    className="w-full p-3 border rounded-lg focus:ring-2 focus:ring-kastokool-neon-green"
                  />
                </div>
              </div>

              <div className="flex space-x-4">
                <label className="flex items-center">
                  <input
                    type="checkbox"
                    checked={formData.featured}
                    onChange={(e) => setFormData(prev => ({ ...prev, featured: e.target.checked }))}
                    className="mr-2"
                  />
                  Featured Product
                </label>
                <label className="flex items-center">
                  <input
                    type="checkbox"
                    checked={formData.trending}
                    onChange={(e) => setFormData(prev => ({ ...prev, trending: e.target.checked }))}
                    className="mr-2"
                  />
                  Trending Product
                </label>
              </div>

              <div className="flex space-x-4 pt-4">
                <button
                  type="submit"
                  className="flex-1 bg-kastokool-neon-green text-black py-3 font-bold rounded-lg hover:bg-black hover:text-white transition-colors"
                >
                  {product ? 'Update Product' : 'Add Product'}
                </button>
                <button
                  type="button"
                  onClick={onCancel}
                  className="flex-1 bg-gray-300 text-gray-700 py-3 font-bold rounded-lg hover:bg-gray-400 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      </motion.div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      {/* prevent indexing by search engines */}
      <meta name="robots" content="noindex" />
      <section className="bg-white shadow-sm border-b">
        <div className="container mx-auto px-4 py-6">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <h1 className="text-3xl font-black text-black">
              KASTOKOOL <span className="text-kastokool-neon-green">ADMIN</span>
            </h1>
            <p className="text-gray-600 mt-2">Manage your store products and orders</p>
          </motion.div>
        </div>
      </section>

      <div className="container mx-auto px-4 py-8">
        <div className="flex flex-col lg:flex-row gap-8">
          {/* Sidebar */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6 }}
            className="lg:w-1/4"
          >
            <div className="bg-white rounded-lg shadow-md p-6 sticky top-24">
              <nav>
                {[
                  { id: 'dashboard', label: 'Dashboard', icon: TrendingUp },
                  { id: 'products', label: 'Products', icon: Package },
                  { id: 'orders', label: 'Orders', icon: ShoppingCart },
                  { id: 'customers', label: 'Customers', icon: Users },
                  { id: 'submissions', label: 'Submissions', icon: Search },
                  { id: 'settings', label: 'Settings', icon: Edit },
                  { id: 'admins', label: 'Admins', icon: Users }
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`w-full flex items-center space-x-3 px-4 py-3 rounded-lg transition-colors ${
                      activeTab === tab.id
                        ? 'bg-kastokool-neon-green text-black'
                        : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <tab.icon className="w-5 h-5" />
                    <span className="font-medium">{tab.label}</span>
                  </button>
                ))}
              </nav>
            </div>
          </motion.div>

          {/* Main Content */}
          <div className="lg:w-3/4">
            {/* Dashboard */}
            {activeTab === 'dashboard' && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6 }}
                className="space-y-6"
              >
                {/* Stats Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  {[
                    { label: 'Total Products', value: dashboardStats.totalProducts, icon: Package, color: 'kastokool-neon-green' },
                    { label: 'Total Orders', value: dashboardStats.totalOrders, icon: ShoppingCart, color: 'kastokool-electric-blue' },
                    { label: 'Customers', value: dashboardStats.totalCustomers, icon: Users, color: 'kastokool-neon-green' },
                    { label: 'Revenue', value: `Rs. ${dashboardStats.totalRevenue.toLocaleString()}`, icon: TrendingUp, color: 'kastokool-electric-blue' }
                  ].map((stat, index) => (
                    <motion.div
                      key={stat.label}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.4, delay: index * 0.1 }}
                      className="bg-white rounded-lg p-6 shadow-md"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm text-gray-600 mb-1">{stat.label}</p>
                          <p className="text-2xl font-bold text-black">{stat.value}</p>
                        </div>
                        <div className={`w-12 h-12 ${statColorMap[stat.color] || 'bg-gray-200'} rounded-lg flex items-center justify-center`}>
                          <stat.icon className={`w-6 h-6 ${statColorMap[stat.color] ? 'text-white' : 'text-black'}`} />
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>

                {/* Top-selling Products + Sales by Date */}
                <div className="bg-white rounded-lg shadow-md p-6">
                  <h3 className="text-xl font-bold text-black mb-4">Top-selling Products & Sales</h3>
                  <div className="flex flex-col md:flex-row md:items-start md:space-x-6">
                    <div className="flex-1">
                      <div className="mb-3 flex items-center space-x-3">
                        <label className="text-sm">From:</label>
                        <input type="date" value={startDateInput} onChange={e => onStartDateChange(e.target.value)} className="p-2 border rounded" />
                        <label className="text-sm">To:</label>
                        <input type="date" value={endDateInput} onChange={e => onEndDateChange(e.target.value)} className="p-2 border rounded" />
                        <button onClick={() => setRangeToLastDays(7)} className="ml-2 px-3 py-1 bg-gray-100 rounded">Last 7</button>
                        <button onClick={() => setRangeToLastDays(30)} className="ml-2 px-3 py-1 bg-gray-100 rounded">Last 30</button>
                      </div>
                      <PieChart data={computeProductSales(ordersFilteredByDate).slice(0,8)} />
                    </div>
                    <div className="w-full md:w-96 mt-4 md:mt-0">
                      <h4 className="text-xl font-bold">Sales Data</h4>
                      <BarChart data={computeDailySales(ordersFilteredByDate)} height={220} width={360} />
                    </div>
                  </div>
                </div>

                {/* Recent Orders */}
                <div className="bg-white rounded-lg shadow-md p-6">
                  <h3 className="text-xl font-bold text-black mb-4">Recent Orders</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="border-b border-gray-200">
                          <th className="pb-3 font-medium text-gray-600">Order ID</th>
                          <th className="pb-3 font-medium text-gray-600">Customer</th>
                          <th className="pb-3 font-medium text-gray-600">Amount</th>
                          <th className="pb-3 font-medium text-gray-600">Status</th>
                          <th className="pb-3 font-medium text-gray-600">Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {recentOrders.map((order) => (
                          <tr key={order.id} className="border-b border-gray-100">
                            <td className="py-3 font-medium">{order.id}</td>
                            <td className="py-3">{order.customer}</td>
                            <td className="py-3">Rs. {order.amount.toLocaleString()}</td>
                            <td className="py-3">
                              <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                                order.status === 'completed' ? 'bg-green-100 text-green-800' :
                                order.status === 'pending' ? 'bg-yellow-100 text-yellow-800' :
                                'bg-blue-100 text-blue-800'
                              }`}>
                                {order.status}
                              </span>
                            </td>
                            <td className="py-3">{order.date}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                
              </motion.div>
            )}

            {/* Submissions */}
            {activeTab === 'submissions' && (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="bg-white rounded-lg shadow-md p-6">
                <h3 className="text-xl font-bold mb-4">Contact Form Submissions</h3>
                <div className="mb-4">
                  <input
                    type="text"
                    placeholder="Search submissions..."
                    value={submissionsSearch}
                    onChange={e => setSubmissionsSearch(e.target.value)}
                    className="w-full p-3 border rounded-lg"
                  />
                </div>
                <div className="space-y-3">
                  {submissions.filter(s => {
                    if (!submissionsSearch) return true;
                    const q = submissionsSearch.toLowerCase();
                    try { return JSON.stringify(s).toLowerCase().includes(q); } catch { return false; }
                  }).map((s, idx) => (
                    <div key={s.id || `${s.email}::${s.timestamp}` || idx} className="p-4 border rounded">
                      <div className="flex justify-between items-center">
                        <div>
                          <div className="font-bold">{s.name} <span className="text-sm text-gray-500">({s.email})</span></div>
                          <div className="text-sm text-gray-600">{new Date(s.timestamp).toLocaleString()}</div>
                        </div>
                        <div className="z-20 flex items-center space-x-2">
                          <button type="button" title={s.pinned ? 'Unpin submission' : 'Pin submission'} onClick={async () => {
                            // submissions may not have stable ids; use email+timestamp as id
                            const id = s.id || `${s.email}::${s.timestamp}`;
                            const pinUrl = API_BASE ? `${API_BASE}/api/data/pin` : '/api/data/pin';
                            const newPinned = !s.pinned;
                            console.debug('Pin click: submissions', { pinUrl, id, pinned: newPinned });
                            // optimistic functional update and keep pinned items first
                            setSubmissions(prev => sortPinnedFirst(prev.map(x => ((x.id || `${x.email}::${x.timestamp}`) === id) ? { ...x, pinned: newPinned } : x)));
                            try {
                              const headers: any = { 'Content-Type': 'application/json' };
                              const res = await authFetch(pinUrl, { method: 'POST', headers, body: JSON.stringify({ type: 'submissions', id, pinned: newPinned }) });
                              const j = await res.json().catch(() => ({}));
                              if (j?.success) await loadSubmissions();
                            } catch (e) {
                              console.warn('Submission pin failed', e);
                              alert('Submission pin failed — check console/network and ensure backend is running');
                              await loadSubmissions();
                            }
                          }} className="ml-2 text-gray-500 hover:text-yellow-500 z-20">
                            <Pin className={`w-4 h-4 ${s.pinned ? 'text-yellow-400' : ''}`} />
                          </button>

                          {/* Status selector */}
                          <select value={s.status || 'pending'} onChange={async (e) => {
                            const id = s.id || `${s.email}::${s.timestamp}`;
                            const newStatus = e.target.value;
                            // optimistic
                            setSubmissions(prev => prev.map(x => ((x.id || `${x.email}::${x.timestamp}`) === id) ? { ...x, status: newStatus } : x));
                            try {
                              const url = API_BASE ? `${API_BASE}/api/data/submissions/${encodeURIComponent(id)}` : `/api/data/submissions/${encodeURIComponent(id)}`;
                              const headers: any = { 'Content-Type': 'application/json' };
                              if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
                              const res = await csrfFetch(url, { method: 'PUT', headers, body: JSON.stringify({ status: newStatus }) });
                              const j = await res.json().catch(() => ({}));
                              if (!j?.success) throw new Error('failed');
                              await loadSubmissions();
                            } catch (err) {
                              console.warn('Submission status update failed', err);
                              alert('Status update failed — check backend');
                              await loadSubmissions();
                            }
                          }} className="p-1 border rounded">
                            <option value="pending">pending</option>
                            <option value="completed">completed</option>
                          </select>

                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              showConfirm('Delete this submission? This cannot be undone.', async () => {
                                const id = s.id || `${s.email}::${s.timestamp}`;
                                const url = API_BASE ? `${API_BASE}/api/data/submissions/${encodeURIComponent(id)}` : `/api/data/submissions/${encodeURIComponent(id)}`;
                                let lastErr = null;
                                for (let attempt = 1; attempt <= 3; attempt++) {
                                  try {
                                    const headers: any = {};
                                    if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
                                    const res = await csrfFetch(url, { method: 'DELETE', headers });
                                    const j = await res.json().catch(() => ({}));
                                    if (!j?.success) throw new Error('delete failed');
                                    await loadSubmissions();
                                    lastErr = null;
                                    break;
                                  } catch (err) {
                                    console.warn(`Delete submission attempt ${attempt} failed`, err);
                                    lastErr = err;
                                    // small backoff
                                    await new Promise(r => setTimeout(r, attempt * 300));
                                  }
                                }
                                if (lastErr) {
                                  alert('Delete failed after multiple attempts — check backend');
                                  await loadSubmissions();
                                }
                              });
                            }}
                            className="px-3 py-1 bg-red-500 text-white rounded"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 text-sm">Subject: {s.subject}</div>
                      <div className="mt-2 text-sm">Message: {s.message}</div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* Admins */}
            {activeTab === 'admins' && (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="bg-white rounded-lg shadow-md p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xl font-bold">Admin Accounts</h3>
                  <div className="flex items-center space-x-3">
                    <button onClick={() => { setShowCreateAdmin(true); setAdminMessage(null); }} className={`px-4 py-2 ${!adminToken ? 'bg-gray-300 text-gray-600' : 'bg-kastokool-neon-green text-black'} rounded`}>Create Admin</button>
                    <button onClick={loadAdmins} className="px-3 py-2 bg-gray-200 rounded">Refresh</button>
                    {/* Sign in removed from Admin panel by design */}
                  </div>
                </div>

                {/* Sign-in removed from Admin UI. Create Admin is available via the "Create Admin" button when an admin is already signed in. */}

                {adminMessage && <div className="mb-3 text-sm text-gray-700">{adminMessage}</div>}
                {adminsLoading ? <div>Loading...</div> : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="border-b"><th className="p-2">ID</th><th className="p-2">Name</th><th className="p-2">Email</th><th className="p-2">Phone</th><th className="p-2">Actions</th></tr>
                      </thead>
                      <tbody>
                        {admins.map(a => (
                          <tr key={a.id} className="border-b">
                            <td className="p-2 align-top text-sm">{a.id}</td>
                            <td className="p-2 align-top">{a.name}</td>
                            <td className="p-2 align-top">{a.email}</td>
                            <td className="p-2 align-top">{a.phone || '-'}</td>
                            <td className="p-2 align-top">
                              {/* show admin badge if isAdmin */}
                              {a.isAdmin ? <span className="inline-block px-2 py-1 bg-green-100 text-green-800 rounded text-xs mr-2">ADMIN</span> : <span className="inline-block px-2 py-1 bg-gray-100 text-gray-700 rounded text-xs mr-2">user</span>}
                              <div className="flex items-center space-x-2 mt-2">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    showConfirm('Delete this admin? This cannot be undone.', async () => {
                                      try {
                                        const base = API_BASE || '';
                                        const headers: any = {};
                                        if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
                                        // Use csrfFetch so the CSRF token and credentials are set for cookie-mode csurf
                                        const res = await authFetch(`${base}/api/users/${encodeURIComponent(a.id)}`, { method: 'DELETE', headers });
                                        const j = await res.json().catch(() => ({}));
                                        if (!res.ok && !j?.success) {
                                          throw new Error(j?.error || 'delete failed');
                                        }
                                        setAdminMessage('Deleted');
                                        await loadAdmins();
                                      } catch (err) {
                                        console.warn('Delete admin failed', err);
                                        setAdminMessage(((err as any)?.message) ? String((err as any).message) : 'Delete failed — check backend');
                                      }
                                    });
                                  }}
                                  className="px-3 py-1 bg-red-500 text-white rounded"
                                >
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Create admin modal */}
                {showCreateAdmin && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 bg-black bg-opacity-40 flex items-center justify-center z-50 p-4">
                    <div className="bg-white rounded-lg w-full max-w-md p-6">
                      <h4 className="text-lg font-bold mb-3">Create Admin</h4>
                      <div className="space-y-3">
                        <div>
                          <label className="block text-sm mb-1">Name</label>
                          <input className="w-full p-3 border rounded" value={newAdminForm.name} onChange={e => setNewAdminForm(prev => ({ ...prev, name: e.target.value }))} />
                        </div>
                        <div>
                          <label className="block text-sm mb-1">Email</label>
                          <input className="w-full p-3 border rounded" value={newAdminForm.email} onChange={e => setNewAdminForm(prev => ({ ...prev, email: e.target.value }))} />
                        </div>
                        <div>
                          <label className="block text-sm mb-1">Phone</label>
                          <input className="w-full p-3 border rounded" value={newAdminForm.phone} onChange={e => setNewAdminForm(prev => ({ ...prev, phone: e.target.value }))} />
                        </div>
                        <div>
                          <label className="block text-sm mb-1">Password</label>
                          <input type="password" className="w-full p-3 border rounded" value={newAdminForm.password} onChange={e => setNewAdminForm(prev => ({ ...prev, password: e.target.value }))} />
                        </div>
                        <div className="flex space-x-3 pt-2">
                          <button onClick={async () => {
                            // inline validation
                            const { name, email, password, phone } = newAdminForm;
                            if (!name || name.trim().length < 2) { setAdminMessage('Name must be at least 2 characters'); return; }
                            if (!email || !email.includes('@')) { setAdminMessage('Enter a valid email'); return; }
                            if (!password || password.length < 6) { setAdminMessage('Password must be 6+ chars'); return; }
                            setAdminMessage(null);
                            try {
                              const headers: any = { 'Content-Type': 'application/json' };
                              if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
                              const payload = {
                                name: name.trim(),
                                email: email.trim(),
                                password,
                                phone: phone || '',
                                role: 'admin'
                              };
                              console.debug('Create admin request', { url: `${API_BASE}/api/users`, headers, payload });
                              const res = await authFetch(`${API_BASE}/api/users`, {
                                method: 'POST',
                                headers: { ...headers, ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}) },
                                body: JSON.stringify(payload)
                              });
                              let j = {};
                              try { j = await res.json(); } catch (e) {}
                              console.debug('Create admin response', { status: res.status, ok: res.ok, body: j });
                              if (!res.ok) {
                                setAdminMessage((typeof j === 'object' && j !== null && 'error' in j) ? (j as any).error : 'Create failed');
                                return;
                              }
                              setShowCreateAdmin(false);
                              setNewAdminForm({ name: '', email: '', password: '', phone: '' });
                              setAdminMessage('Admin created');
                              await loadAdmins();
                            } catch (err) {
                              console.warn('Create admin failed', err);
                              setAdminMessage('Create failed — check backend');
                            }
                          }} className="flex-1 bg-kastokool-neon-green text-black py-2 rounded font-bold">Create</button>
                          <button onClick={() => { setShowCreateAdmin(false); setAdminMessage(null); }} className="flex-1 bg-gray-200 py-2 rounded">Cancel</button>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
                {/* Sign out button */}
                {adminToken && <div className="mt-3"><button onClick={() => { localStorage.removeItem('kastokool_admin_token'); setAdminToken(null); setAdminMessage('Signed out'); }} className="px-3 py-1 bg-gray-200 rounded">Sign out</button></div>}
              </motion.div>
            )}

            {/* Settings */}
            {activeTab === 'settings' && (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="bg-white rounded-lg shadow-md p-6">
                <h3 className="text-xl font-bold mb-4">Store Settings</h3>
                {settingsLoading ? <div>Loading...</div> : (
                  <div className="space-y-6">
                    <div>
                      <h4 className="font-semibold mb-2">Contact Info</h4>
                      <label className="block text-sm">Name</label>
                      <input value={settings.contact?.name || ''} onChange={e => setSettings((s: any) => ({ ...s, contact: { ...s.contact, name: e.target.value } }))} className="w-full p-2 border rounded mt-1" />
                      <label className="block text-sm mt-2">Address</label>
                      <input value={settings.contact?.address || ''} onChange={e => setSettings((s: any) => ({ ...s, contact: { ...s.contact, address: e.target.value } }))} className="w-full p-2 border rounded mt-1" />
                      <label className="block text-sm mt-2">Phone</label>
                      <input value={settings.contact?.phone || ''} onChange={e => setSettings((s: any) => ({ ...s, contact: { ...s.contact, phone: e.target.value } }))} className="w-full p-2 border rounded mt-1" />
                      <label className="block text-sm mt-2">Email</label>
                      <input value={settings.contact?.email || ''} onChange={e => setSettings((s: any) => ({ ...s, contact: { ...s.contact, email: e.target.value } }))} className="w-full p-2 border rounded mt-1" />
                    </div>

                    <div>
                      <h4 className="font-semibold mb-2">Social Links (JSON array of {'{platform, url}'})</h4>
                      <textarea value={JSON.stringify(settings.socials || { links: [] }, null, 2)} onChange={e => { try { const parsed = JSON.parse(e.target.value); setSettings((s: any) => ({ ...s, socials: parsed })); } catch (err) {}}} className="w-full p-2 border rounded h-40" />
                    </div>

                    <div>
                      <h4 className="font-semibold mb-2">Store Hours (JSON)</h4>
                      <textarea value={JSON.stringify(settings.hours || { hours: [] }, null, 2)} onChange={e => { try { const parsed = JSON.parse(e.target.value); setSettings((s: any) => ({ ...s, hours: parsed })); } catch (err) {}}} className="w-full p-2 border rounded h-40" />
                    </div>

                    <div className="flex space-x-3">
                      <button onClick={async () => { await csrfFetch((API_BASE || '') + '/api/data/settings', { method: 'GET' }); await loadSettings(); }} className="px-4 py-2 bg-gray-200 rounded">Reload</button>
                      <button onClick={async () => {
                        // save contact/socials/hours
                        {
                          const headers: any = { 'Content-Type': 'application/json' };
                          await csrfFetch((API_BASE || '') + '/api/data/settings/contact', { method: 'PUT', headers, body: JSON.stringify(settings.contact || {}) });
                        }
                        {
                          const headers: any = { 'Content-Type': 'application/json' };
                          await csrfFetch((API_BASE || '') + '/api/data/settings/socials', { method: 'PUT', headers, body: JSON.stringify(settings.socials || { links: [] }) });
                        }
                        {
                          const headers: any = { 'Content-Type': 'application/json' };
                          await csrfFetch((API_BASE || '') + '/api/data/settings/hours', { method: 'PUT', headers, body: JSON.stringify(settings.hours || { hours: [] }) });
                        }
                        alert('Settings saved');
                        await loadSettings();
                      }} className="px-4 py-2 bg-kastokool-neon-green text-black rounded">Save Settings</button>
                    </div>
                  </div>
                )}
              </motion.div>
            )}

            {/* Products */}
            {activeTab === 'products' && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6 }}
                className="space-y-6"
              >
                {/* Products Header */}
                <div className="bg-white rounded-lg shadow-md p-6">
                  <div className="flex flex-col md:flex-row justify-between items-center gap-4">
                    <div>
                      <h3 className="text-xl font-bold text-black">Products Management</h3>
                      <p className="text-gray-600">{filteredProducts.length} products found</p>
                    </div>
                    <div className="flex space-x-4">
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
                        <input
                          type="text"
                          placeholder="Search products..."
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          className="pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-kastokool-neon-green"
                        />
                      </div>
                      <button
                        onClick={() => setIsAddProductOpen(true)}
                        className="bg-kastokool-neon-green text-black px-6 py-2 font-bold rounded-lg hover:bg-black hover:text-white transition-colors flex items-center space-x-2"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add Product</span>
                      </button>
                      <div className="ml-4 flex items-center space-x-3">
                        <label className="flex items-center space-x-2">
                          <input type="checkbox" checked={selectAllProducts} onChange={(e) => {
                            const checked = e.target.checked;
                            setSelectAllProducts(checked);
                            if (checked) {
                              const s = new Set<string>();
                              products.forEach(p => s.add(p.id));
                              setSelectedProducts(s);
                            } else {
                              setSelectedProducts(new Set());
                            }
                          }} />
                          <span className="text-sm">Select All</span>
                        </label>
                        <button
                          disabled={selectedProducts.size === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            showConfirm(`Delete ${selectedProducts.size} selected products?`, async () => {
                              try {
                                const headers: any = { 'Content-Type': 'application/json' };
                                await csrfFetch((API_BASE || '') + '/api/products/bulk-delete', { method: 'POST', headers, body: JSON.stringify({ ids: Array.from(selectedProducts) }) });
                              } catch (err) {}
                              // reload products from localStorage or products.json
                              try {
                                const res = await csrfFetch((API_BASE || '') + '/api/products/json', { method: 'GET' });
                                const json = await res.json();
                                if (json?.products) {
                                  setProducts(json.products);
                                  persistProducts(json.products as Product[]);
                                }
                              } catch (err) {
                                // fallback to removing locally
                                const next = products.filter(p => !selectedProducts.has(p.id));
                                setProducts(next);
                                persistProducts(next);
                              }
                              setSelectedProducts(new Set());
                              setSelectAllProducts(false);
                            });
                          }}
                          className="px-3 py-2 bg-red-500 text-white rounded text-sm"
                        >
                          Delete Selected
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Products Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredProducts.map((product, index) => (
                    <motion.div
                      key={product.id}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.4, delay: index * 0.05 }}
                      className="bg-white rounded-lg shadow-md overflow-hidden relative"
                    >
                      {/* Debug: log raw stored image URL in development to help trace broken assets */}
                      {import.meta.env.MODE !== 'production' && (() => { console.debug('Admin product image', product.id, product.images?.[0]); return null; })()}
                      <img
                        src={resolveImagePath(product.images?.[0] ?? (product as any).image ?? '/assets/placeholder-product.jpg')}
                        alt={product.name || 'Product'}
                        className="w-full h-48 object-cover"
                        loading="lazy"
                        crossOrigin="anonymous"
                        onError={(e) => {
                          // prevent infinite loop in case placeholder also fails
                          const img = e.currentTarget as HTMLImageElement;
                          img.onerror = null;
                          img.src = '/assets/placeholder-product.jpg';
                        }}
                      />
                      <div className="p-4">
                        <div className="absolute right-3 top-3">
                            <input type="checkbox" checked={selectedProducts.has(product.id)} onChange={(e) => {
                            const copy = new Set(selectedProducts);
                            if (e.target.checked) copy.add(product.id); else copy.delete(product.id);
                            setSelectedProducts(copy);
                            setSelectAllProducts(copy.size === products.length);
                          }} />
                            <button type="button" title={product.pinned ? 'Unpin' : 'Pin'} onClick={async () => {
                              const pinUrl = API_BASE ? `${API_BASE}/api/data/pin` : '/api/data/pin';
                              const id = String(product.id);
                              const newPinned = !product.pinned;
                              console.debug('Pin click: products', { pinUrl, id, pinned: newPinned });
                              // optimistic functional update
                              setProducts(prev => {
                                const next = prev.map(p => p.id === product.id ? { ...p, pinned: newPinned } : p);
                                try { persistProducts(next); } catch(e){}
                                return sortPinnedFirst(next);
                              });
                              try {
                                let j: any = null;
                                try {
                                  const headers: any = { 'Content-Type': 'application/json' };
                                  const res = await authFetch(pinUrl, { method: 'POST', headers, body: JSON.stringify({ type: 'products', id, pinned: newPinned }) });
                                  j = await res.json().catch(() => ({}));
                                } catch (e) { console.warn('Product pin failed', e); }
                                if (j?.success && j.item) {
                                  setProducts(prev => prev.map(p => p.id === product.id ? { ...p, pinned: !!j.item.pinned } : p));
                                }
                              } catch (err) {
                                console.warn('Pin request failed', err);
                                alert('Pin failed — check console/network and ensure backend is running');
                                try { const r = await csrfFetch((API_BASE || '') + '/api/products/json', { method: 'GET' }); if (r.ok) { const j = await r.json(); if (j?.products) setProducts(sortPinnedFirst(j.products)); } } catch(e){}
                              }
                            }} className="ml-2 text-gray-500 hover:text-yellow-500 z-20">
                              <Pin className={`w-4 h-4 ${product.pinned ? 'text-yellow-400' : ''}`} />
                            </button>
                        </div>
                        <div className="flex justify-between items-start mb-2">
                          <h4 className="font-bold text-black line-clamp-2">{product.name}</h4>
                          <div className="flex space-x-2">
                            <button
                              onClick={() => setEditingProduct(product)}
                              className="text-blue-600 hover:text-blue-800"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteProduct(product.id)}
                              className="text-red-600 hover:text-red-800"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        <p className="text-sm text-gray-600 mb-2">{product.category}</p>
                        <div className="flex justify-between items-center">
                          <span className="font-bold text-black">Rs. {product.price.toLocaleString()}</span>
                          <span className="text-sm text-gray-500">Stock: {product.stock}</span>
                        </div>
                        {(product.featured || product.trending) && (
                          <div className="flex space-x-2 mt-2">
                            {product.featured && (
                              <span className="text-xs bg-kastokool-neon-green text-black px-2 py-1 rounded">
                                Featured
                              </span>
                            )}
                            {product.trending && (
                              <span className="text-xs bg-kastokool-electric-blue text-white px-2 py-1 rounded">
                                Trending
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            )}

            {/* Orders tab */}
            {activeTab === 'orders' && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6 }}
                className="bg-white rounded-lg shadow-md p-6"
              >
                <h3 className="text-xl font-bold mb-4">Orders Management</h3>
                <div className="overflow-x-auto" style={{ maxWidth: '100%', overflowY: 'auto', paddingBottom: 16 }}>
                  <table className="w-full text-left" style={{ minWidth: 1200, borderCollapse: 'separate', borderSpacing: 0 }}>
                    <thead className="sticky top-0 z-10 bg-white" style={{ boxShadow: '0 2px 4px rgba(0,0,0,0.03)' }}>
                      <tr className="border-b">
                        <th className="p-2 min-w-[48px] align-middle whitespace-nowrap" style={{ minWidth: 48 }}>
                          <input type="checkbox" checked={selectAllOrders} onChange={(e) => {
                            const checked = e.target.checked;
                            setSelectAllOrders(checked);
                            if (checked) {
                              const s = new Set<string>();
                              (orders || []).forEach(o => {
                                const id = o.orderId || o['Order ID'] || o['OrderID'] || o.id;
                                if (id !== null && id !== undefined) s.add(String(id));
                              });
                              setSelectedOrders(s);
                            } else {
                              setSelectedOrders(new Set());
                            }
                          }} />
                        </th>
                        <th className="p-2 min-w-[120px] align-middle whitespace-nowrap" style={{ minWidth: 120 }}>Order ID</th>
                        <th className="p-2 min-w-[140px] align-middle whitespace-nowrap" style={{ minWidth: 140 }}>Customer</th>
                        <th className="p-2 min-w-[180px] align-middle whitespace-nowrap" style={{ minWidth: 180 }}>Product</th>
                        <th className="p-2 min-w-[80px] align-middle whitespace-nowrap" style={{ minWidth: 80 }}>Size</th>
                        <th className="p-2 min-w-[60px] align-middle whitespace-nowrap" style={{ minWidth: 60 }}>Qty</th>
                        <th className="p-2 min-w-[80px] align-middle whitespace-nowrap" style={{ minWidth: 80 }}>Price</th>
                        <th className="p-2 min-w-[120px] align-middle whitespace-nowrap" style={{ minWidth: 120 }}>Location</th>
                        <th className="p-2 min-w-[120px] align-middle whitespace-nowrap" style={{ minWidth: 120 }}>Phone</th>
                        <th className="p-2 min-w-[120px] align-middle whitespace-nowrap" style={{ minWidth: 120 }}>Created By</th>
                        <th className="p-2 min-w-[140px] align-middle whitespace-nowrap" style={{ minWidth: 140 }}>Order Date</th>
                        <th className="p-2 min-w-[100px] align-middle whitespace-nowrap" style={{ minWidth: 100 }}>Status</th>
                        <th className="p-2 min-w-[100px] align-middle whitespace-nowrap" style={{ minWidth: 100 }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((o, idx) => {
                        const idVal = o.orderId || o['Order ID'] || o['OrderID'] || o.id;
                        const id = idVal != null && idVal !== undefined ? String(idVal) : null;
                        // For normalized mongo orders ensure we have unified field access
                        const productRows = Array.isArray(o.products) ? o.products : [];
                        const isStriped = idx % 2 === 1;
                        return (
                        <tr key={id} className={`border-b ${isStriped ? 'bg-gray-50' : 'bg-white'}`} style={{ verticalAlign: 'middle' }}>
                          <td className="p-2 align-middle" style={{ verticalAlign: 'middle' }}>
                            <input type="checkbox" checked={id ? selectedOrders.has(id) : false} onChange={(e) => {
                              if (!id) return;
                              const copy = new Set(selectedOrders);
                              if (e.target.checked) copy.add(id); else copy.delete(id);
                              setSelectedOrders(copy);
                              setSelectAllOrders(copy.size === (orders || []).length);
                            }} />
                          </td>
                          <td className="p-2">{id}</td>
                          <td className="p-2">{o.customerName || o['Customer Name']}</td>
                          <td className="p-2">{productRows.map(p => p.name).join(', ')}</td>
                          <td className="p-2">{productRows.map(p => p.size || '-').join(', ')}</td>
                          <td className="p-2">{Array.isArray(o.products) ? productRows.map(p => (typeof p.qty === 'number' ? p.qty : '-')).join(', ') : '-'}</td>
                          <td className="p-2">{typeof o.total === 'number' ? `Rs. ${o.total}` : '-'}</td>
                          <td className="p-2">{o.deliveryLocation || o['Delivery Address'] || '-'}</td>
                          <td className="p-2">{o.phoneNumber || o.phone || '-'}</td>
                          <td className="p-2">{o.createdBy || '-'}</td>
                          <td className="p-2">{(() => { const d = o.orderDate || o.createdAt; try { return d ? new Date(d).toLocaleString() : '-'; } catch { return '-'; } })()}</td>
                          <td className="p-2">{o.status || o['Payment Status'] || o.paymentStatus}</td>
                          <td className="p-2">
                            <div className="flex items-center space-x-2">
                              {/* ...existing actions code... */}
                            </div>
                          </td>
                          <td className="p-2">
                            <div className="flex items-center space-x-2">
                              <button title={o.pinned ? 'Unpin order' : 'Pin order'} onClick={async () => {
                                const rawId = o.orderId || o['Order ID'] || o['OrderID'] || o.id;
                                if (!rawId) return;
                                const id = String(rawId);
                                const pinUrl = API_BASE ? `${API_BASE}/api/data/pin` : '/api/data/pin';
                                // optimistic UI: mark order's pinned locally
                                const optimistic = orders.map(x => (x.orderId || x['Order ID'] || x['OrderID'] || x.id) == rawId ? { ...x, pinned: !x.pinned } : x);
                                setOrders(sortPinnedFirst(optimistic));
                                try {
                                  let j: any = null;
                                  try {
                                    const headers: any = { 'Content-Type': 'application/json' };
                                    const res = await authFetch(pinUrl, { method: 'POST', headers, body: JSON.stringify({ type: 'orders', id, pinned: !o.pinned }) });
                                    j = await res.json().catch(() => ({}));
                                  } catch (e) { console.warn('Order pin failed', e); }
                                  if (!j?.success) {
                                    // Pin failed, revert optimistic update by reloading
                                    await loadOrders();
                                  }
                                  // If successful, keep the optimistic update (don't reload)
                                } catch (e) {
                                  console.warn('Order pin failed', e);
                                  await loadOrders();
                                }
                              }} className="px-2 py-1 bg-gray-100 rounded text-sm">
                                <Pin className={`w-4 h-4 ${o.pinned ? 'text-yellow-400' : ''}`} />
                              </button>
                              <select defaultValue={o['Payment Status'] || o.paymentStatus} onChange={async (e) => {
                                const val = e.target.value;
                                  const id = o.orderId || o['Order ID'] || o['OrderID'] || o.id;
                                  {
                                    const headers: any = { 'Content-Type': 'application/json' };
                                    await csrfFetch((API_BASE || '') + `/api/order/${id}`, { method: 'PUT', headers, body: JSON.stringify({ 'Payment Status': val }) });
                                  }
                                await loadOrders();
                              }} className="p-1 border rounded">
                                <option>pending</option>
                                <option>completed</option>
                                <option>shipped</option>
                                <option>cancelled</option>
                              </select>

                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  showConfirm('Delete this order? This cannot be undone.', async () => {
                                    const id = o.orderId || o['Order ID'] || o['OrderID'] || o.id;
                                    if (!id) { alert('Cannot delete: Order ID missing'); return; }
                                    try {
                                      await csrfFetch(`${API_BASE}/api/order/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}) } });
                                      await loadOrders();
                                    } catch (err) {
                                      alert('Delete failed');
                                    }
                                  });
                                }}
                                className="px-3 py-1 bg-red-500 text-white rounded"
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      )})}
                    </tbody>
                  </table>
                  <div className="mt-3 flex items-center space-x-3">
                    <button
                      disabled={selectedOrders.size === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        showConfirm(`Delete ${selectedOrders.size} selected orders? This cannot be undone.`, async () => {
                          try {
                            const idsToDelete = Array.from(selectedOrders).filter(i => i !== null && i !== undefined);
                            await csrfFetch(`${API_BASE}/api/orders/bulk-delete`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}) }, body: JSON.stringify({ ids: idsToDelete }) });
                          } catch (err) {}
                          await loadOrders();
                        });
                      }}
                      className="px-4 py-2 bg-red-500 text-white rounded"
                    >Delete Selected</button>
                    <button onClick={() => { setSelectedOrders(new Set()); setSelectAllOrders(false); }} className="px-4 py-2 bg-gray-200 rounded">Clear Selection</button>
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'customers' && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6 }}
                className="bg-white rounded-lg shadow-md p-6"
              >
                <h3 className="text-xl font-bold text-black mb-4">Customers Management</h3>
                <div className="mb-4">
                  <input placeholder="Search customers..." className="w-full p-2 border rounded" value={customerQuery} onChange={e => setCustomerQuery(e.target.value)} />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b">
                        <th className="p-2">
                          <input type="checkbox" checked={selectAllCustomers} onChange={(e) => {
                            const checked = e.target.checked;
                            setSelectAllCustomers(checked);
                            if (checked) {
                              const s = new Set<string>();
                              (customersList || []).forEach(c => {
                                const id = c['Customer ID'] || c.id;
                                if (id) s.add(String(id));
                              });
                              setSelectedCustomers(s);
                            } else {
                              setSelectedCustomers(new Set());
                            }
                          }} />
                        </th>
                        <th className="p-2">Customer ID</th>
                        <th className="p-2">Name</th>
                        <th className="p-2">Email</th>
                        <th className="p-2">Phone</th>
                        <th className="p-2">Joined</th>
                        <th className="p-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customersList.filter(c => JSON.stringify(c).toLowerCase().includes(customerQuery.toLowerCase())).map((c) => {
                        const idVal = c['Customer ID'] || c.id;
                        const id = String(idVal);
                        const edits = customerEdits[id] || {};
                        return (
                          <tr key={id} className="border-b">
                            <td className="p-2"><input type="checkbox" checked={selectedCustomers.has(id)} onChange={(e) => {
                              const copy = new Set(selectedCustomers);
                              if (e.target.checked) copy.add(id); else copy.delete(id);
                              setSelectedCustomers(copy);
                              setSelectAllCustomers(copy.size === (customersList || []).length);
                            }} /></td>
                            <td className="p-2">{id}</td>
                            <td className="p-2">
                              <input className="w-full p-1 border rounded" value={edits['Name'] ?? c['Name'] ?? c.name} onChange={e => setCustomerEdits(prev => ({ ...prev, [id]: { ...(prev[id] || {}), Name: e.target.value } }))} />
                            </td>
                            <td className="p-2">
                              <input className="w-full p-1 border rounded" value={edits['Email'] ?? c['Email'] ?? c.email} onChange={e => setCustomerEdits(prev => ({ ...prev, [id]: { ...(prev[id] || {}), Email: e.target.value } }))} />
                            </td>
                            <td className="p-2">
                              <input className="w-full p-1 border rounded" value={edits['Phone'] ?? c['Phone'] ?? c.phone} onChange={e => setCustomerEdits(prev => ({ ...prev, [id]: { ...(prev[id] || {}), Phone: e.target.value } }))} />
                            </td>
                            <td className="p-2">{c['Date Joined'] || c.date}</td>
                            <td className="p-2">
                              <div className="flex items-center space-x-2">
                                <button disabled={savingCustomerId === id} onClick={async () => {
                                  setSavingCustomerId(id);
                                  setCustomerMessage(null);
                                    try {
                                    const updates = customerEdits[id] || {};
                                    await csrfFetch(`${API_BASE}/api/customer/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}) }, body: JSON.stringify(updates) });
                                    await loadCustomers();
                                    setCustomerEdits(prev => { const copy = { ...prev }; delete copy[id]; return copy; });
                                    setCustomerMessage('Saved');
                                  } catch (err) {
                                    setCustomerMessage('Save failed');
                                  } finally {
                                    setSavingCustomerId(null);
                                  }
                                }} className="px-3 py-1 bg-kastokool-neon-green rounded">{savingCustomerId === id ? 'Saving...' : 'Save'}</button>

                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    showConfirm('Delete this customer? This action cannot be undone.', async () => {
                                      try {
                                        setCustomerMessage(null);
                                        const headers: any = {};
                                        if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
                                        const res = await csrfFetch((API_BASE || '') + `/api/customer/${id}`, { method: 'DELETE', headers });
                                        let body: any = null;
                                        try { body = await res.json().catch(() => null); } catch (e) { body = null; }
                                        if (!res.ok) {
                                          console.warn('Delete customer failed', { status: res.status, body });
                                          throw new Error(body?.error || `Delete failed (status ${res.status})`);
                                        }
                                        await loadCustomers();
                                        setCustomerEdits(prev => { const copy = { ...prev }; delete copy[id]; return copy; });
                                        setCustomerMessage('Deleted');
                                      } catch (err) {
                                        console.warn('Delete customer error', err);
                                        setCustomerMessage('Delete failed — check console');
                                      }
                                    });
                                  }}
                                  className="px-3 py-1 bg-red-500 text-white rounded"
                                >
                                  Delete
                                </button>
                                  <button type="button" title={c.pinned ? 'Unpin customer' : 'Pin customer'} onClick={async () => {
                                    if (!id) return;
                                    const pinUrl = API_BASE ? `${API_BASE}/api/data/pin` : '/api/data/pin';
                                    const idStr = String(id);
                                    const newPinned = !c.pinned;
                                    console.debug('Pin click: customers', { pinUrl, id: idStr, pinned: newPinned });
                                    setCustomersList(prev => prev.map(x => (x['Customer ID'] || x.id) == id ? { ...x, pinned: newPinned } : x));
                                    try {
                                      let j: any = null;
                                      try {
                                        const headers: any = { 'Content-Type': 'application/json' };
                                        const res = await authFetch(pinUrl, { method: 'POST', headers, body: JSON.stringify({ type: 'customers', id: idStr, pinned: newPinned }) });
                                        j = await res.json().catch(() => ({}));
                                      } catch (e) { console.warn('Customer pin failed', e); }
                                      if (j?.success) await loadCustomers();
                                    } catch (e) {
                                      console.warn('Customer pin failed', e);
                                      alert('Customer pin failed — check console/network and ensure backend is running');
                                      await loadCustomers();
                                    }
                                  }} className="px-3 py-1 bg-gray-100 rounded z-20">
                                    <Pin className={`w-4 h-4 ${c.pinned ? 'text-yellow-400' : 'text-gray-500'}`} />
                                  </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <div className="mt-3 flex items-center space-x-3">
                    <button
                      disabled={selectedCustomers.size === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        showConfirm(`Delete ${selectedCustomers.size} selected customers? This cannot be undone.`, async () => {
                          try {
                            const headers: any = { 'Content-Type': 'application/json' };
                            if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
                            await csrfFetch(`${API_BASE}/api/customers/bulk-delete`, { method: 'POST', headers, body: JSON.stringify({ ids: Array.from(selectedCustomers) }) });
                          } catch (err) {}
                          await loadCustomers();
                        });
                      }}
                      className="px-4 py-2 bg-red-500 text-white rounded"
                    >Delete Selected</button>
                    <button onClick={() => { setSelectedCustomers(new Set()); setSelectAllCustomers(false); }} className="px-4 py-2 bg-gray-200 rounded">Clear Selection</button>
                  </div>
                </div>
                {customerMessage && <div className="mt-3 text-sm text-gray-600">{customerMessage}</div>}
              </motion.div>
            )}
          </div>
        </div>
      </div>

          {/* Global Confirm modal (always mounted) */}
          {isDeleteConfirmOpen && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-40 p-4">
              <div className="bg-white rounded-lg w-full max-w-md p-6">
                <div className="text-sm text-gray-800">{confirmState.message}</div>
                <div className="mt-4 flex justify-end space-x-3">
                  <button onClick={() => { closeConfirm(); }} className="px-4 py-2 bg-gray-200 rounded">Cancel</button>
                  <button onClick={async () => {
                    try {
                      if (confirmState.onConfirm) await confirmState.onConfirm();
                    } catch (err) {
                      console.warn('Confirm action failed', err);
                    } finally {
                      closeConfirm();
                    }
                  }} className="px-4 py-2 bg-red-500 text-white rounded">Confirm</button>
                </div>
              </div>
            </motion.div>
          )}

          {/* Product Forms */}
      {isAddProductOpen && (
        <ProductForm
          onSave={handleAddProduct}
          onCancel={() => setIsAddProductOpen(false)}
        />
      )}

      {editingProduct && (
        <ProductForm
          product={editingProduct}
          onSave={(productData) => {
            const updated = products.map(p => 
              p.id === editingProduct.id ? { ...productData, id: editingProduct.id } : p
            );
            setProducts(updated);
            persistProducts(updated);
            setEditingProduct(null);
          }}
          onCancel={() => setEditingProduct(null)}
        />
      )}
    </div>
  );
};

export default AdminPage;
