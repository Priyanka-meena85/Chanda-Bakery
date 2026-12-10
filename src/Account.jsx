import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, CakeSlice, Check, MessageCircle, ShieldCheck, ShoppingBag, UserRound } from "lucide-react";
import { api, fetchSessionUser } from "./api.js";
import { Brand, PasswordInput, money, statusNames, whatsappEnquiryUrl } from "./shared.jsx";

export default function CustomerAccount() {
  const [authenticated, setAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [ownerSession, setOwnerSession] = useState(false);
  const [ownerMfaStep, setOwnerMfaStep] = useState(null);
  const [user, setUser] = useState(null);
  const [registerMode, setRegisterMode] = useState(true);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [orders, setOrders] = useState([]);
  const [application, setApplication] = useState(null);
  const [applicationForm, setApplicationForm] = useState({ businessName: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    fetchSessionUser().then((currentUser) => {
      if (!active || !currentUser) return;
      if (["owner", "staff"].includes(currentUser.role)) {
        setUser(currentUser);
        setOwnerSession(true);
        window.location.replace("/admin");
        return;
      }
      setUser(currentUser);
      setAuthenticated(currentUser.role === "customer");
    }).catch((requestError) => {
      if (!active) return;
      setError(requestError.message);
    }).finally(() => {
      if (active) setAuthLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!authenticated) return undefined;
    let active = true;
    Promise.all([
      api("/api/customer/orders"),
      api("/api/customer/owner-application")
    ]).then(([orderData, applicationData]) => {
      if (!active) return;
      setOrders(orderData);
      setApplication(applicationData);
    }).catch((requestError) => {
      if (!active) return;
      setAuthenticated(false);
      setUser(null);
      setError(requestError.message);
    });
    return () => { active = false; };
  }, [authenticated]);

  const submitAccount = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (registerMode) {
        await api("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({ ...form, role: "customer" })
        });
        setRegisterMode(false);
        setForm((current) => ({ ...current, password: "" }));
        setNotice("Account created! Sign in with your email and password.");
        return;
      }
      const response = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: form.email, password: form.password })
      });
      if (response.user.role !== "customer") {
        setOwnerSession(true);
        setOwnerMfaStep(response.mfaStep || null);
        setUser(response.user);
        window.location.replace("/admin");
        return;
      }
      setUser(response.user);
      setAuthenticated(true);
      setNotice("Welcome back.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const submitApplication = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await api("/api/customer/owner-application", {
        method: "POST",
        body: JSON.stringify(applicationForm)
      });
      setApplication(response);
      setNotice("Your application is with the bakery owner for review.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
      setAuthenticated(false);
      setOwnerSession(false);
      setOwnerMfaStep(null);
      setUser(null);
      setOrders([]);
      setApplication(null);
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  if (authLoading) return <div className="page-loading"><span className="loader" />Opening your account...</div>;

  return <div className="account-page">
    <header className="account-header"><Brand /><a href="/" className="back-to-store"><ArrowLeft size={15} /> Back to the bakery</a></header>
    {ownerSession ? <div className="account-card account-owner-redirect"><div className="auth-symbol"><ShieldCheck size={20} /></div><span className="eyebrow">{ownerMfaStep ? "OWNER VERIFICATION REQUIRED" : "TEAM ACCESS READY"}</span><h1>{ownerMfaStep ? "One more step." : "Welcome to the bakery team."}</h1><p>{ownerMfaStep ? "Your password is confirmed. Continue to the bakery workspace to verify your authenticator code." : `You're signed in with a ${user?.role || "team"} account. Head to the bakery workspace to manage orders.`}</p><a className="button button-primary button-full" href="/admin">{ownerMfaStep ? "Continue verification" : "Open bakery workspace"} <ArrowRight size={15} /></a><button className="account-mode-toggle" onClick={signOut}>Sign out</button></div> : !authenticated ? <div className="account-card">
      <div className="auth-symbol"><UserRound size={20} /></div>
      <span className="eyebrow">{registerMode ? "CREATE YOUR ACCOUNT" : "GOOD TO SEE YOU AGAIN"}</span>
      <h1>{registerMode ? "Make yourself at home." : "Welcome back."}</h1>
      <p>{registerMode ? "Sign up with your email and your own password, then log in anytime." : "Sign in with your email and password to see your orders."}</p>
      {notice && <div className="account-notice"><Check size={15} />{notice}</div>}
      <form onSubmit={submitAccount}>
        {registerMode && <label>Your name<input autoComplete="name" required minLength="2" maxLength="80" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="What should we call you?" /></label>}
        <label>Email (Login ID)<input autoComplete="email" type="email" required maxLength="254" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="you@example.com" /></label>
        <label>Password<PasswordInput autoComplete={registerMode ? "new-password" : "current-password"} minLength={registerMode ? "8" : "1"} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder={registerMode ? "At least 8 characters" : "Your password"} /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="button button-primary button-full" disabled={busy}>{busy ? "One moment…" : registerMode ? "Sign up" : "Sign in"} <ArrowRight size={15} /></button>
      </form>
      <button className="account-mode-toggle" onClick={() => { setRegisterMode((current) => !current); setError(""); setNotice(""); }}>{registerMode ? "Already signed up? Sign in" : "New to Chanda Bakery? Sign up"}</button>
      <p className="account-owner-note"><ShieldCheck size={14} /> Owner or staff? Use the <a href="/admin">Bakery team portal</a>.</p>
    </div> : <main className="account-content">
      <div className="account-welcome"><div><span className="eyebrow">YOUR CHANDA BAKERY ACCOUNT</span><h1>Lovely to see you, {user?.name?.split(" ")[0] || "there"}.</h1><p>Your celebrations and bakery orders, all together.</p></div><button className="account-signout" onClick={signOut}>Sign out</button></div>
      {notice && <div className="account-notice"><Check size={15} />{notice}</div>}
      {error && <div className="form-error" role="alert">{error}</div>}
      <section className="account-panel"><div className="account-panel-heading"><div><h2>Your orders</h2><p>Orders placed while signed in appear here.</p></div><ShoppingBag size={19} /></div>{orders.length === 0 ? <div className="account-empty"><CakeSlice size={24} /><span>Your next celebration starts with a cake.</span><a className="text-action" href="/#menu">Explore the menu <ArrowRight size={14} /></a></div> : <div className="customer-order-list">{orders.map((order) => <article className="customer-order" key={order.id}><div><strong>{order.public_id}</strong><small>{new Date(order.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} · {order.items.map((item) => `${item.product_name} (${item.weight})`).join(", ")}</small></div><span className={`status-pill status-${order.status}`}>{statusNames[order.status]}</span><b>{money(order.total)}</b></article>)}</div>}</section>
      <section className="account-panel owner-application-panel"><div className="account-panel-heading"><div><h2>Interested in joining our bakery team?</h2><p>Owner access is reviewed by the existing bakery owner. An application never grants access automatically.</p></div><ShieldCheck size={19} /></div>{application ? <div className={`application-status application-${application.status}`}><strong>{application.status === "pending" ? "Application under review" : application.status === "approved" ? "Application approved" : "Application not approved"}</strong><span>{application.status === "pending" ? "The owner will review your request. Your account stays a customer account until then." : application.status === "approved" ? "Your application is approved. Sign in from the Bakery team page to continue." : "You can contact the bakery team or send a new application."}</span>{application.status === "rejected" && <button className="text-action" onClick={() => setApplication(null)}>Send a new application <ArrowRight size={14} /></button>}</div> : <form className="owner-application-form" onSubmit={submitApplication}><label>Bakery or business name<input required minLength="2" maxLength="100" value={applicationForm.businessName} onChange={(event) => setApplicationForm({ ...applicationForm, businessName: event.target.value })} placeholder="Your bakery name" /></label><label>A little about your request<textarea required minLength="10" maxLength="1000" rows="3" value={applicationForm.message} onChange={(event) => setApplicationForm({ ...applicationForm, message: event.target.value })} placeholder="Tell the owner why you're requesting access." /></label><button className="button button-outline" disabled={busy}>Send for owner review <ArrowRight size={15} /></button></form>}</section>
      <div className="account-contact"><MessageCircle size={16} /><span>Need a hand with an order?</span><a href={whatsappEnquiryUrl} target="_blank" rel="noreferrer">Message the bakery</a></div>
    </main>}
    <footer className="account-footer">CHANDA BAKERY · MADE WITH LOVE</footer>
  </div>;
}
