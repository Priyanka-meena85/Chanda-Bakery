import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, ArrowUpRight, BadgeCheck, CakeSlice, Check,
  ChevronDown, Clock3, Cookie, Heart, MapPin, Menu, MessageCircle, Minus,
  Phone, Plus, RefreshCw, Search, Send, ShieldCheck, ShoppingBag, Sparkles,
  Store, UserRound, X
} from "lucide-react";
import { createAssistantReply } from "./bakery-assistant.js";
import { api } from "./api.js";
import { seedProducts } from "../server/seed.js";
import {
  Brand, directionsUrl, googleListingUrl, minimumIndiaDateTime,
  money, phoneNumber, whatsappEnquiryUrl
} from "./shared.jsx";

const Admin = lazy(() => import("./Admin.jsx"));
const CustomerAccount = lazy(() => import("./Account.jsx"));

const initialMenuProducts = seedProducts.map((product) => ({ ...product, active: true }));
const cartStorageKey = "chanda-cart-v1";

function readSavedCart() {
  try {
    const raw = window.sessionStorage.getItem(cartStorageKey);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function Shop({ products, operations, syncError, syncing, onRetrySync, onOrderPlaced }) {
  const [category, setCategory] = useState("All cakes");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState(readSavedCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    try {
      window.sessionStorage.setItem(cartStorageKey, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors in private browsing.
    }
  }, [cart]);
  const categories = useMemo(() => {
    const standard = ["Chocolate", "Classic", "Fruit", "Indian favourites", "Dry cakes"];
    const available = new Set(products.map((product) => product.category));
    return ["All cakes", "Bakery favourites", ...standard, ...[...available].filter((item) => !standard.includes(item)).sort()];
  }, [products]);
  const visibleProducts = useMemo(() => products.filter((product) => {
    const categoryMatches = category === "All cakes"
      || (category === "Bakery favourites" ? product.featured : product.category === category);
    return categoryMatches && product.name.toLowerCase().includes(search.trim().toLowerCase());
  }), [category, products, search]);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = cart.reduce((total, item) => total + item.price * item.quantity, 0);
  const featuredProduct = products.find((product) => product.featured && product.halfPrice) || products.find((product) => product.halfPrice);
  const addToCart = (product, weight) => {
    const price = weight === "0.5kg" ? product.halfPrice : product.kiloPrice;
    if (!price) return;
    setCart((items) => {
      const key = `${product.id}-${weight}`;
      const existing = items.find((item) => item.key === key);
      return existing
        ? items.map((item) => item.key === key ? { ...item, quantity: Math.min(20, item.quantity + 1) } : item)
        : [...items, { key, productId: product.id, name: product.name, weight, price, quantity: 1 }];
    });
    setNotice(`${product.name} added to your bag`);
    window.setTimeout(() => setNotice(""), 2400);
  };
  const changeQuantity = (key, delta) => setCart((items) => items
    .map((item) => item.key === key ? { ...item, quantity: Math.min(20, item.quantity + delta) } : item)
    .filter((item) => item.quantity > 0));

  return (
    <>
      <div className="announcement"><Sparkles size={14} /> Freshly baked in Dibiyapur <span>·</span> Cakes for every celebration</div>
      <header className="site-header">
        <Brand />
        <nav className="main-nav" aria-label="Main navigation">
          <a className="nav-active" href="#home">Home</a><a href="#menu">Our cakes</a><a href="#how-to-order">How to order</a><a href="#story">Our story</a><a href="#faq">FAQs</a><a href="#visit">Find us</a>
        </nav>
        <div className="header-actions">
          <a className="text-link admin-link" href="/admin">Bakery team <ArrowUpRight size={14} /></a>
          <a className="text-link account-link" href="/account"><UserRound size={16} /><span>My account</span></a>
          <button className="bag-button" onClick={() => setCartOpen(true)} aria-label={`Open bag, ${cartCount} items`}>
            <ShoppingBag size={18} /><span>Bag</span>{cartCount > 0 && <b>{cartCount}</b>}
          </button>
          <button
            type="button"
            className="mobile-menu-toggle"
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>
      {mobileMenuOpen && (
        <nav className="mobile-nav-drawer" aria-label="Mobile navigation">
          <a href="#home" onClick={() => setMobileMenuOpen(false)}>Home</a>
          <a href="#menu" onClick={() => setMobileMenuOpen(false)}>Our cakes</a>
          <a href="#how-to-order" onClick={() => setMobileMenuOpen(false)}>How to order</a>
          <a href="#story" onClick={() => setMobileMenuOpen(false)}>Our story</a>
          <a href="#faq" onClick={() => setMobileMenuOpen(false)}>FAQs</a>
          <a href="#visit" onClick={() => setMobileMenuOpen(false)}>Find us</a>
          <div className="mobile-nav-links">
            <a href="/account" onClick={() => setMobileMenuOpen(false)}><UserRound size={16} /> My account</a>
            <a href="/admin" onClick={() => setMobileMenuOpen(false)}><ShieldCheck size={16} /> Bakery team</a>
          </div>
        </nav>
      )}

      <main>
        <section className="hero" id="home">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> CHANDA BAKERY · DIBIYAPUR</div>
            <h1>Fresh Celebration Cakes, <em>Made with Love.</em></h1>
            <p className="hero-description">Handcrafted chocolate truffle, Rasmalai, Red Velvet, and custom cakes in Dibiyapur for birthdays, anniversaries, and family moments.</p>
            <ul className="hero-why-us" aria-label="Why choose Chanda Bakery">
              <li><Check size={15} /> Baked fresh to order</li>
              <li><Check size={15} /> Pickup &amp; local delivery</li>
              <li><Check size={15} /> Easy Cash or UPI at bakery</li>
            </ul>
            <div className="hero-actions">
              <a className="button button-primary hero-primary-cta" href="#menu">Explore Cakes &amp; Order <ArrowRight size={17} /></a>
            </div>
          </div>
          <div className="hero-art">
            <div className="hero-image-frame">
              <img
                src="/chanda-logo.webp"
                alt="Chanda Bakery's baker holding a freshly made celebration cake"
                width="520"
                height="542"
                loading="eager"
                fetchPriority="high"
                decoding="async"
              />
            </div>
            {featuredProduct && <a className="hero-featured-card" href="#menu">
              <img src={featuredProduct.imageUrl} alt="" width="52" height="52" loading="eager" decoding="async" />
              <span><small>BAKERY FAVOURITE</small><strong>{featuredProduct.name}</strong><em>From {money(featuredProduct.halfPrice)} · ½ kg</em></span>
              <ArrowUpRight size={16} />
            </a>}
          </div>
        </section>

        <section className="promise-strip" aria-label="Our promises">
          <div><span className="promise-icon"><CakeSlice size={18} /></span><span><strong>Baked fresh</strong><small>Made for your moment</small></span></div>
          <div><span className="promise-icon"><Heart size={18} /></span><span><strong>Made with love</strong><small>From our family to yours</small></span></div>
          <div><span className="promise-icon"><MapPin size={18} /></span><span><strong>Proudly local</strong><small>Dibiyapur, Uttar Pradesh</small></span></div>
        </section>

        <section className="order-guide section-wrap" id="how-to-order">
          <div className="order-guide-heading">
            <div className="eyebrow"><span className="eyebrow-line" /> A LITTLE CELEBRATION, MADE SIMPLE</div>
            <h2>Your cake is just<br /><em>a few sweet steps away.</em></h2>
          </div>
          <div className="order-steps">
            <article className="order-step"><span className="order-step-number">01</span><span className="order-step-icon"><CakeSlice size={20} /></span><h3>Find your favourite</h3><p>Browse the menu and choose a cake and size for your celebration.</p></article>
            <article className="order-step"><span className="order-step-number">02</span><span className="order-step-icon"><ShoppingBag size={20} /></span><h3>Place your order</h3><p>Add it to your bag and share the details at checkout.</p></article>
            <article className="order-step"><span className="order-step-number">03</span><span className="order-step-icon"><Phone size={20} /></span><h3>We'll confirm together</h3><p>Our bakery team will call to confirm your order and collection or delivery details.</p></article>
          </div>
          <a className="order-guide-link" href="#menu">Explore the cake menu <ArrowRight size={15} /></a>
        </section>

        <section className="menu-section section-wrap" id="menu">
          <div className="section-heading">
            <div><div className="eyebrow"><span className="eyebrow-line" /> A CAKE FOR EVERY KIND OF DAY</div><h2>A little something <em>sweet.</em></h2></div>
            <p>From timeless favourites to the one you've been dreaming about. Every cake is a reason to gather around.</p>
          </div>
          <div className="menu-toolbar">
            <div className="category-list" role="tablist" aria-label="Cake categories">
              {categories.map((item) => <button key={item} className={category === item ? "category-chip active" : "category-chip"} onClick={() => setCategory(item)}>{item}</button>)}
            </div>
            <label className="search-field">
              <Search size={16} />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a flavour" aria-label="Search cakes" />
              {search && <button type="button" className="search-clear" onClick={() => setSearch("")} aria-label="Clear search"><X size={14} /></button>}
            </label>
          </div>
          {(category !== "All cakes" || search.trim() || syncError) && (
            <div className="menu-meta-bar">
              <span>Showing {visibleProducts.length} of {products.length} cakes</span>
              <div className="menu-meta-actions">
                {(category !== "All cakes" || search.trim()) && (
                  <button type="button" className="text-action" onClick={() => { setCategory("All cakes"); setSearch(""); }}>
                    Clear filters
                  </button>
                )}
                {syncError && (
                  <button type="button" className="text-action" onClick={onRetrySync} disabled={syncing}>
                    <RefreshCw size={13} /> {syncing ? "Refreshing…" : "Refresh live prices"}
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="product-grid">
            {visibleProducts.map((product) => <ProductCard key={product.id} product={product} onAdd={addToCart} />)}
            {visibleProducts.length === 0 && <div className="empty-products"><Cookie size={25} /><p>No cakes found. Try another flavour.</p><button type="button" className="button button-outline" onClick={() => { setCategory("All cakes"); setSearch(""); }}>Show all cakes</button></div>}
          </div>
          <div className="menu-footnote"><span><BadgeCheck size={16} /> Prices in INR · freshly prepared to order</span><a href={`tel:${phoneNumber}`}>Have a special request? Call us <ArrowRight size={14} /></a></div>
        </section>

        <section className="story-section" id="story">
          <div className="story-art">
            <div className="story-photo">
              <img
                src="https://images.unsplash.com/photo-1557308536-ee471ef2c390?auto=format&fit=crop&fm=webp&w=800&q=75"
                alt="A freshly decorated cake made for sharing"
                width="640"
                height="480"
                loading="lazy"
                decoding="async"
              />
            </div>
            <div className="story-note"><span>✳</span> A LITTLE MORE<br />LOVE IN EVERY<br />LAYER.</div>
          </div>
          <div className="story-copy"><div className="eyebrow"><span className="eyebrow-line" /> FROM OUR OVEN, WITH LOVE</div><h2>Some things just<br />taste like <em>together.</em></h2><p>At Chanda Bakery, we believe the best part of a cake is the people gathered around it. We're a neighbourhood bakery in Dibiyapur, making the classics you love and the memories you keep.</p><a className="button button-outline" href={whatsappEnquiryUrl} target="_blank" rel="noreferrer">Tell us what you're celebrating <ArrowRight size={16} /></a></div>
        </section>

        <section className="faq-section" id="faq">
          <div className="faq-layout section-wrap">
            <div className="faq-intro">
              <div className="faq-title">
                <div className="eyebrow"><span className="eyebrow-line" /> HERE TO HELP</div>
                <h2>A few things to know, <em>before you order.</em></h2>
                <p>Quick answers for a smooth celebration. Need something more personal? Our bakery team is happy to help.</p>
              </div>
              <a className="button button-outline" href={whatsappEnquiryUrl} target="_blank" rel="noreferrer">Ask our bakery team <ArrowUpRight size={15} /></a>
            </div>
            <div className="faq-list">
              <details className="faq-item">
                <summary>How do I place an order?<ChevronDown size={17} /></summary>
                <p>Choose a cake and size from the menu, add it to your bag, and check out. Our team will call to confirm your order details and timing.</p>
              </details>
              <details className="faq-item">
                <summary>What sizes and prices are available?<ChevronDown size={17} /></summary>
                <p>Menu prices are shown for ½ kg and 1 kg cakes. Dry cakes are listed as price on enquiry, so please contact us for current pricing.</p>
              </details>
              <details className="faq-item">
                <summary>Can I request a custom cake or design?<ChevronDown size={17} /></summary>
                <p>Tell us the date, size, and design inspiration on WhatsApp. The bakery team will confirm what's possible and share a quote.</p>
              </details>
              <details className="faq-item">
                <summary>Do you offer pickup and delivery?<ChevronDown size={17} /></summary>
                <p>Checkout shows the pickup and delivery options the bakery has currently enabled. Delivery is only available to configured postcodes, and our team will confirm your requested timing directly.</p>
              </details>
              <details className="faq-item">
                <summary>How does payment work?<ChevronDown size={17} /></summary>
                <p>You can select cash or UPI at checkout. Payment is arranged directly with the bakery; the website does not process online payments.</p>
              </details>
              <details className="faq-item">
                <summary>Where can I find you, and when are you open?<ChevronDown size={17} /></summary>
                <p>We're at 1369, Nehru Kunj, Gail Gaon, Dibiyapur, Uttar Pradesh 206244. <a href={directionsUrl} target="_blank" rel="noreferrer">Get directions</a>, check <a href={googleListingUrl} target="_blank" rel="noreferrer">today's hours on Google</a>, or call <a href={`tel:${phoneNumber}`}>+91 81930 83083</a>.</p>
              </details>
              <details className="faq-item">
                <summary>Can you confirm ingredients or allergens?<ChevronDown size={17} /></summary>
                <p>We don't have verified ingredient and allergen details for every cake yet. Please call us before ordering so the bakery team can check with the baker.</p>
              </details>
            </div>
          </div>
        </section>

        <section className="visit-section section-wrap" id="visit">
          <div className="visit-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> COME SAY HELLO</div>
            <h2>Your neighbourhood<br /><em>cake stop.</em></h2>
            <p>Drop by, pick up a cake, and leave with something lovely.</p>
            <div className="visit-detail"><MapPin size={19} /><span><strong>1369, Nehru Kunj, Gail Gaon</strong><small>Dibiyapur, Uttar Pradesh 206244</small></span></div>
            <div className="visit-detail"><Phone size={18} /><span><a href={`tel:${phoneNumber}`}><strong>+91 81930 83083</strong></a><small>Call or WhatsApp us</small></span></div>
            <a className="button button-primary" href={directionsUrl} target="_blank" rel="noreferrer">Get directions <ArrowUpRight size={16} /></a>
          </div>
          <div className="visit-card">
            <div className="visit-card-top"><Store size={20} /><span>YOUR LITTLE BAKERY</span></div>
            <div className="visit-card-mark"><img src="/chanda-logo.webp" alt="Chanda Bakery logo" width="72" height="75" loading="lazy" decoding="async" /></div>
            <strong>Chanda Bakery</strong>
            <p>Made with love, just around the corner.</p>
            <div className="visit-card-bottom"><span>DIBIYAPUR · EST. WITH LOVE</span><Heart size={16} /></div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-main">
          <div className="footer-brand">
            <Brand compact lazy />
            <p>Freshly baked cakes and familiar flavours for the moments that bring us together.</p>
            <a className="footer-whatsapp" href={whatsappEnquiryUrl} target="_blank" rel="noreferrer"><MessageCircle size={15} /> Say hello on WhatsApp <ArrowUpRight size={14} /></a>
          </div>
          <nav className="footer-column" aria-label="Explore Chanda Bakery">
            <h2>Explore</h2>
            <a href="#menu">Our cakes</a><a href="#story">Our story</a><a href="#visit">Find the bakery</a><a href="/account">My account</a>
          </nav>
          <div className="footer-column footer-location">
            <h2>Come say hello</h2>
            <p><MapPin size={15} /><span>1369, Nehru Kunj, Gail Gaon,<br />Dibiyapur, Uttar Pradesh 206244</span></p>
            <a href={directionsUrl} target="_blank" rel="noreferrer">Get directions <ArrowUpRight size={14} /></a>
            <a href={googleListingUrl} target="_blank" rel="noreferrer">Check today's hours <ArrowUpRight size={14} /></a>
          </div>
          <div className="footer-column footer-contact">
            <h2>Let's talk cake</h2>
            <a href={`tel:${phoneNumber}`}><Phone size={15} /> +91 81930 83083</a>
            <span>Call or WhatsApp for cake enquiries.</span>
            <a className="footer-contact-link" href={whatsappEnquiryUrl} target="_blank" rel="noreferrer">Ask us a question <ArrowRight size={14} /></a>
          </div>
        </div>
        <div className="footer-bottom"><span>© {new Date().getFullYear()} Chanda Bakery</span><span><Heart size={13} /> Made with love in Dibiyapur</span></div>
      </footer>

      {notice && <div className="toast"><Check size={16} /> {notice}</div>}
      {cartCount > 0 && !cartOpen && !checkoutOpen && (
        <button type="button" className="mobile-bag-bar" onClick={() => setCartOpen(true)}>
          <span><ShoppingBag size={17} /> {cartCount} cake{cartCount === 1 ? "" : "s"} · {money(cartTotal)}</span>
          <strong>View bag <ArrowRight size={15} /></strong>
        </button>
      )}
      <div className="mobile-sticky-cta" role="region" aria-label="Quick contact actions">
        <a className="mobile-cta-call" href={`tel:${phoneNumber}`}>
          <Phone size={18} />
          <span>Call Now</span>
        </a>
        <a className="mobile-cta-whatsapp" href={whatsappEnquiryUrl} target="_blank" rel="noreferrer">
          <MessageCircle size={18} />
          <span>WhatsApp</span>
        </a>
      </div>
      <BakeryAssistant products={products} onAdd={addToCart} onOpenMenu={() => document.querySelector("#menu")?.scrollIntoView({ behavior: "smooth" })} />
      {cartOpen && <div className="drawer-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setCartOpen(false)}><aside className="cart-drawer"><div className="drawer-heading"><div><span className="eyebrow">A LITTLE SOMETHING GOOD</span><h3>Your bag <span>({cartCount})</span></h3></div><button className="icon-button" onClick={() => setCartOpen(false)} aria-label="Close bag"><X size={20} /></button></div>{cart.length === 0 ? <div className="cart-empty"><ShoppingBag size={30} /><strong>Your bag is waiting for cake.</strong><button className="button button-primary" onClick={() => { setCartOpen(false); document.querySelector("#menu")?.scrollIntoView({ behavior: "smooth" }); }}>Explore the menu <ArrowRight size={15} /></button></div> : <><div className="cart-items">{cart.map((item) => <div className="cart-item" key={item.key}><div className="cart-item-art"><CakeSlice size={20} /></div><div className="cart-item-info"><strong>{item.name}</strong><small>{item.weight} · {money(item.price)} each</small><div className="quantity-control"><button onClick={() => changeQuantity(item.key, -1)} aria-label={`Remove one ${item.name}`}><Minus size={13} /></button><span>{item.quantity}</span><button onClick={() => changeQuantity(item.key, 1)} aria-label={`Add one ${item.name}`}><Plus size={13} /></button></div></div><b>{money(item.price * item.quantity)}</b></div>)}</div><div className="cart-summary"><div><span>Subtotal</span><strong>{money(cartTotal)}</strong></div><small>We'll confirm your pickup or delivery details with you.</small><button className="button button-primary button-full" onClick={() => { setCartOpen(false); setCheckoutOpen(true); }}>Continue to checkout <ArrowRight size={16} /></button></div></>}</aside></div>}
      {checkoutOpen && <Checkout cart={cart} total={cartTotal} operations={operations} syncing={syncing} onRetrySync={onRetrySync} onClose={() => setCheckoutOpen(false)} onSuccess={(order) => { setCart([]); setCheckoutOpen(false); onOrderPlaced(order); }} />}
    </>
  );
}

function ProductCard({ product, onAdd }) {
  return <article className="product-card">
    <div className="product-image">
      <img src={product.imageUrl} alt={product.name} width="400" height="296" loading="lazy" decoding="async" />
      <span className="product-heart"><Heart size={16} /></span>
      {product.featured && <span className="product-tag">BAKERY FAVOURITE</span>}
    </div>
    <div className="product-info">
      <span className="product-category">{product.category}</span>
      <h3>{product.name}</h3>
      {product.halfPrice ? <>
        <div className="product-prices">
          <span><small>½ kg</small><strong>{money(product.halfPrice)}</strong></span>
          <i />
          <span><small>1 kg</small><strong>{money(product.kiloPrice)}</strong></span>
        </div>
        <div className="product-buttons">
          <button onClick={() => onAdd(product, "0.5kg")}>½ kg <Plus size={14} /></button>
          <button onClick={() => onAdd(product, "1kg")}>1 kg <Plus size={14} /></button>
        </div>
      </> : (
        <a className="enquire-link" href={`https://wa.me/${phoneNumber.replace("+", "")}?text=${encodeURIComponent(`Hi Chanda Bakery, I'd like to enquire about ${product.name}.`)}`} target="_blank" rel="noreferrer">
          Ask us for today's price <ArrowRight size={14} />
        </a>
      )}
    </div>
  </article>;
}

function BakeryAssistant({ products, onAdd, onOpenMenu }) {
  const [launcherVisible, setLauncherVisible] = useState(false);
  const [nudgeVisible, setNudgeVisible] = useState(false);
  const [nudgeDismissed, setNudgeDismissed] = useState(false);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState([{
    id: 0,
    role: "assistant",
    text: "Hi there! Welcome to Chanda Bakery. What are we celebrating today?",
    actions: []
  }]);
  const endRef = useRef(null);

  useEffect(() => {
    const showLauncherTimer = window.setTimeout(() => setLauncherVisible(true), 5000);
    const showNudgeTimer = window.setTimeout(() => {
      setNudgeVisible(true);
    }, 30000);
    const handleMouseLeave = (event) => {
      if (event.clientY <= 12) {
        setLauncherVisible(true);
        setNudgeVisible(true);
      }
    };
    document.addEventListener("mouseleave", handleMouseLeave);
    return () => {
      window.clearTimeout(showLauncherTimer);
      window.clearTimeout(showNudgeTimer);
      document.removeEventListener("mouseleave", handleMouseLeave);
    };
  }, []);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, open]);

  if (!launcherVisible && !open) return null;

  const send = (value = draft) => {
    const question = value.trim();
    if (!question) return;
    const reply = createAssistantReply(question, products);
    setMessages((current) => [
      ...current,
      { id: Date.now(), role: "customer", text: question, actions: [] },
      { id: Date.now() + 1, role: "assistant", ...reply }
    ]);
    setDraft("");
  };
  const handleAction = (action) => {
    if (action.kind === "menu") {
      onOpenMenu();
      return;
    }
    if (action.kind === "add") {
      const product = products.find((item) => item.id === action.productId);
      if (product) onAdd(product, action.weight);
    }
  };

  return <div className="assistant-widget">
    {!open && nudgeVisible && !nudgeDismissed && (
      <div className="assistant-nudge" role="dialog" aria-label="Bakery help prompt">
        <div>
          <strong>Need help choosing a cake?</strong>
          <p>Ask our helper for flavours, prices, or message us on WhatsApp.</p>
          <button type="button" className="button button-primary" onClick={() => { setNudgeDismissed(true); setOpen(true); }}>
            Chat now <ArrowRight size={15} />
          </button>
        </div>
        <button
          type="button"
          className="assistant-nudge-close"
          onClick={() => setNudgeDismissed(true)}
          aria-label="Close popup"
        >
          <X size={20} />
        </button>
      </div>
    )}
    {open && <section className="assistant-panel" aria-label="Chanda Bakery chat helper">
      <header className="assistant-header">
        <div className="assistant-avatar"><CakeSlice size={18} /></div>
        <div><strong>A little help from Chanda</strong><small><span /> Menu &amp; bakery information</small></div>
        <button className="assistant-close" onClick={() => setOpen(false)} aria-label="Close bakery helper"><X size={20} /></button>
      </header>
      <div className="assistant-messages" role="log" aria-live="polite">
        {messages.map((message) => <div className={`assistant-message ${message.role}`} key={message.id}>
          <p>{message.text}</p>
          {message.actions?.length > 0 && <div className="assistant-actions">{message.actions.map((action, index) => {
            const key = `${message.id}-${index}`;
            if (action.kind === "link") return <a className="assistant-action" href={action.href} target={action.href?.startsWith("http") ? "_blank" : undefined} rel={action.href?.startsWith("http") ? "noreferrer" : undefined} key={key}>{action.label}<ArrowUpRight size={13} /></a>;
            return <button className="assistant-action" key={key} onClick={() => handleAction(action)}>{action.label}{action.kind === "add" ? <Plus size={13} /> : <ArrowRight size={13} />}</button>;
          })}</div>}
        </div>)}
        {messages.length === 1 && <div className="assistant-prompts">{["What’s popular?", "Help me choose", "Pickup or delivery?"].map((prompt) => <button key={prompt} onClick={() => send(prompt)}>{prompt}</button>)}</div>}
        <div ref={endRef} />
      </div>
      <form className="assistant-input" onSubmit={(event) => { event.preventDefault(); send(); }}>
        <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Ask about a flavour…" aria-label="Ask Chanda Bakery a question" maxLength={300} />
        <button type="submit" disabled={!draft.trim()} aria-label="Send message"><Send size={16} /></button>
      </form>
      <p className="assistant-footnote">For special requests or anything we can’t confirm, we’ll connect you with the bakery team.</p>
    </section>}
    <button
      className={`assistant-launcher ${open ? "launcher-open" : ""}`}
      onClick={() => { setNudgeDismissed(true); setOpen((value) => !value); }}
      aria-label={open ? "Close bakery helper" : "Chat with Chanda Bakery"}
      aria-expanded={open}
    >
      {open ? <X size={21} /> : <><MessageCircle size={21} /><span>Need a hand?</span><i /></>}
    </button>
  </div>;
}

function Checkout({ cart, total, operations, syncing, onRetrySync, onClose, onSuccess }) {
  const safeOperations = operations || { pickupEnabled: true, deliveryEnabled: false, minimumLeadTimeHours: 0, maximumOrdersPerDay: 0, deliveryZones: [] };
  const initialFulfillment = safeOperations.pickupEnabled ? "pickup" : "delivery";
  const [form, setForm] = useState({
    name: "", phone: "", email: "", fulfillment: initialFulfillment, address: "",
    postalCode: safeOperations.deliveryZones[0]?.postalCode || "", requestedAt: "",
    paymentMethod: "upi", notes: ""
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => {
    if (!operations) return;
    setForm((current) => ({
      ...current,
      fulfillment: operations.pickupEnabled ? (current.fulfillment === "delivery" && operations.deliveryEnabled ? "delivery" : "pickup") : "delivery",
      postalCode: current.postalCode || operations.deliveryZones[0]?.postalCode || ""
    }));
  }, [operations]);
  const submit = async (event) => {
    event.preventDefault();
    if (!operations) {
      setError("Still checking live bakery pickup and delivery availability. Please try again in a moment.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const { order } = await api("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          customer: { name: form.name, phone: form.phone, email: form.email, address: form.address },
          items: cart.map((item) => ({ productId: item.productId, weight: item.weight, quantity: item.quantity })),
          fulfillment: form.fulfillment,
          requestedAt: form.requestedAt || null,
          deliveryPostalCode: form.fulfillment === "delivery" ? form.postalCode : null,
          source: "website",
          paymentMethod: form.paymentMethod,
          notes: form.notes
        })
      });
      onSuccess(order);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const deliveryZone = safeOperations.deliveryZones.find((zone) => zone.postalCode === form.postalCode);
  const deliveryAvailable = safeOperations.deliveryEnabled && safeOperations.deliveryZones.length > 0;
  const orderTotal = total + (form.fulfillment === "delivery" ? deliveryZone?.fee || 0 : 0);
  const minimumDateTime = minimumIndiaDateTime(safeOperations.minimumLeadTimeHours);
  const canPlaceOrder = Boolean(operations) && (safeOperations.pickupEnabled || deliveryAvailable);
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><form className="checkout-modal" onSubmit={submit}>
    <div className="modal-heading"><div><span className="eyebrow">LET'S MAKE IT OFFICIAL</span><h3>One sweet order.</h3></div><button type="button" className="icon-button" onClick={onClose} aria-label="Close checkout"><X size={20} /></button></div>
    <div className="checkout-order-summary"><span>{cart.reduce((sum, item) => sum + item.quantity, 0)} cake{cart.length === 1 && cart[0].quantity === 1 ? "" : "s"}{form.fulfillment === "delivery" && deliveryZone ? ` · delivery ${money(deliveryZone.fee)}` : ""}</span><strong>{money(orderTotal)}</strong></div>
    {!operations && (
      <div className="checkout-sync-banner" role="status">
        <span>{syncing ? "Checking live pickup & delivery availability…" : "Live bakery availability hasn't synced yet."}</span>
        {!syncing && <button type="button" className="text-action" onClick={onRetrySync}><RefreshCw size={14} /> Retry</button>}
      </div>
    )}
    <div className="form-grid">
      <label>Your name<input required minLength="2" maxLength="100" value={form.name} onChange={(event) => set("name", event.target.value)} placeholder="The name we should know" /></label>
      <label>Phone number<input required minLength="7" maxLength="25" value={form.phone} onChange={(event) => set("phone", event.target.value)} placeholder="+91" /></label>
      <label className="form-span">Email <span>(optional)</span><input type="email" value={form.email} onChange={(event) => set("email", event.target.value)} placeholder="you@example.com" /></label>
      <label>How would you like it?<select value={form.fulfillment} onChange={(event) => set("fulfillment", event.target.value)}>{safeOperations.pickupEnabled && <option value="pickup">I'll pick it up</option>}{deliveryAvailable && <option value="delivery">I'd like delivery</option>}</select></label>
      <label>Pay at the bakery<select value={form.paymentMethod} onChange={(event) => set("paymentMethod", event.target.value)}><option value="upi">UPI</option><option value="cash">Cash</option></select></label>
      {form.fulfillment === "delivery" && <>
        <label className="form-span">Delivery area<select required value={form.postalCode} onChange={(event) => set("postalCode", event.target.value)}>{safeOperations.deliveryZones.map((zone) => <option key={zone.postalCode} value={zone.postalCode}>{zone.postalCode} · {zone.fee ? `delivery ${money(zone.fee)}` : "no delivery fee"}</option>)}</select></label>
        <label className="form-span">Delivery address<input required maxLength="500" value={form.address} onChange={(event) => set("address", event.target.value)} placeholder="House, street, locality, city" /></label>
        {deliveryZone?.minimumOrder > total && <p className="form-span checkout-inline-note">This area has a {money(deliveryZone.minimumOrder)} minimum order.</p>}
      </>}
      {(safeOperations.minimumLeadTimeHours > 0 || safeOperations.maximumOrdersPerDay > 0) && <label className="form-span">Requested pickup or delivery time<input type="datetime-local" required min={minimumDateTime} value={form.requestedAt} onChange={(event) => set("requestedAt", event.target.value)} /><small>Choose a time at least {safeOperations.minimumLeadTimeHours} hours ahead. We’ll confirm it with you.</small></label>}
      {safeOperations.minimumLeadTimeHours === 0 && safeOperations.maximumOrdersPerDay === 0 && <label className="form-span">Requested pickup or delivery time <span>(optional)</span><input type="datetime-local" min={minimumDateTime} value={form.requestedAt} onChange={(event) => set("requestedAt", event.target.value)} /></label>}
      <label className="form-span">A note for our bakers <span>(optional)</span><textarea rows="2" maxLength="500" value={form.notes} onChange={(event) => set("notes", event.target.value)} placeholder="A message on the cake, a special request..." /></label>
    </div>
    {operations && !canPlaceOrder && <div className="form-error" role="status">Online ordering is temporarily unavailable. Please call or WhatsApp the bakery.</div>}
    {error && <div className="form-error" role="alert">{error}</div>}
    <p className="checkout-note"><Clock3 size={15} /> We’ll call to confirm your order and collection time. Payment is arranged directly with the bakery.</p>
    <button disabled={submitting || !canPlaceOrder || (form.fulfillment === "delivery" && (!deliveryZone || total < deliveryZone.minimumOrder))} className="button button-primary button-full">{submitting ? "Placing your order…" : !operations ? "Checking availability…" : <>Place your order · {money(orderTotal)} <ArrowRight size={16} /></>}</button>
  </form></div>;
}

function OrderConfirmation({ order, onClose }) {
  return <div className="modal-backdrop"><div className="confirmation-modal"><div className="confirmation-mark"><Check size={28} /></div><span className="eyebrow">MADE IT TO OUR BAKERS</span><h2>That's a <em>sweet</em> choice.</h2><p>Your order <strong>{order.public_id}</strong> is in. We'll give you a call shortly to confirm the details.</p><div className="confirmation-total"><span>Order total</span><strong>{money(order.total)}</strong></div><a className="button button-primary button-full" href={`https://wa.me/${phoneNumber.replace("+", "")}?text=${encodeURIComponent(`Hi Chanda Bakery! I just placed order ${order.public_id}.`)}`} target="_blank" rel="noreferrer">Message us on WhatsApp <ArrowRight size={16} /></a><button className="confirmation-close" onClick={onClose}>Back to the bakery</button></div></div>;
}

function App() {
  const [products, setProducts] = useState(initialMenuProducts);
  const [operations, setOperations] = useState(null);
  const [syncing, setSyncing] = useState(true);
  const [syncError, setSyncError] = useState("");
  const [confirmation, setConfirmation] = useState(null);
  const admin = window.location.pathname.startsWith("/admin");
  const account = window.location.pathname.startsWith("/account");

  useEffect(() => {
    const robotsMeta = document.querySelector('meta[name="robots"]');
    if (admin) {
      document.title = "Bakery Team Workspace — Chanda Bakery";
      if (robotsMeta) robotsMeta.setAttribute("content", "noindex, nofollow");
    } else if (account) {
      document.title = "My Account — Chanda Bakery";
      if (robotsMeta) robotsMeta.setAttribute("content", "noindex, nofollow");
    }
  }, [admin, account]);

  const syncCatalog = useCallback(() => {
    setSyncing(true);
    setSyncError("");
    Promise.all([api("/api/products"), api("/api/operations")])
      .then(([productData, operationData]) => {
        setProducts(productData);
        setOperations(operationData);
      })
      .catch((error) => setSyncError(error.message))
      .finally(() => setSyncing(false));
  }, []);

  useEffect(() => {
    localStorage.removeItem("chanda-customer-token");
    localStorage.removeItem("chanda-owner-token");
    localStorage.removeItem("chanda-customer");
    syncCatalog();
  }, [syncCatalog]);

  if (admin) {
    return (
      <Suspense fallback={<div className="admin-loading"><span className="loader" />Opening the bakery...</div>}>
        <Admin products={products} />
      </Suspense>
    );
  }
  if (account) {
    return (
      <Suspense fallback={<div className="page-loading"><span className="loader" />Opening your account...</div>}>
        <CustomerAccount />
      </Suspense>
    );
  }
  return <>
    <Shop
      products={products}
      operations={operations}
      syncError={syncError}
      syncing={syncing}
      onRetrySync={syncCatalog}
      onOrderPlaced={setConfirmation}
    />
    {confirmation && <OrderConfirmation order={confirmation} onClose={() => setConfirmation(null)} />}
  </>;
}

export default App;
