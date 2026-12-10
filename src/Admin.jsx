import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, ArrowRight, BadgeCheck, BarChart3, CakeSlice, Check,
  ChevronDown, ChevronRight, CreditCard, DoorOpen, Download, Filter, MapPin,
  MessageCircle, Minus, PackageCheck, Pencil, Phone, Plus, Save,
  Search, Settings2, ShieldCheck, ShoppingBag, Sparkles, Store, Users, X
} from "lucide-react";
import { api, fetchSessionUser } from "./api.js";
import { downloadCsv } from "./csv.js";
import { Brand, PasswordInput, minimumIndiaDateTime, money, nextStatus, statusNames } from "./shared.jsx";

const CUSTOMER_MESSAGE_TEMPLATES = [
  { id: "ready", label: "Order ready", text: "Hi! Your order from Chanda Bakery is ready for pickup." },
  { id: "thanks", label: "Thank you", text: "Thank you for ordering from Chanda Bakery! We hope you loved it." },
  { id: "winback", label: "We miss you", text: "It's been a while! Come celebrate your next occasion with Chanda Bakery." }
];

export default function Admin({ products }) {
  const [authenticated, setAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [setupRequired, setSetupRequired] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [mfaStep, setMfaStep] = useState(null);
  const [mfaEnrollment, setMfaEnrollment] = useState(null);
  const [mfaCode, setMfaCode] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [view, setView] = useState("overview");
  const [orders, setOrders] = useState([]);
  const [applications, setApplications] = useState([]);
  const [teamRequests, setTeamRequests] = useState([]);
  const [staff, setStaff] = useState([]);
  const [stats, setStats] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [adminProducts, setAdminProducts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [message, setMessage] = useState("");
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "", role: "staff" });
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      api("/api/auth/status"),
      api("/api/auth/mfa/pending"),
      fetchSessionUser().catch(() => null)
    ]).then(([status, pendingMfa, sessionUser]) => {
      if (!active) return;
      setSetupRequired(status.setupRequired);
      if (status.setupRequired) {
        setAuthMode("signup");
        setAuthForm((current) => ({ ...current, role: "owner" }));
      }
      setMfaStep(pendingMfa.mfaStep);
      if (sessionUser && ["owner", "staff"].includes(sessionUser.role)) {
        setCurrentUser(sessionUser);
        setAuthenticated(true);
      } else if (sessionUser) {
        setAuthError("This is a customer account. Sign in with an owner or staff account.");
      }
    }).catch((err) => {
      if (active) setAuthError(err.message);
    }).finally(() => {
      if (active) setAuthLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (mfaStep !== "setup") {
      setMfaEnrollment(null);
      return undefined;
    }
    let active = true;
    api("/api/auth/mfa/enrollment").then((enrollment) => {
      if (active) setMfaEnrollment(enrollment);
    }).catch((err) => {
      if (active) setAuthError(err.message);
    });
    return () => { active = false; };
  }, [mfaStep]);

  const isOwner = currentUser?.role === "owner";
  const refresh = useCallback(async () => {
    if (!authenticated || !currentUser) return;
    setLoading(true);
    setError("");
    try {
      const baseRequests = [
        api("/api/admin/orders"),
        api("/api/admin/stats"),
        api("/api/admin/products")
      ];
      if (currentUser.role === "owner") {
        const optionalGet = (path, fallbackValue) => api(path).catch((requestError) => {
          if (requestError.status === 404) return fallbackValue;
          throw requestError;
        });
        baseRequests.push(
          optionalGet("/api/admin/owner-applications", []),
          optionalGet("/api/admin/team-requests", []),
          optionalGet("/api/admin/analytics?days=30", null),
          optionalGet("/api/admin/staff", [])
        );
      }
      const [orderData, statsData, productData, applicationData = [], teamData = [], analyticsData = null, staffData = []] = await Promise.all(baseRequests);
      setOrders(orderData);
      setStats(statsData);
      setAdminProducts(productData);
      setApplications(applicationData);
      setTeamRequests(teamData);
      setAnalytics(analyticsData);
      setStaff(staffData);
    } catch (err) {
      setError(err.message);
      if (err.message.includes("sign in") || err.message.includes("owner") || err.message.includes("staff")) setAuthenticated(false);
    } finally {
      setLoading(false);
    }
  }, [authenticated, currentUser]);
  useEffect(() => { refresh(); }, [refresh]);

  const authenticate = async (event) => {
    event.preventDefault();
    setAuthError("");
    setAuthNotice("");
    setAuthBusy(true);
    try {
      if (authMode === "signup") {
        const created = await api("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            name: authForm.name,
            email: authForm.email,
            password: authForm.password,
            role: authForm.role
          })
        });
        if (!created.pendingApproval && created.user?.role === "owner") {
          setSetupRequired(false);
        }
        setAuthMode("login");
        setAuthForm((current) => ({ ...current, password: "" }));
        setAuthNotice(created.pendingApproval
          ? `Your ${authForm.role} account was created with your password. An existing owner must approve access before your first sign-in.`
          : "Account created! Sign in with your email and password.");
        return;
      }
      const data = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: authForm.email, password: authForm.password })
      });
      if (!["owner", "staff"].includes(data.user.role)) {
        await api("/api/auth/logout", { method: "POST" });
        setAuthError("This is a customer account. Use My account or sign up as staff/owner.");
        return;
      }
      if (data.mfaStep) {
        setMfaStep(data.mfaStep);
        setAuthForm((current) => ({ ...current, password: "" }));
        return;
      }
      setCurrentUser(data.user);
      setAuthenticated(true);
    } catch (err) { setAuthError(err.message); }
    finally { setAuthBusy(false); }
  };

  const verifyOwnerMfa = async (event) => {
    event.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    try {
      const endpoint = mfaStep === "setup" ? "/api/auth/mfa/enable" : "/api/auth/mfa/verify";
      const data = await api(endpoint, { method: "POST", body: JSON.stringify({ code: mfaCode }) });
      setMfaStep(null);
      setMfaCode("");
      setCurrentUser(data.user);
      setAuthenticated(true);
    } catch (err) { setAuthError(err.message); }
    finally { setAuthBusy(false); }
  };

  const updateStatus = async (order, status) => {
    setError("");
    try {
      await api(`/api/admin/orders/${order.id}/status`, { method: "PATCH", body: JSON.stringify({ status }) });
      await refresh();
      setMessage(`${order.public_id} moved to ${statusNames[status].toLowerCase()}`);
      window.setTimeout(() => setMessage(""), 2400);
    } catch (err) { setError(err.message); }
  };

  const reviewApplication = async (application, decision) => {
    setError("");
    try {
      await api(`/api/admin/owner-applications/${application.id}`, {
        method: "PATCH",
        body: JSON.stringify({ decision })
      });
      await refresh();
      setMessage(decision === "approved" ? `${application.name}'s access was approved.` : "Application declined.");
      window.setTimeout(() => setMessage(""), 2600);
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const reviewTeamRequest = async (member, decision) => {
    setError("");
    try {
      await api(`/api/admin/team-requests/${member.id}`, {
        method: "PATCH",
        body: JSON.stringify({ decision })
      });
      await refresh();
      setMessage(decision === "approved" ? `${member.name} can now sign in as ${member.role}.` : "Team request declined.");
      window.setTimeout(() => setMessage(""), 2600);
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const logout = async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
      setAuthenticated(false);
      setCurrentUser(null);
      setOrders([]);
      setStats(null);
      setApplications([]);
      setTeamRequests([]);
      setAnalytics(null);
      setAdminProducts([]);
      setStaff([]);
      setView("overview");
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  if (authLoading) return <div className="admin-loading"><span className="loader" />Opening the bakery...</div>;
  if (!authenticated) return <TeamAuth setupRequired={setupRequired} mode={authMode} setMode={(nextMode) => { setAuthMode(nextMode); setAuthError(""); }} form={authForm} setForm={setAuthForm} onSubmit={authenticate} error={authError} notice={authNotice} mfaStep={mfaStep} enrollment={mfaEnrollment} code={mfaCode} setCode={setMfaCode} onMfaSubmit={verifyOwnerMfa} busy={authBusy} />;

  const filteredOrders = orders.filter((order) => statusFilter === "all" || order.status === statusFilter);
  const pendingAccessCount = teamRequests.length + applications.length;
  const navItems = [
    ["overview", "Overview", Store],
    ...(isOwner ? [["analytics", "Analytics", BarChart3]] : []),
    ["orders", "Orders", PackageCheck],
    ["customers", "Customers", Users],
    ["pos", "Counter sale", CreditCard],
    ...(isOwner ? [["applications", "Team access", ShieldCheck]] : []),
    ["menu", "Menu & prices", CakeSlice],
    ...(isOwner ? [["settings", "Order settings", Settings2]] : [])
  ];

  return <div className="admin-shell">
    <aside className="admin-sidebar"><Brand /><div className="admin-side-label">WORKSPACE</div><nav className="admin-nav">{navItems.map(([key, label, Icon]) => <button key={key} title={label} aria-label={label} className={view === key ? "admin-nav-item selected" : "admin-nav-item"} onClick={() => setView(key)}><Icon size={17} />{label}{key === "orders" && orders.filter((order) => !["completed", "cancelled"].includes(order.status)).length > 0 && <span className="nav-count">{orders.filter((order) => !["completed", "cancelled"].includes(order.status)).length}</span>}{key === "applications" && pendingAccessCount > 0 && <span className="nav-count">{pendingAccessCount}</span>}</button>)}</nav><div className="sidebar-bottom"><div className="online-indicator"><span /> Bakery workspace ready</div><button className="signout-button" onClick={logout}><DoorOpen size={16} /> Sign out</button></div></aside>
    <main className="admin-main"><header className="admin-topbar"><div><a href="/" className="back-to-store"><ArrowLeft size={15} /> Customer storefront</a><span className="topbar-divider">/</span><span>Bakery workspace</span></div><div className="admin-user-menu"><button type="button" className="admin-user" onClick={() => setUserMenuOpen((open) => !open)} aria-haspopup="menu" aria-expanded={userMenuOpen}><span className="user-avatar">{(currentUser?.name || "C").slice(0, 1).toUpperCase()}</span><span><strong>{currentUser?.name || "Chanda Bakery"}</strong><small>{isOwner ? "Owner account" : "Staff account"}</small></span><ChevronDown size={15} /></button>{userMenuOpen && <>
      <button type="button" className="admin-user-menu-backdrop" aria-label="Close menu" onClick={() => setUserMenuOpen(false)} />
      <div className="admin-user-dropdown" role="menu">
        <div className="admin-user-dropdown-email">{currentUser?.email}</div>
        <button type="button" role="menuitem" onClick={() => { setUserMenuOpen(false); logout(); }}><DoorOpen size={15} /> Sign out</button>
      </div>
    </>}</div></header>
      <div className="admin-content">
        {error && <div className="admin-error" role="alert">{error}<button onClick={() => setError("")}><X size={15} /></button></div>}
        {message && <div className="admin-toast"><Check size={15} />{message}</div>}
        {view === "overview" && <Overview stats={stats} analytics={analytics} orders={orders} setView={setView} loading={loading} isOwner={isOwner} pendingAccessCount={pendingAccessCount} staffCount={staff.length} />}
        {view === "analytics" && isOwner && <AnalyticsView />}
        {view === "orders" && <OrdersView orders={filteredOrders} statusFilter={statusFilter} setStatusFilter={setStatusFilter} onAdvance={updateStatus} loading={loading} onRefresh={refresh} />}
        {view === "customers" && <CustomersView />}
        {view === "pos" && <PosView products={products} onCreated={async () => { await refresh(); setView("orders"); setMessage("Your counter order was added to the order board."); window.setTimeout(() => setMessage(""), 2600); }} />}
        {view === "applications" && isOwner && <TeamAccessView teamRequests={teamRequests} onReviewTeam={reviewTeamRequest} applications={applications} onReviewApplication={reviewApplication} staff={staff} />}
        {view === "menu" && <MenuView products={adminProducts} onProductsUpdated={setAdminProducts} isOwner={isOwner} />}
        {view === "settings" && isOwner && <OperationsSettingsView />}
      </div>
    </main>
  </div>;
}

function AnalyticsView() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    api(`/api/admin/analytics?days=${days}`).then((result) => {
      if (active) setData(result);
    }).catch((requestError) => {
      if (active) setError(requestError.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [days]);
  const dailySales = useMemo(() => {
    const values = new Map((data?.salesByDay || []).map((item) => [item.date, item]));
    return Array.from({ length: days }, (_, index) => {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() - (days - index - 1));
      const key = date.toISOString().slice(0, 10);
      return values.get(key) || { date: key, orders: 0, booked_sales: 0 };
    });
  }, [data, days]);
  const peakSales = Math.max(1, ...dailySales.map((item) => item.booked_sales || 0));
  return <>
    <div className="admin-page-heading"><div><span className="eyebrow">KNOW WHAT'S WORKING</span><h1>Bakery analytics</h1><p>Order and sales trends based on the records in your workspace.</p></div><label className="period-picker">Period<select value={days} onChange={(event) => setDays(Number(event.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></label></div>
    {error && <div className="form-error" role="alert">{error}</div>}
    {loading && !data ? <div className="table-state"><span className="loader" />Loading bakery analytics...</div> : data && <>
      <div className="stat-grid analytics-kpis">{[
        [ShoppingBag, "Orders placed", data.summary.orders, `${days}-day period`, "pink"],
        [CreditCard, "Booked sales", money(data.summary.bookedSales), "Excludes cancelled orders", "cream"],
        [CakeSlice, "Average order value", money(data.summary.averageOrderValue), "Booked sales per active order", "sage"],
        [Users, "Repeat customers", `${data.summary.repeatCustomerRate}%`, `${data.summary.repeatCustomers} of ${data.summary.activeCustomers} customers`, "lavender"]
      ].map(([Icon, title, value, note, tint]) => <div className="stat-card" key={title}><div className={`stat-icon ${tint}`}><Icon size={18} /></div><span className="stat-title">{title}</span><strong>{value}</strong><small>{note}</small></div>)}</div>
      <div className="analytics-panels">
        <section className="analytics-panel sales-chart-panel"><div className="analytics-panel-heading"><div><h2>Booked sales</h2><p>Daily order value · {data.from} to today</p></div><BarChart3 size={18} /></div><div className="sales-chart" aria-label="Daily booked sales chart">{dailySales.map((item) => <div className="sales-bar-column" key={item.date} title={`${item.date}: ${money(item.booked_sales)}`}><span style={{ height: `${Math.max(3, (item.booked_sales / peakSales) * 100)}%` }} /><small>{days === 7 ? item.date.slice(5) : item.date.slice(8)}</small></div>)}</div></section>
        <section className="analytics-panel"><div className="analytics-panel-heading"><div><h2>Top cakes</h2><p>By booked sales</p></div><CakeSlice size={18} /></div>{data.topProducts.length ? data.topProducts.map((product) => <div className="analytics-list-row" key={product.product_name}><span><strong>{product.product_name}</strong><small>{product.quantity} sold</small></span><b>{money(product.sales)}</b></div>) : <p className="analytics-empty">No non-cancelled product sales in this period yet.</p>}</section>
        <section className="analytics-panel"><div className="analytics-panel-heading"><div><h2>Order channels</h2><p>Where orders came from</p></div><Store size={18} /></div>{data.salesByChannel.length ? data.salesByChannel.map((channel) => <div className="analytics-list-row" key={channel.source}><span><strong className="capitalize">{channel.source}</strong><small>{channel.orders} orders</small></span><b>{money(channel.booked_sales)}</b></div>) : <p className="analytics-empty">Your channel breakdown will appear here.</p>}</section>
        <section className="analytics-panel"><div className="analytics-panel-heading"><div><h2>Order outcomes</h2><p>All orders in this period</p></div><PackageCheck size={18} /></div><div className="analytics-outcomes"><span><strong>{data.summary.completedOrders}</strong><small>Completed</small></span><span><strong>{data.summary.cancelledOrders}</strong><small>Cancelled</small></span><span><strong>{Math.max(0, data.summary.orders - data.summary.completedOrders - data.summary.cancelledOrders)}</strong><small>In progress</small></span></div></section>
      </div>
    </>}
  </>;
}

function CustomersView() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("");
  const [sort, setSort] = useState("lastOrderAt");
  const [dir, setDir] = useState("desc");
  const [customers, setCustomers] = useState([]);
  const [selected, setSelected] = useState(null);
  const [notes, setNotes] = useState("");
  const [tags, setTags] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkTag, setBulkTag] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [templateId, setTemplateId] = useState(CUSTOMER_MESSAGE_TEMPLATES[0].id);
  const loadCustomers = useCallback(async (overrides = {}) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        search: overrides.search ?? search,
        tag: overrides.tag ?? tag,
        sort: overrides.sort ?? sort,
        dir: overrides.dir ?? dir
      });
      const result = await api(`/api/admin/customers?${params.toString()}`);
      setCustomers(result);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [search, tag, sort, dir]);
  useEffect(() => { loadCustomers(); }, [loadCustomers]);
  const openCustomer = async (customer) => {
    setSelected({ customer, orders: [] });
    try {
      const details = await api(`/api/admin/customers/${customer.id}`);
      setSelected(details);
      setNotes(details.customer.notes || "");
      setTags(details.customer.tags.join(", "));
    } catch (requestError) {
      setError(requestError.message);
    }
  };
  const saveCustomer = async (event) => {
    event.preventDefault();
    setError("");
    try {
      const response = await api(`/api/admin/customers/${selected.customer.id}`, {
        method: "PATCH",
        body: JSON.stringify({ notes, tags: [...new Set(tags.split(",").map((tag) => tag.trim()).filter(Boolean))] })
      });
      setSelected((current) => ({ ...current, customer: response.customer }));
      setNotice("Customer notes saved.");
      window.setTimeout(() => setNotice(""), 2200);
      await loadCustomers();
    } catch (requestError) {
      setError(requestError.message);
    }
  };
  const toggleSelected = (id) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const runBulkTag = async (action) => {
    if (!bulkTag.trim()) return;
    setBulkBusy(true);
    setError("");
    try {
      await api("/api/admin/customers/bulk-tag", {
        method: "POST",
        body: JSON.stringify({ ids: [...selectedIds], tag: bulkTag.trim(), action })
      });
      setNotice(`Tag ${action === "add" ? "added to" : "removed from"} ${selectedIds.size} customer${selectedIds.size === 1 ? "" : "s"}.`);
      window.setTimeout(() => setNotice(""), 2200);
      setSelectedIds(new Set());
      setBulkTag("");
      await loadCustomers();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBulkBusy(false);
    }
  };
  const exportCustomersCsv = () => {
    downloadCsv(
      `chanda-bakery-customers-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Name", "Phone", "Email", "Tags", "Orders", "Lifetime value", "Last order"],
      customers.map((item) => [item.name, item.phone, item.email || "", item.tags.join("; "), item.orderCount, item.lifetimeValue, item.lastOrderAt || ""])
    );
  };
  const availableTags = useMemo(() => [...new Set(customers.flatMap((item) => item.tags))].sort(), [customers]);
  const customer = selected?.customer;
  const contactDigits = customer?.phone.replace(/\D/g, "");
  const favouriteItems = useMemo(() => {
    const counts = new Map();
    for (const order of selected?.orders || []) {
      for (const item of order.items) counts.set(item.product_name, (counts.get(item.product_name) || 0) + item.quantity);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [selected]);
  const orderTrend = useMemo(() => {
    const now = Date.now();
    const within = (days) => (selected?.orders || []).filter((order) => now - new Date(order.created_at).getTime() < days * 86400000 && order.status !== "cancelled").length;
    return { last30: within(30), prior30: within(60) - within(30) };
  }, [selected]);
  const activeTemplate = CUSTOMER_MESSAGE_TEMPLATES.find((item) => item.id === templateId) || CUSTOMER_MESSAGE_TEMPLATES[0];
  return <>
    <div className="admin-page-heading"><div><span className="eyebrow">PEOPLE BEHIND THE CELEBRATIONS</span><h1>Customer book</h1><p>Order history and useful notes, kept together for thoughtful manual follow-up.</p></div><div className="admin-page-actions"><button className="button button-outline" onClick={exportCustomersCsv} disabled={!customers.length}><Download size={14} /> Export CSV</button><span className="menu-count">{customers.length} CUSTOMERS</span></div></div>
    {error && <div className="admin-error" role="alert">{error}<button onClick={() => setError("")}><X size={15} /></button></div>}
    {notice && <div className="account-notice"><Check size={15} />{notice}</div>}
    <div className="crm-layout">
      <section className="crm-list-panel">
        <form className="crm-search" onSubmit={(event) => { event.preventDefault(); setSearch(query); loadCustomers({ search: query }); }}><label className="search-field"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, phone or email" /></label><button className="button button-outline">Search</button></form>
        <div className="crm-filters-bar">
          <select value={tag} onChange={(event) => { setTag(event.target.value); loadCustomers({ tag: event.target.value }); }}>
            <option value="">All tags</option>
            {availableTags.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <select value={sort} onChange={(event) => { setSort(event.target.value); loadCustomers({ sort: event.target.value }); }}>
            <option value="lastOrderAt">Last order</option>
            <option value="name">Name</option>
            <option value="orderCount">Orders</option>
            <option value="lifetimeValue">Lifetime value</option>
          </select>
          <button type="button" className="button button-outline" onClick={() => { const next = dir === "asc" ? "desc" : "asc"; setDir(next); loadCustomers({ dir: next }); }}>{dir === "asc" ? "↑ Asc" : "↓ Desc"}</button>
        </div>
        {selectedIds.size > 0 && <div className="crm-bulk-toolbar">
          <span>{selectedIds.size} selected</span>
          <input value={bulkTag} onChange={(event) => setBulkTag(event.target.value)} placeholder="Tag name" maxLength={30} />
          <button type="button" className="button button-outline" disabled={!bulkTag.trim() || bulkBusy} onClick={() => runBulkTag("add")}>Add tag</button>
          <button type="button" className="button button-outline" disabled={!bulkTag.trim() || bulkBusy} onClick={() => runBulkTag("remove")}>Remove tag</button>
          <button type="button" className="button button-quiet" onClick={() => setSelectedIds(new Set())}>Clear selection</button>
        </div>}
        <div className="crm-customer-list">{loading ? <div className="table-state"><span className="loader" />Loading customers...</div> : customers.map((item) => <button className={`crm-customer-row ${customer?.id === item.id ? "selected" : ""}`} key={item.id} onClick={() => openCustomer(item)}><label className="crm-row-select" onClick={(event) => event.stopPropagation()}><input type="checkbox" checked={selectedIds.has(item.id)} onChange={() => toggleSelected(item.id)} /></label><span className="crm-avatar">{item.name.slice(0, 1).toUpperCase()}</span><span className="crm-customer-name"><strong>{item.name}</strong><small>{item.phone} · {item.orderCount} orders</small></span><b>{money(item.lifetimeValue)}</b></button>)}{!loading && customers.length === 0 && <div className="crm-empty"><Users size={23} /><strong>No customers found</strong><span>Customers appear here after their first order.</span></div>}</div>
      </section>
      {customer ? <section className="crm-detail-panel">
        <div className="crm-profile-heading"><span className="crm-avatar large">{customer.name.slice(0, 1).toUpperCase()}</span><div><h2>{customer.name}</h2><p>{customer.email || "No email recorded"}</p></div><div className="crm-contact-actions"><a className="button button-outline" href={`tel:${customer.phone}`}><Phone size={14} /> Call</a></div></div>
        <div className="crm-metrics"><span><strong>{customer.orderCount}</strong><small>Orders</small></span><span><strong>{money(customer.lifetimeValue)}</strong><small>Lifetime value</small></span><span><strong>{customer.lastOrderAt ? new Date(customer.lastOrderAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—"}</strong><small>Last order</small></span></div>
        <section className="analytics-panel">
          <div className="analytics-panel-heading"><div><h2>Favourite items</h2><p>Most ordered by this customer</p></div></div>
          {favouriteItems.length ? favouriteItems.map(([name, quantity]) => <div className="analytics-list-row" key={name}><span><strong>{name}</strong></span><b>{quantity}×</b></div>) : <p className="analytics-empty">No linked orders yet.</p>}
        </section>
        <section className="analytics-panel">
          <div className="analytics-panel-heading"><div><h2>Recent trend</h2><p>Orders placed, excluding cancellations</p></div></div>
          <div className="analytics-list-row"><span><strong>Last 30 days</strong></span><b>{orderTrend.last30}</b></div>
          <div className="analytics-list-row"><span><strong>Prior 30 days</strong></span><b>{orderTrend.prior30}</b></div>
        </section>
        <div className="crm-contact-actions crm-message-actions">
          <select value={templateId} onChange={(event) => setTemplateId(event.target.value)}>
            {CUSTOMER_MESSAGE_TEMPLATES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          {contactDigits?.length >= 7 && <a className="button button-outline" href={`https://wa.me/${contactDigits}?text=${encodeURIComponent(activeTemplate.text)}`} target="_blank" rel="noreferrer"><MessageCircle size={14} /> WhatsApp</a>}
          <a className="button button-outline" href={`sms:${customer.phone}?body=${encodeURIComponent(activeTemplate.text)}`}><Phone size={14} /> SMS</a>
        </div>
        <form className="crm-notes-form" onSubmit={saveCustomer}><label>Team notes<textarea rows="3" maxLength="2000" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Remember a favourite flavour or useful order detail..." /></label><label>Tags <span>(comma separated)</span><input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="Regular, birthday, custom cake" /></label><button className="button button-primary"><Save size={14} /> Save customer notes</button></form>
        <div className="crm-order-history"><h3>Order history</h3>{selected.orders.length ? selected.orders.map((order) => <article className="crm-order-row" key={order.id}><div><strong>{order.public_id}</strong><small>{new Date(order.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} · {order.items.map((item) => `${item.product_name} (${item.weight})`).join(", ")}</small></div><span className={`status-pill status-${order.status}`}>{statusNames[order.status]}</span><b>{money(order.total)}</b></article>) : <p className="analytics-empty">No linked orders yet.</p>}</div>
      </section> : <section className="crm-detail-panel crm-detail-empty"><Users size={27} /><strong>Choose a customer</strong><span>Open a profile to see order history and save helpful notes.</span></section>}
    </div>
  </>;
}

function OperationsSettingsView() {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    api("/api/admin/settings").then((value) => {
      if (active) setSettings(value);
    }).catch((requestError) => {
      if (active) setError(requestError.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);
  const set = (key, value) => setSettings((current) => ({ ...current, [key]: value }));
  const updateZone = (index, key, value) => set("deliveryZones", settings.deliveryZones.map((zone, zoneIndex) => zoneIndex === index ? { ...zone, [key]: value } : zone));
  const save = async (event) => {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const updated = await api("/api/admin/settings", { method: "PUT", body: JSON.stringify(settings) });
      setSettings(updated);
      setNotice("Order settings saved.");
      window.setTimeout(() => setNotice(""), 2400);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };
  if (loading) return <div className="table-state"><span className="loader" />Loading order settings...</div>;
  if (!settings) return <div className="form-error" role="alert">{error || "Order settings could not be loaded."}</div>;
  return <>
    <div className="admin-page-heading"><div><span className="eyebrow">YOUR RULES, YOUR CALL</span><h1>Order settings</h1><p>Only offer pickup, delivery areas and lead times that the bakery can support.</p></div><span className="menu-count">OWNER CONTROLLED</span></div>
    {error && <div className="admin-error" role="alert">{error}<button onClick={() => setError("")}><X size={15} /></button></div>}
    {notice && <div className="account-notice"><Check size={15} />{notice}</div>}
    <form className="settings-form" onSubmit={save}>
      <section className="settings-panel"><div className="settings-panel-heading"><div><h2>Ways to receive orders</h2><p>Delivery remains off until you configure one or more postcodes.</p></div><Settings2 size={19} /></div>
        <label className="settings-toggle"><span><strong>Pickup orders</strong><small>Allow customers to place pickup requests online.</small></span><input type="checkbox" checked={settings.pickupEnabled} onChange={(event) => set("pickupEnabled", event.target.checked)} /></label>
        <label className="settings-toggle"><span><strong>Delivery orders</strong><small>Only enabled delivery postcodes will be accepted.</small></span><input type="checkbox" checked={settings.deliveryEnabled} onChange={(event) => set("deliveryEnabled", event.target.checked)} /></label>
        <div className="settings-number-grid"><label>Minimum preparation time <span>(hours · 0 means no minimum)</span><input type="number" min="0" max="168" value={settings.minimumLeadTimeHours} onChange={(event) => set("minimumLeadTimeHours", Number(event.target.value))} /></label><label>Daily order capacity <span>(orders · 0 means unlimited)</span><input type="number" min="0" max="1000" value={settings.maximumOrdersPerDay} onChange={(event) => set("maximumOrdersPerDay", Number(event.target.value))} /></label></div>
      </section>
      <section className="settings-panel"><div className="settings-panel-heading"><div><h2>Delivery areas</h2><p>Set exact postcodes, delivery fees and minimum basket totals. No areas are assumed.</p></div><MapPin size={19} /></div>
        <div className="delivery-zone-list">{settings.deliveryZones.map((zone, index) => <div className="delivery-zone-row" key={`${zone.postalCode}-${index}`}><label>Postal code<input inputMode="numeric" maxLength="6" value={zone.postalCode} onChange={(event) => updateZone(index, "postalCode", event.target.value.replace(/\D/g, "").slice(0, 6))} /></label><label>Delivery fee (₹)<input type="number" min="0" value={zone.fee} onChange={(event) => updateZone(index, "fee", Number(event.target.value))} /></label><label>Minimum order (₹)<input type="number" min="0" value={zone.minimumOrder} onChange={(event) => updateZone(index, "minimumOrder", Number(event.target.value))} /></label><button type="button" className="icon-button zone-remove" onClick={() => set("deliveryZones", settings.deliveryZones.filter((_, zoneIndex) => zoneIndex !== index))} aria-label={`Remove postcode ${zone.postalCode}`}><X size={17} /></button></div>)}</div>
        <button type="button" className="button button-outline" onClick={() => set("deliveryZones", [...settings.deliveryZones, { postalCode: "", fee: 0, minimumOrder: 0 }])}><Plus size={14} /> Add delivery postcode</button>
      </section>
      <div className="settings-save-row"><p>Customers will see the current options at checkout. All delivery rules are also checked by the server.</p><button className="button button-primary" disabled={saving}><Save size={15} />{saving ? "Saving settings…" : "Save order settings"}</button></div>
    </form>
  </>;
}

function TeamAuth({ setupRequired, mode, setMode, form, setForm, onSubmit, error, notice, mfaStep, enrollment, code, setCode, onMfaSubmit, busy }) {
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const isSignup = mode === "signup";
  return <div className="auth-page">
    <div className="auth-brand"><Brand /></div>
    <div className="auth-card">
      <div className="auth-symbol">{mfaStep ? <ShieldCheck size={22} /> : <CakeSlice size={22} />}</div>
      <span className="eyebrow">{mfaStep ? "OWNER ACCOUNT PROTECTION" : isSignup ? "TEAM SIGN UP" : "BAKERY TEAM SIGN IN"}</span>
      <h1>{mfaStep === "setup" ? "Set up verification." : mfaStep === "verify" ? "One more quick check." : isSignup ? (setupRequired ? "Create owner account." : "Join the bakery team.") : "Welcome back."}</h1>
      <p>{mfaStep === "setup"
        ? "Add this account to an authenticator app using the setup key, then enter its six-digit code."
        : mfaStep === "verify"
          ? `Enter the current code from your authenticator app${form.email ? ` for ${form.email}` : ""}.`
          : isSignup
            ? (setupRequired
              ? "Sign up with your own email ID and password to create the first owner account — no setup key required."
              : "Sign up with your own email ID and password. An owner will approve your team role before your first sign-in.")
            : "Sign in individually with your own owner or staff email ID and password."}</p>
      {notice && !mfaStep && <div className="account-notice"><Check size={15} />{notice}</div>}
      {mfaStep ? <form onSubmit={onMfaSubmit}>
        {mfaStep === "setup" && <div className="mfa-setup-key">
          <strong>Authenticator setup key</strong>
          {enrollment ? <code>{enrollment.secret.match(/.{1,4}/g).join(" ")}</code> : <span>Preparing your secure setup key…</span>}
          <small>Enter it as a time-based code in your authenticator app. Keep this key private.</small>
        </div>}
        <label>Six-digit verification code<input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button disabled={busy || code.length !== 6 || (mfaStep === "setup" && !enrollment)} className="button button-primary button-full">{busy ? "Verifying…" : mfaStep === "setup" ? "Enable verification" : "Verify and continue"} <ArrowRight size={16} /></button>
      </form> : <form onSubmit={onSubmit}>
        {isSignup && <div className="auth-two-col">
          <label>Account role
            <select value={form.role} onChange={(event) => set("role", event.target.value)}>
              <option value="owner">Owner{setupRequired ? " (first owner activates immediately)" : " (requires owner approval)"}</option>
              <option value="staff">Staff (requires owner approval)</option>
            </select>
          </label>
          <label>Your name<input required minLength="2" maxLength="80" autoComplete="name" value={form.name} onChange={(event) => set("name", event.target.value)} placeholder="Your name" /></label>
        </div>}
        <label>Email (Login ID)<input required type="email" autoComplete="email" maxLength="254" value={form.email} onChange={(event) => set("email", event.target.value)} placeholder="you@example.com" /></label>
        <label>Password<PasswordInput autoComplete={isSignup ? "new-password" : "current-password"} minLength={isSignup ? "8" : "1"} value={form.password} onChange={(event) => set("password", event.target.value)} placeholder={isSignup ? "At least 8 characters" : "Your password"} /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button disabled={busy} className="button button-primary button-full">{busy ? "One moment…" : isSignup ? "Create my account" : "Sign in"} <ArrowRight size={16} /></button>
      </form>}
      {!mfaStep && <button type="button" className="account-mode-toggle" onClick={() => setMode(isSignup ? "login" : "signup")}>{isSignup ? "Already signed up? Sign in" : "New owner or staff? Sign up"}</button>}
      <a className="auth-back" href="/">← Back to the bakery</a>
    </div>
    <span className="auth-footer">CHANDA BAKERY · MADE WITH LOVE</span>
  </div>;
}

function TeamAccessView({ teamRequests, onReviewTeam, applications, onReviewApplication, staff }) {
  const totalPending = teamRequests.length + applications.length;
  return <>
    <div className="admin-page-heading">
      <div><span className="eyebrow">INDIVIDUAL TEAM ACCOUNTS</span><h1>Team access</h1><p>Staff and owner sign-ups use their own email and password, and await your approval here.</p></div>
      <span className="menu-count">{totalPending} TO REVIEW</span>
    </div>
    {totalPending === 0 ? <div className="application-empty"><ShieldCheck size={26} /><strong>All caught up.</strong><span>There are no pending staff or owner requests right now.</span></div> : <div className="application-list">
      {teamRequests.map((member) => <article className="application-card" key={`team-${member.id}`}>
        <div className="application-card-heading"><div className="application-avatar">{member.name.slice(0, 1).toUpperCase()}</div><div><strong>{member.name}</strong><small>{member.email}</small></div><span className="status-pill status-new">{member.role === "owner" ? "Owner sign-up" : "Staff sign-up"}</span></div>
        <small className="application-date">Signed up {new Date(member.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</small>
        <div className="application-actions"><button className="button button-outline" onClick={() => onReviewTeam(member, "rejected")}>Decline</button><button className="button button-primary" onClick={() => onReviewTeam(member, "approved")}><Check size={15} /> Approve {member.role}</button></div>
      </article>)}
      {applications.map((application) => <article className="application-card" key={`app-${application.id}`}>
        <div className="application-card-heading"><div className="application-avatar">{application.name.slice(0, 1).toUpperCase()}</div><div><strong>{application.business_name}</strong><small>{application.name} · {application.email}</small></div><span className="status-pill status-new">Customer upgrade</span></div>
        <p>{application.message}</p>
        <small className="application-date">Submitted {new Date(application.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</small>
        <div className="application-actions"><button className="button button-outline" onClick={() => onReviewApplication(application, "rejected")}>Decline</button><button className="button button-primary" onClick={() => onReviewApplication(application, "approved")}><Check size={15} /> Approve owner access</button></div>
      </article>)}
    </div>}
    <div className="admin-section-heading"><div><h2>Staff directory</h2><p>Everyone with bakery workspace access today.</p></div></div>
    <div className="orders-table-wrap"><table className="orders-table">
      <thead><tr><th>NAME</th><th>ROLE</th><th>STATUS</th><th>ORDERS HANDLED</th><th>JOINED</th></tr></thead>
      <tbody>{staff.map((member) => <tr key={member.id}>
        <td><strong>{member.name}</strong><small>{member.email}</small></td>
        <td className="capitalize">{member.role}</td>
        <td><span className={`status-pill status-${member.approval_status}`}>{member.approval_status}</span></td>
        <td>{member.orders_handled}</td>
        <td>{new Date(member.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</td>
      </tr>)}</tbody>
    </table></div>
  </>;
}

function Overview({ stats, analytics, orders, setView, loading, isOwner, pendingAccessCount = 0, staffCount = 0 }) {
  const recentOrders = orders.slice(0, 5);
  return <>
    <div className="admin-page-heading"><div><span className="eyebrow">YOUR LITTLE BAKERY, AT A GLANCE</span><h1>Good day, Chanda <span>✳</span></h1><p>Here's what's happening at the bakery today.</p></div><button className="button button-primary" onClick={() => setView("pos")}><Plus size={16} /> New counter order</button></div>
    {isOwner && pendingAccessCount > 0 && <div className="admin-note">
      <ShieldCheck size={17} />
      <span><strong>{pendingAccessCount} request{pendingAccessCount === 1 ? "" : "s"} waiting.</strong> Staff sign-ups and owner applications need your review.</span>
      <button className="text-action" onClick={() => setView("applications")}>Review now <ArrowRight size={15} /></button>
    </div>}
    <div className="stat-grid">{[[ShoppingBag, "Orders today", stats?.ordersToday ?? "—", "All order channels", "pink"], [CreditCard, "Order value today", stats ? money(stats.orderValueToday) : "—", "Excluding cancelled orders", "cream"], [PackageCheck, "In the kitchen", stats?.activeOrders ?? "—", "Orders to take care of", "sage"], [Users, "Your customers", stats?.totalCustomers ?? "—", "Across all orders", "lavender"]].map(([Icon, title, value, note, tint]) => <div className="stat-card" key={title}><div className={`stat-icon ${tint}`}><Icon size={18} /></div><span className="stat-title">{title}</span><strong>{value}</strong><small>{note}</small></div>)}</div>
    {isOwner && <><div className="admin-section-heading"><div><h2>Performance · last 30 days</h2><p>Booked sales and customer return rate.</p></div><button className="text-action" onClick={() => setView("analytics")}>Open analytics <ArrowRight size={15} /></button></div><div className="overview-kpi-strip"><div><span>Booked sales</span><strong>{analytics ? money(analytics.summary.bookedSales) : "—"}</strong></div><div><span>Average order value</span><strong>{analytics ? money(analytics.summary.averageOrderValue) : "—"}</strong></div><div><span>Repeat customers</span><strong>{analytics ? `${analytics.summary.repeatCustomerRate}%` : "—"}</strong></div><div><span>Cancelled orders</span><strong>{analytics?.summary.cancelledOrders ?? "—"}</strong></div></div><p className="overview-team-line">{staffCount} team member{staffCount === 1 ? "" : "s"} with workspace access · <button className="text-action" onClick={() => setView("applications")}>Manage team <ArrowRight size={14} /></button></p></>}
    <div className="admin-section-heading"><div><h2>Recent orders</h2><p>A little peek at what's on the table.</p></div><button className="text-action" onClick={() => setView("orders")}>All orders <ArrowRight size={15} /></button></div>
    <div className="orders-table-wrap"><OrderTable orders={recentOrders} loading={loading} compact /></div>
    <div className="admin-note"><Sparkles size={17} /><span><strong>Every order, one place.</strong> Website, walk-in, phone and WhatsApp orders all meet in the same kitchen queue.</span></div>
  </>;
}

function OrdersView({ orders, statusFilter, setStatusFilter, onAdvance, loading, onRefresh }) {
  const filters = ["all", "new", "confirmed", "in_production", "quality_check", "ready", "completed"];
  return <><div className="admin-page-heading"><div><span className="eyebrow">THE HEART OF YOUR BAKERY</span><h1>Orders</h1><p>Every cake, from every channel, in one place.</p></div><button className="button button-outline" onClick={onRefresh}><Filter size={15} /> Refresh orders</button></div><div className="order-filters">{filters.map((filter) => <button key={filter} className={statusFilter === filter ? "filter-chip chosen" : "filter-chip"} onClick={() => setStatusFilter(filter)}>{filter === "all" ? "All orders" : statusNames[filter]}</button>)}</div><div className="orders-table-wrap"><OrderTable orders={orders} loading={loading} onAdvance={onAdvance} /></div></>;
}

function OrderTable({ orders, loading, onAdvance, compact = false }) {
  if (loading && orders.length === 0) return <div className="table-state"><span className="loader" />Loading orders...</div>;
  if (!orders.length) return <div className="table-state"><span className="table-empty-icon"><PackageCheck size={22} /></span><strong>No orders just yet</strong><span>Once a customer places an order, you'll find it here.</span></div>;
  return <table className="orders-table"><thead><tr><th>ORDER</th><th>YOUR CUSTOMER</th><th>FROM</th><th>CAKE & SIZE</th><th>TOTAL</th><th>STATUS</th>{!compact && <th>NEXT STEP</th>}</tr></thead><tbody>{orders.map((order) => <tr key={order.id}><td><strong className="order-id">{order.public_id}</strong><small>{new Date(order.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small></td><td><strong>{order.customer_name}</strong><small>{order.phone}</small></td><td><span className={`source-pill source-${order.source}`}>{order.source}</span></td><td><strong>{order.items?.[0]?.product_name || "—"}{order.items?.length > 1 ? ` + ${order.items.length - 1} more` : ""}</strong><small>{order.items?.[0]?.quantity} × {order.items?.[0]?.weight}{order.notes ? ` · ${order.notes}` : ""}</small></td><td><strong>{money(order.total)}</strong><small>{order.payment_method.toUpperCase()} · pay at bakery</small></td><td><span className={`status-pill status-${order.status}`}>{statusNames[order.status]}</span></td>{!compact && <td>{nextStatus[order.status] ? <button className="next-step" onClick={() => onAdvance(order, nextStatus[order.status])}>Move to {statusNames[nextStatus[order.status]]} <ChevronRight size={14} /></button> : <span className="no-next-step">{order.status === "completed" ? "All done" : "—"}</span>}</td>}</tr>)}</tbody></table>;
}

function PosView({ products, onCreated }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);
  const [weight, setWeight] = useState("0.5kg");
  const [quantity, setQuantity] = useState(1);
  const [items, setItems] = useState([]);
  const [customer, setCustomer] = useState({ name: "Walk-in customer", phone: "" });
  const [source, setSource] = useState("walk-in");
  const [paymentMethod, setPaymentMethod] = useState("upi");
  const [operations, setOperations] = useState(null);
  const [requestedAt, setRequestedAt] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    api("/api/admin/settings").then(setOperations).catch((requestError) => setError(requestError.message));
  }, []);
  const availableProducts = products.filter((product) => product.halfPrice && product.name.toLowerCase().includes(query.toLowerCase()));
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const addItem = () => {
    if (!selected) return;
    const price = weight === "0.5kg" ? selected.halfPrice : selected.kiloPrice;
    setItems((current) => [...current, { productId: selected.id, name: selected.name, weight, price, quantity }]);
    setSelected(null); setQuantity(1); setQuery("");
  };
  const submit = async (event) => {
    event.preventDefault();
    if (!items.length) { setError("Add at least one cake to this order."); return; }
    setError(""); setSubmitting(true);
    try {
      await api("/api/admin/orders", { method: "POST", body: JSON.stringify({ customer, items: items.map((item) => ({ productId: item.productId, weight: item.weight, quantity: item.quantity })), fulfillment: "pickup", requestedAt: requestedAt || null, source, paymentMethod }) });
      setItems([]); setCustomer({ name: "Walk-in customer", phone: "" });
      onCreated();
    } catch (err) { setError(err.message); }
    finally { setSubmitting(false); }
  };
  return <><div className="admin-page-heading"><div><span className="eyebrow">ONE COUNTER, ONE ORDER SYSTEM</span><h1>Counter sale</h1><p>Ring up a walk-in, phone or WhatsApp order.</p></div><span className="pos-open-badge"><span /> READY FOR ORDERS</span></div><form className="pos-layout" onSubmit={submit}><div className="pos-left"><div className="pos-block-heading"><div><h2>Add a cake</h2><p>Search your bakery menu.</p></div><label className="search-field pos-search"><Search size={15} /><input value={query} onChange={(event) => { setQuery(event.target.value); setSelected(null); }} placeholder="Find a flavour" /></label></div><div className="pos-product-list">{availableProducts.slice(0, 8).map((product) => <button type="button" className={`pos-product ${selected?.id === product.id ? "pos-product-selected" : ""}`} key={product.id} onClick={() => setSelected(product)}><img src={product.imageUrl} alt="" loading="lazy" decoding="async" width="37" height="37" /><span><strong>{product.name}</strong><small>½ kg from {money(product.halfPrice)}</small></span><Plus size={16} /></button>)}{availableProducts.length === 0 && <p className="pos-no-results">No matching cakes. Try another flavour.</p>}</div>{selected && <div className="pos-selection"><div><strong>{selected.name}</strong><button type="button" className="icon-button" onClick={() => setSelected(null)} aria-label="Remove selected product"><X size={16} /></button></div><div className="pos-selection-controls"><select value={weight} onChange={(event) => setWeight(event.target.value)}><option value="0.5kg">½ kg · {money(selected.halfPrice)}</option><option value="1kg">1 kg · {money(selected.kiloPrice)}</option></select><div className="quantity-control"><button type="button" onClick={() => setQuantity(Math.max(1, quantity - 1))}><Minus size={13} /></button><span>{quantity}</span><button type="button" onClick={() => setQuantity(Math.min(20, quantity + 1))}><Plus size={13} /></button></div><button type="button" className="text-action" onClick={addItem}>Add to order <ArrowRight size={14} /></button></div></div>}</div><div className="pos-right"><div className="pos-ticket"><div className="ticket-heading"><span><ShoppingBag size={17} /> CURRENT ORDER</span><strong>{items.length} item{items.length === 1 ? "" : "s"}</strong></div>{items.length === 0 ? <div className="ticket-empty"><CakeSlice size={24} /><span>Choose a cake to<br />start this order.</span></div> : <div className="ticket-items">{items.map((item, index) => <div className="ticket-item" key={`${item.productId}-${index}`}><div><strong>{item.name}</strong><small>{item.quantity} × {item.weight}</small></div><strong>{money(item.price * item.quantity)}</strong><button type="button" onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove ${item.name}`}><X size={14} /></button></div>)}</div>}<div className="ticket-fields"><label>Order channel<select value={source} onChange={(event) => setSource(event.target.value)}><option value="walk-in">Walk-in</option><option value="phone">Phone</option><option value="whatsapp">WhatsApp</option></select></label><label>Customer name<input required minLength="2" maxLength="100" value={customer.name} onChange={(event) => setCustomer({ ...customer, name: event.target.value })} /></label><label>Phone number<input required minLength="7" maxLength="25" value={customer.phone} onChange={(event) => setCustomer({ ...customer, phone: event.target.value })} placeholder="+91" /></label><label>Payment at bakery<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option value="upi">UPI</option><option value="cash">Cash</option></select></label>{operations && (operations.minimumLeadTimeHours > 0 || operations.maximumOrdersPerDay > 0) && <label>Requested pickup time<input type="datetime-local" required min={minimumIndiaDateTime(operations.minimumLeadTimeHours)} value={requestedAt} onChange={(event) => setRequestedAt(event.target.value)} /></label>}</div><div className="ticket-total"><span>Total</span><strong>{money(total)}</strong></div>{error && <div className="form-error" role="alert">{error}</div>}<button disabled={submitting || !operations} className="button button-primary button-full">{submitting ? "Saving order…" : !operations ? "Loading order rules…" : <>Add to central orders <ArrowRight size={15} /></>}</button><p className="ticket-footnote">This sale joins the same production queue as online orders.</p></div></div></form></>;
}

function MenuView({ products, onProductsUpdated, isOwner }) {
  const [items, setItems] = useState(products);
  useEffect(() => { setItems(products); }, [products]);
  const [editingId, setEditingId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [newCake, setNewCake] = useState({
    name: "",
    category: "Chocolate",
    halfPrice: "",
    kiloPrice: "",
    imageUrl: "https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&fm=webp&w=600&q=75",
    featured: false,
    active: true
  });
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const beginEdit = (product) => {
    setEditingId(product.id);
    setDraft({ ...product });
    setError("");
  };
  const createNew = async (event) => {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const payload = {
        ...newCake,
        halfPrice: newCake.halfPrice ? Number(newCake.halfPrice) : null,
        kiloPrice: newCake.kiloPrice ? Number(newCake.kiloPrice) : null
      };
      const { product } = await api("/api/admin/products", { method: "POST", body: JSON.stringify(payload) });
      setItems((current) => [...current, product]);
      onProductsUpdated((current) => [...current, product]);
      setCreating(false);
      setNewCake({ name: "", category: "Chocolate", halfPrice: "", kiloPrice: "", imageUrl: newCake.imageUrl, featured: false, active: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };
  const save = async (event) => {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const { product } = await api(`/api/admin/products/${editingId}`, { method: "PATCH", body: JSON.stringify(draft) });
      setEditingId(null);
      setDraft(null);
      setItems((current) => current.map((item) => item.id === product.id ? product : item));
      onProductsUpdated((current) => current.map((item) => item.id === product.id ? product : item));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };
  return <>
    <div className="admin-page-heading">
      <div><span className="eyebrow">A LITTLE SOMETHING FOR EVERYONE</span><h1>Menu &amp; prices</h1><p>Add new cakes, edit prices, or temporarily hide an item.</p></div>
      <div className="admin-heading-actions">
        <span className="menu-count">{items.length} MENU ITEMS</span>
        {isOwner && !creating && <button type="button" className="button button-primary" onClick={() => setCreating(true)}><Plus size={15} /> Add new cake</button>}
      </div>
    </div>
    {error && <div className="admin-error" role="alert">{error}<button onClick={() => setError("")}><X size={15} /></button></div>}
    {creating && isOwner && (
      <form className="menu-edit-row menu-create-row" onSubmit={createNew}>
        <img src={newCake.imageUrl} alt="" loading="lazy" decoding="async" width="50" height="50" />
        <div className="menu-edit-fields">
          <label>Cake name<input required minLength="2" maxLength="100" value={newCake.name} onChange={(event) => setNewCake({ ...newCake, name: event.target.value })} placeholder="e.g. Choco Chip Truffle" /></label>
          <label>Category<input required minLength="2" maxLength="50" value={newCake.category} onChange={(event) => setNewCake({ ...newCake, category: event.target.value })} /></label>
          <label>½ kg price<input type="number" min="1" value={newCake.halfPrice} onChange={(event) => setNewCake({ ...newCake, halfPrice: event.target.value })} placeholder="Blank = enquiry only" /></label>
          <label>1 kg price<input type="number" min="1" value={newCake.kiloPrice} onChange={(event) => setNewCake({ ...newCake, kiloPrice: event.target.value })} placeholder="Blank = enquiry only" /></label>
          <label className="menu-image-url">Image URL (HTTPS or /path)<input required value={newCake.imageUrl} onChange={(event) => setNewCake({ ...newCake, imageUrl: event.target.value })} /></label>
          <label className="menu-checkbox"><input type="checkbox" checked={newCake.featured} onChange={(event) => setNewCake({ ...newCake, featured: event.target.checked })} /> Bakery favourite</label>
          <label className="menu-checkbox"><input type="checkbox" checked={newCake.active} onChange={(event) => setNewCake({ ...newCake, active: event.target.checked })} /> Visible in menu</label>
        </div>
        <div className="menu-edit-actions">
          <button className="button button-primary" disabled={saving}><Plus size={14} />{saving ? "Adding…" : "Add cake"}</button>
          <button type="button" className="button button-outline" onClick={() => setCreating(false)}>Cancel</button>
        </div>
      </form>
    )}
    <div className="menu-admin-list">{items.map((product) => editingId === product.id && draft ? <form className="menu-edit-row" key={product.id} onSubmit={save}>
      <img src={draft.imageUrl} alt="" loading="lazy" decoding="async" width="50" height="50" />
      <div className="menu-edit-fields">
        <label>Product name<input required minLength="2" maxLength="100" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
        <label>Category<input required minLength="2" maxLength="50" value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} /></label>
        <label>½ kg price<input type="number" min="1" value={draft.halfPrice ?? ""} onChange={(event) => setDraft({ ...draft, halfPrice: event.target.value ? Number(event.target.value) : null })} placeholder="Blank = enquiry only" /></label>
        <label>1 kg price<input type="number" min="1" value={draft.kiloPrice ?? ""} onChange={(event) => setDraft({ ...draft, kiloPrice: event.target.value ? Number(event.target.value) : null })} placeholder="Blank = enquiry only" /></label>
        <label className="menu-image-url">Image URL (HTTPS or /path)<input required value={draft.imageUrl} onChange={(event) => setDraft({ ...draft, imageUrl: event.target.value })} /></label>
        <label className="menu-checkbox"><input type="checkbox" checked={draft.featured} onChange={(event) => setDraft({ ...draft, featured: event.target.checked })} /> Bakery favourite</label>
        <label className="menu-checkbox"><input type="checkbox" checked={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} /> Visible in menu</label>
      </div>
      <div className="menu-edit-actions"><button className="button button-primary" disabled={saving}><Save size={14} />{saving ? "Saving…" : "Save"}</button><button type="button" className="button button-outline" onClick={() => { setEditingId(null); setDraft(null); }}>Cancel</button></div>
    </form> : <div className={`menu-admin-row ${product.active ? "" : "menu-item-hidden"}`} key={product.id}>
      <img src={product.imageUrl} alt="" loading="lazy" decoding="async" width="39" height="39" /><div className="menu-admin-name"><strong>{product.name}</strong><small>{product.category}{product.featured ? " · Bakery favourite" : ""}{product.active ? "" : " · Hidden from customers"}</small></div>
      {product.halfPrice ? <><span><small>½ kg</small><strong>{money(product.halfPrice)}</strong></span><span><small>1 kg</small><strong>{money(product.kiloPrice)}</strong></span></> : <span className="enquire-admin">Price on enquiry</span>}
      {isOwner && <button className="button button-outline menu-edit-button" onClick={() => beginEdit(product)}><Pencil size={13} /> Edit</button>}
    </div>)}</div>
    <p className="menu-admin-note"><BadgeCheck size={16} /> Prices update for both customer menu and counter sales. Dry cake prices remain enquiry-only until you set both sizes.</p>
  </>;
}
