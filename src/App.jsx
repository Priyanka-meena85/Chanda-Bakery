import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, ArrowUpRight, BadgeCheck, CakeSlice, Check,
  ChevronDown, Clock3, Cookie, Gift, Heart, MapPin, Menu, MessageCircle, Minus,
  Phone, Plus, RefreshCw, Search, Send, ShieldCheck, ShoppingBag, Sparkles,
  Store, UserRound, X
} from "lucide-react";

const HERO_FLOWERS = Array.from({ length: 6 }, (_, index) => index * 60);

const OCCASION_OPTIONS = [
  { id: "Birthday", label: "Birthday", Icon: CakeSlice },
  { id: "Anniversary", label: "Anniversary", Icon: Heart },
  { id: "Kids Celebration", label: "Kids Celebration", Icon: Sparkles },
  { id: "Thank You / Gift", label: "Thank You / Gift", Icon: Gift },
  { id: "Other", label: "Other", Icon: BadgeCheck }
];
import { createAssistantReply } from "./bakery-assistant.js";
import { api, fetchSessionUser } from "./api.js";
import { seedProducts } from "../server/seed.js";
import {
  Brand, celebrationAddons, directionsUrl, fallbackOperations, googleListingUrl,
  minimumIndiaDateTime, money, phoneNumber, statusNames, whatsappEnquiryUrl
} from "./shared.jsx";

const Admin = lazy(() => import("./Admin.jsx"));
const CustomerAccount = lazy(() => import("./Account.jsx"));

const initialMenuProducts = seedProducts.map((product) => ({ ...product, active: true }));
const cartStorageKey = "chanda-cart-v1";
const savedStorageKey = "chanda-saved-v1";

function readStoredList(storage, key) {
  try {
    const raw = storage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function Shop({ products, operations, currentCustomer, syncError, syncing, onRetrySync, onOrderPlaced }) {
  const [category, setCategory] = useState("All cakes");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("featured");
  const [savedIds, setSavedIds] = useState(() => readStoredList(window.localStorage, savedStorageKey));
  const [cart, setCart] = useState(() => readStoredList(window.sessionStorage, cartStorageKey));
  const [addons, setAddons] = useState([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("home");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const elements = document.querySelectorAll(".reveal");
    if (!elements.length || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("in-view");
          observer.unobserve(entry.target);
        }
      }
    }, { threshold: 0.15, rootMargin: "0px 0px -40px 0px" });
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    try {
      window.sessionStorage.setItem(cartStorageKey, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors in private browsing.
    }
  }, [cart]);
  useEffect(() => {
    try {
      window.localStorage.setItem(savedStorageKey, JSON.stringify(savedIds));
    } catch {
      // Ignore storage quota errors in private browsing.
    }
  }, [savedIds]);
  useEffect(() => {
    if (typeof IntersectionObserver !== "function") return undefined;
    const ids = ["home", "how-to-order", "menu", "track-order", "story", "faq", "visit"];
    const elements = ids.map((id) => document.getElementById(id)).filter(Boolean);
    if (!elements.length) return undefined;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio);
      if (visible[0]?.target?.id) setActiveSection(visible[0].target.id);
    }, { rootMargin: "-25% 0px -55% 0px", threshold: [0.1, 0.35] });
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);
  const toggleSaved = (id) => setSavedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const categories = useMemo(() => {
    const standard = ["Chocolate", "Classic", "Fruit", "Indian favourites", "Dry cakes"];
    const available = new Set(products.map((product) => product.category));
    return [
      "All cakes",
      "Bakery favourites",
      ...(savedIds.length > 0 ? [`Saved (${savedIds.length})`] : []),
      "Under ₹500",
      ...standard,
      ...[...available].filter((item) => !standard.includes(item)).sort()
    ];
  }, [products, savedIds.length]);
  const visibleProducts = useMemo(() => {
    const filtered = products.filter((product) => {
      const categoryMatches = category === "All cakes"
        || (category === "Bakery favourites" ? product.featured
          : category.startsWith("Saved (") ? savedIds.includes(product.id)
            : category === "Under ₹500" ? Boolean(product.halfPrice && product.halfPrice <= 500)
              : product.category === category);
      return categoryMatches && product.name.toLowerCase().includes(search.trim().toLowerCase());
    });
    if (sortBy === "price-asc") {
      return [...filtered].sort((a, b) => (a.halfPrice ?? 999999) - (b.halfPrice ?? 999999));
    }
    if (sortBy === "price-desc") {
      return [...filtered].sort((a, b) => (b.halfPrice ?? -1) - (a.halfPrice ?? -1));
    }
    return filtered;
  }, [category, products, savedIds, search, sortBy]);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = cart.reduce((total, item) => total + item.price * item.quantity, 0);
  const selectedAddons = celebrationAddons.filter((addon) => addons.includes(addon.id));
  const addonsTotal = selectedAddons.reduce((sum, addon) => sum + addon.price, 0);
  const grandTotal = cartTotal + addonsTotal;
  const toggleAddon = (id) => setAddons((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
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
          {[
            ["home", "Home"],
            ["how-to-order", "How to order"],
            ["menu", "Our cakes"],
            ["track-order", "Track order"],
            ["story", "Our story"],
            ["faq", "FAQs"],
            ["visit", "Find us"]
          ].map(([id, label]) => (
            <a key={id} className={activeSection === id ? "nav-active" : ""} href={`#${id}`}>{label}</a>
          ))}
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
          <a href="#track-order" onClick={() => setMobileMenuOpen(false)}>Track order</a>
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
            <div className="hero-flower-ring" aria-hidden="true">
              {HERO_FLOWERS.map((angle) => <span key={angle} style={{ transform: `rotate(${angle}deg)` }}><i style={{ transform: `rotate(${-angle}deg)`, animationDelay: `${angle / 60 * 0.4}s` }}>🌸</i></span>)}
            </div>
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
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> A LITTLE CELEBRATION, MADE SIMPLE</div>
              <h2>Your cake is just<br /><em>a few sweet steps away.</em></h2>
            </div>
            <a className="button button-outline" href="#menu">Explore the cake menu <ArrowRight size={15} /></a>
          </div>
          <div className="order-steps">
            <article className="order-step reveal" style={{ transitionDelay: "0ms" }}><span className="order-step-number">01</span><span className="order-step-icon"><CakeSlice size={20} /></span><h3>Find your favourite</h3><p>Browse the menu, check ½ kg or 1 kg servings, and pick your flavour.</p></article>
            <article className="order-step reveal" style={{ transitionDelay: "90ms" }}><span className="order-step-number">02</span><span className="order-step-icon"><ShoppingBag size={20} /></span><h3>Customize &amp; place order</h3><p>Choose eggless style, cake message, candles or topper, and checkout in seconds.</p></article>
            <article className="order-step reveal" style={{ transitionDelay: "180ms" }}><span className="order-step-number">03</span><span className="order-step-icon"><Phone size={20} /></span><h3>We bake &amp; confirm</h3><p>Our bakery team calls to confirm collection or local Dibiyapur delivery.</p></article>
          </div>
        </section>

        <section className="menu-section section-wrap" id="menu">
          <div className="section-heading">
            <div><div className="eyebrow"><span className="eyebrow-line" /> A CAKE FOR EVERY KIND OF DAY</div><h2>A little something <em>sweet.</em></h2></div>
            <p>From timeless favourites to the one you've been dreaming about. Every cake is baked fresh to order.</p>
          </div>
          <div className="menu-toolbar">
            <div className="category-list" role="tablist" aria-label="Cake categories">
              {categories.map((item) => <button key={item} className={category === item ? "category-chip active" : "category-chip"} onClick={() => setCategory(item)}>{item}</button>)}
            </div>
            <div className="menu-controls-right">
              <label className="search-field">
                <Search size={16} />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a flavour" aria-label="Search cakes" />
                {search && <button type="button" className="search-clear" onClick={() => setSearch("")} aria-label="Clear search"><X size={14} /></button>}
              </label>
              <select className="sort-select" value={sortBy} onChange={(event) => setSortBy(event.target.value)} aria-label="Sort cakes">
                <option value="featured">Featured</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
              </select>
            </div>
          </div>
          {(category !== "All cakes" || search.trim() || sortBy !== "featured" || syncError) && (
            <div className="menu-meta-bar">
              <span>Showing {visibleProducts.length} of {products.length} cakes</span>
              <div className="menu-meta-actions">
                {(category !== "All cakes" || search.trim() || sortBy !== "featured") && (
                  <button type="button" className="text-action" onClick={() => { setCategory("All cakes"); setSearch(""); setSortBy("featured"); }}>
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
            {visibleProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                saved={savedIds.includes(product.id)}
                onToggleSave={() => toggleSaved(product.id)}
                onQuickView={() => setQuickViewProduct(product)}
                onAdd={addToCart}
              />
            ))}
            {visibleProducts.length === 0 && <div className="empty-products"><Cookie size={25} /><p>No cakes found. Try another flavour or filter.</p><button type="button" className="button button-outline" onClick={() => { setCategory("All cakes"); setSearch(""); setSortBy("featured"); }}>Show all cakes</button></div>}
          </div>
          <div className="menu-footnote"><span><BadgeCheck size={16} /> Prices in INR · freshly prepared to order (eggless available on request)</span><a href={`tel:${phoneNumber}`}>Have a special request? Call us <ArrowRight size={14} /></a></div>
          <CustomCakeBanner />
        </section>

        <TrackOrderSection />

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
          <div className="story-copy reveal"><div className="eyebrow"><span className="eyebrow-line" /> FROM OUR OVEN, WITH LOVE</div><h2>Some things just<br />taste like <em>together.</em></h2><p>At Chanda Bakery, we believe the best part of a cake is the people gathered around it. We're a neighbourhood bakery in Dibiyapur, making the classics you love and the memories you keep.</p><a className="button button-outline" href={whatsappEnquiryUrl} target="_blank" rel="noreferrer">Tell us what you're celebrating <ArrowRight size={16} /></a></div>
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
          <div className="visit-copy reveal">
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
          <span><ShoppingBag size={17} /> {cartCount} cake{cartCount === 1 ? "" : "s"} · {money(grandTotal)}</span>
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
      <BakeryAssistant
        products={products}
        onAdd={addToCart}
        onOpenMenu={() => document.querySelector("#menu")?.scrollIntoView({ behavior: "smooth" })}
        onOpenTrack={() => document.querySelector("#track-order")?.scrollIntoView({ behavior: "smooth" })}
      />
      {cartOpen && <div className="drawer-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setCartOpen(false)}><aside className="cart-drawer"><div className="drawer-heading"><div><span className="eyebrow">A LITTLE SOMETHING GOOD</span><h3>Your bag <span>({cartCount})</span></h3></div><button className="icon-button" onClick={() => setCartOpen(false)} aria-label="Close bag"><X size={20} /></button></div>{cart.length === 0 ? <div className="cart-empty"><ShoppingBag size={30} /><strong>Your bag is waiting for cake.</strong><button className="button button-primary" onClick={() => { setCartOpen(false); document.querySelector("#menu")?.scrollIntoView({ behavior: "smooth" }); }}>Explore the menu <ArrowRight size={15} /></button></div> : <><div className="cart-items">{cart.map((item) => <div className="cart-item" key={item.key}><div className="cart-item-art"><CakeSlice size={20} /></div><div className="cart-item-info"><strong>{item.name}</strong><small>{item.weight} · {money(item.price)} each</small><div className="quantity-control"><button onClick={() => changeQuantity(item.key, -1)} aria-label={`Remove one ${item.name}`}><Minus size={13} /></button><span>{item.quantity}</span><button onClick={() => changeQuantity(item.key, 1)} aria-label={`Add one ${item.name}`}><Plus size={13} /></button></div></div><b>{money(item.price * item.quantity)}</b></div>)}</div><div className="cart-addons"><span className="cart-addons-title">Complete your celebration (optional)</span><div className="cart-addon-list">{celebrationAddons.map((addon) => { const active = addons.includes(addon.id); return <button type="button" key={addon.id} className={`cart-addon-chip ${active ? "active" : ""}`} onClick={() => toggleAddon(addon.id)}><span className="cart-addon-name">{active ? <Check size={14} /> : <Plus size={14} />} {addon.label}</span><b>+{money(addon.price)}</b></button>; })}</div></div><div className="cart-summary"><div><span>Subtotal</span><strong>{money(grandTotal)}</strong></div><small>We'll confirm your pickup or delivery details with you.</small><button className="button button-primary button-full" onClick={() => { setCartOpen(false); setCheckoutOpen(true); }}>Continue to checkout <ArrowRight size={16} /></button></div></>}</aside></div>}
      {quickViewProduct && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setQuickViewProduct(null)}>
          <div className="quick-view-modal" role="dialog" aria-label={quickViewProduct.name}>
            <button type="button" className="icon-button quick-view-close" onClick={() => setQuickViewProduct(null)} aria-label="Close cake details"><X size={20} /></button>
            <div className="quick-view-media">
              <img src={quickViewProduct.imageUrl} alt={`${quickViewProduct.name} cake`} width="520" height="360" />
              {quickViewProduct.featured && <span className="product-tag">BAKERY FAVOURITE</span>}
            </div>
            <div className="quick-view-body">
              <div className="product-meta-row">
                <span className="product-category">{quickViewProduct.category}</span>
                {quickViewProduct.halfPrice && <span className="product-diet-badge">Eggless available</span>}
              </div>
              <h3>{quickViewProduct.name}</h3>
              <p className="quick-view-desc">Freshly handcrafted at Chanda Bakery in Dibiyapur. Choose 100% Eggless or Classic preparation at checkout, with a custom message piped on top.</p>
              {quickViewProduct.halfPrice ? (
                <div className="quick-view-actions">
                  <button type="button" className="button button-outline" onClick={() => { addToCart(quickViewProduct, "0.5kg"); setQuickViewProduct(null); }}>
                    Add ½ kg · {money(quickViewProduct.halfPrice)} <small>(4–6 serves)</small>
                  </button>
                  <button type="button" className="button button-primary" onClick={() => { addToCart(quickViewProduct, "1kg"); setQuickViewProduct(null); }}>
                    Add 1 kg · {money(quickViewProduct.kiloPrice)} <small>(8–12 serves)</small>
                  </button>
                </div>
              ) : (
                <a className="button button-primary button-full" href={`https://wa.me/${phoneNumber.replace("+", "")}?text=${encodeURIComponent(`Hi Chanda Bakery, I'd like to enquire about ${quickViewProduct.name}.`)}`} target="_blank" rel="noreferrer">
                  <MessageCircle size={16} /> Ask price on WhatsApp
                </a>
              )}
            </div>
          </div>
        </div>
      )}
      {checkoutOpen && <Checkout cart={cart} addons={addons} addonsTotal={addonsTotal} total={grandTotal} currentCustomer={currentCustomer} operations={operations} syncing={syncing} onRetrySync={onRetrySync} onToggleAddon={toggleAddon} onClose={() => setCheckoutOpen(false)} onSuccess={(order) => { setCart([]); setAddons([]); setCheckoutOpen(false); onOrderPlaced(order); }} />}
    </>
  );
}

function ProductCard({ product, saved, onToggleSave, onQuickView, onAdd }) {
  const [addedWeight, setAddedWeight] = useState("");
  const handleAdd = (weight) => {
    onAdd(product, weight);
    setAddedWeight(weight);
    window.setTimeout(() => setAddedWeight((current) => current === weight ? "" : current), 1200);
  };
  return <article className="product-card">
    <div className="product-image">
      <button type="button" className="product-image-trigger" onClick={onQuickView} aria-label={`Inspect ${product.name}`}>
        <img src={product.imageUrl} alt={`${product.name} celebration cake at Chanda Bakery Dibiyapur`} width="400" height="296" loading="lazy" decoding="async" />
      </button>
      <button type="button" className={`product-heart ${saved ? "saved" : ""}`} onClick={onToggleSave} aria-label={saved ? `Remove ${product.name} from saved` : `Save ${product.name}`} aria-pressed={saved}>
        <Heart size={16} fill={saved ? "currentColor" : "none"} />
      </button>
      {product.featured && <span className="product-tag">BAKERY FAVOURITE</span>}
    </div>
    <div className="product-info">
      <div className="product-meta-row">
        <span className="product-category">{product.category}</span>
        {product.halfPrice && <span className="product-diet-badge" title="Eggless preparation available on request">Eggless req.</span>}
      </div>
      <h3><button type="button" className="product-title-trigger" onClick={onQuickView}>{product.name}</button></h3>
      {product.halfPrice ? <>
        <div className="product-prices">
          <span><small>½ kg · 4–6 serves</small><strong>{money(product.halfPrice)}</strong></span>
          <i />
          <span><small>1 kg · 8–12 serves</small><strong>{money(product.kiloPrice)}</strong></span>
        </div>
        <div className="product-buttons">
          <button type="button" className={addedWeight === "0.5kg" ? "added" : ""} onClick={() => handleAdd("0.5kg")}>
            {addedWeight === "0.5kg" ? <><Check size={14} /> Added</> : <>½ kg <Plus size={14} /></>}
          </button>
          <button type="button" className={addedWeight === "1kg" ? "added" : ""} onClick={() => handleAdd("1kg")}>
            {addedWeight === "1kg" ? <><Check size={14} /> Added</> : <>1 kg <Plus size={14} /></>}
          </button>
        </div>
      </> : (
        <a className="enquire-link" href={`https://wa.me/${phoneNumber.replace("+", "")}?text=${encodeURIComponent(`Hi Chanda Bakery, I'd like to enquire about ${product.name}.`)}`} target="_blank" rel="noreferrer">
          Ask us for today's price <ArrowRight size={14} />
        </a>
      )}
    </div>
  </article>;
}

function CustomCakeBanner() {
  const [occasion, setOccasion] = useState("Birthday");
  const [size, setSize] = useState("1.5 kg");
  const [flavour, setFlavour] = useState("Chocolate Truffle");
  const quoteUrl = `https://wa.me/${phoneNumber.replace("+", "")}?text=${encodeURIComponent(
    `Hi Chanda Bakery! I want a custom ${size} ${flavour} cake for a ${occasion}. Can you share design ideas and a quote?`
  )}`;
  return (
    <div className="custom-cake-banner">
      <div className="custom-cake-copy">
        <span className="eyebrow"><span className="eyebrow-line" /> CUSTOM &amp; PHOTO CAKES</span>
        <h3>Planning a birthday theme, photo cake, or 2-tier celebration?</h3>
        <p>Pick your occasion, size, and flavour — message our bakers directly for custom pricing in Dibiyapur.</p>
      </div>
      <div className="custom-cake-controls">
        <label>
          <span>Occasion</span>
          <select value={occasion} onChange={(event) => setOccasion(event.target.value)}>
            <option>Birthday</option>
            <option>Anniversary</option>
            <option>Kids Theme</option>
            <option>Engagement / Wedding</option>
          </select>
        </label>
        <label>
          <span>Weight / Size</span>
          <select value={size} onChange={(event) => setSize(event.target.value)}>
            <option>1 kg</option>
            <option>1.5 kg</option>
            <option>2 kg</option>
            <option>2-Tier Custom</option>
          </select>
        </label>
        <label>
          <span>Flavour</span>
          <select value={flavour} onChange={(event) => setFlavour(event.target.value)}>
            <option>Chocolate Truffle</option>
            <option>Rasmalai</option>
            <option>Red Velvet</option>
            <option>Black Forest</option>
            <option>Pineapple</option>
          </select>
        </label>
        <a className="button button-primary" href={quoteUrl} target="_blank" rel="noreferrer">
          <MessageCircle size={16} /> Get custom quote
        </a>
      </div>
    </div>
  );
}

function TrackOrderSection() {
  const [orderId, setOrderId] = useState("");
  const [phoneLast4, setPhoneLast4] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const steps = ["new", "confirmed", "in_production", "quality_check", "ready", "completed"];

  const lookup = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const data = await api(`/api/orders/track?orderId=${encodeURIComponent(orderId.trim())}&phoneLast4=${encodeURIComponent(phoneLast4.trim())}`);
      setResult(data.order);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  const activeIndex = result ? steps.indexOf(result.status) : -1;

  return (
    <section className="track-section section-wrap" id="track-order">
      <div className="track-card">
        <div className="track-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> ALREADY ORDERED?</div>
          <h2>Track your <em>cake order.</em></h2>
          <p>Enter your Order ID (like <strong>CB-00001</strong>) and the last 4 digits of your phone number to check live bakery progress.</p>
        </div>
        <form className="track-form" onSubmit={lookup}>
          <label>
            <span>Order ID</span>
            <input required value={orderId} onChange={(event) => setOrderId(event.target.value.toUpperCase())} placeholder="CB-00001" maxLength="16" />
          </label>
          <label>
            <span>Last 4 phone digits</span>
            <input required inputMode="numeric" pattern="[0-9]{4}" maxLength="4" value={phoneLast4} onChange={(event) => setPhoneLast4(event.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="3083" />
          </label>
          <button className="button button-primary" disabled={loading}>{loading ? "Checking…" : "Check status"}</button>
        </form>
        {error && <div className="form-error" role="alert">{error}</div>}
        {result && (
          <div className="track-result" role="status">
            <div className="track-result-head">
              <div>
                <strong>{result.public_id}</strong>
                <small>{result.items.map((item) => `${item.quantity} × ${item.product_name} (${item.weight})`).join(", ")}</small>
              </div>
              <span className={`status-pill status-${result.status}`}>{statusNames[result.status] || result.status}</span>
            </div>
            {result.status !== "cancelled" && (
              <div className="track-steps" aria-label="Order progress steps">
                {steps.map((step, index) => (
                  <span key={step} className={`track-step ${index <= activeIndex ? "done" : ""}`}>
                    <i>{index + 1}</i>
                    <small>{statusNames[step]}</small>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function BakeryAssistant({ products, onAdd, onOpenMenu, onOpenTrack }) {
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
    if (action.kind === "track") {
      setOpen(false);
      onOpenTrack?.();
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

function Checkout({ cart, addons = [], addonsTotal = 0, total, currentCustomer, operations, syncing, onRetrySync, onToggleAddon, onClose, onSuccess }) {
  const safeOperations = operations || fallbackOperations;
  const initialFulfillment = safeOperations.pickupEnabled ? "pickup" : "delivery";
  const [form, setForm] = useState({
    name: currentCustomer?.name || "",
    phone: "",
    email: currentCustomer?.email || "",
    fulfillment: initialFulfillment,
    address: "",
    postalCode: safeOperations.deliveryZones[0]?.postalCode || "",
    requestedAt: "",
    paymentMethod: "upi",
    eggPreference: "eggless",
    occasion: "Birthday",
    cakeMessage: "",
    notes: ""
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
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const deliveryZone = safeOperations.deliveryZones.find((zone) => zone.postalCode === form.postalCode);
  const deliveryAvailable = safeOperations.deliveryEnabled && safeOperations.deliveryZones.length > 0;
  const orderTotal = total + (form.fulfillment === "delivery" ? deliveryZone?.fee || 0 : 0);
  const minimumDateTime = minimumIndiaDateTime(safeOperations.minimumLeadTimeHours);
  const canPlaceOrder = safeOperations.pickupEnabled || deliveryAvailable;
  const whatsappOrderText = [
    "Hi Chanda Bakery! I'd like to place an order:",
    ...cart.map((item) => `• ${item.quantity}x ${item.name} (${item.weight}) — ${money(item.price * item.quantity)}`),
    ...(addons.length ? [`Add-ons: ${addons.map((id) => celebrationAddons.find((a) => a.id === id)?.label).filter(Boolean).join(", ")}`] : []),
    `Style: ${form.eggPreference === "eggless" ? "Eggless" : "Classic"}`,
    form.occasion ? `Occasion: ${form.occasion}` : "",
    form.cakeMessage ? `Message on cake: "${form.cakeMessage}"` : "",
    `Fulfillment: ${form.fulfillment}${form.address ? ` (${form.address})` : ""}`,
    `Total: ${money(orderTotal)}`,
    form.name ? `Name: ${form.name}` : "",
    form.phone ? `Phone: ${form.phone}` : ""
  ].filter(Boolean).join("\n");
  const submit = async (event) => {
    event.preventDefault();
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
          eggPreference: form.eggPreference,
          occasion: form.occasion,
          cakeMessage: form.cakeMessage,
          addons,
          notes: form.notes
        })
      });
      onSuccess({ ...order, items: cart, addons });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><form className="checkout-modal" onSubmit={submit}>
    <div className="modal-heading"><div><span className="eyebrow">LET'S MAKE IT OFFICIAL</span><h3>One sweet order.</h3></div><button type="button" className="icon-button" onClick={onClose} aria-label="Close checkout"><X size={20} /></button></div>
    <div className="checkout-order-summary">
      <div>
        <span>{cart.reduce((sum, item) => sum + item.quantity, 0)} cake{cart.length === 1 && cart[0].quantity === 1 ? "" : "s"}{addonsTotal ? ` + celebration add-ons` : ""}{form.fulfillment === "delivery" && deliveryZone ? ` · delivery ${money(deliveryZone.fee)}` : ""}</span>
        <small className="checkout-items-preview">{cart.map((item) => `${item.quantity}× ${item.name} (${item.weight})`).join(", ")}</small>
      </div>
      <strong>{money(orderTotal)}</strong>
    </div>
    {!operations && (
      <div className="checkout-sync-banner" role="status">
        <span>{syncing ? "Syncing live delivery & timing rules…" : "Live delivery settings couldn't load — pickup is ready below, or send directly on WhatsApp."}</span>
        {!syncing && <button type="button" className="text-action" onClick={onRetrySync}><RefreshCw size={14} /> Retry</button>}
      </div>
    )}
    <div className="customize-card">
      <div className="customize-card-heading"><CakeSlice size={16} /> <span>Customize your cake</span></div>
      <div className="customize-row">
        <span className="customize-label">Occasion</span>
        <div className="occasion-chip-row">{OCCASION_OPTIONS.map(({ id, label, Icon }) => <button type="button" key={id} className={`occasion-chip ${form.occasion === id ? "active" : ""}`} onClick={() => set("occasion", id)}><Icon size={14} /> {label}</button>)}</div>
      </div>
      <div className="customize-row">
        <span className="customize-label">Cake style</span>
        <div className="style-toggle-row">
          <button type="button" className={`style-toggle ${form.eggPreference === "eggless" ? "active" : ""}`} onClick={() => set("eggPreference", "eggless")}>100% Eggless</button>
          <button type="button" className={`style-toggle ${form.eggPreference === "regular" ? "active" : ""}`} onClick={() => set("eggPreference", "regular")}>Classic (With Egg)</button>
        </div>
      </div>
      <label className="customize-message">Message on the cake <span>(optional)</span><input maxLength="80" value={form.cakeMessage} onChange={(event) => set("cakeMessage", event.target.value)} placeholder="e.g. Happy Birthday Aarav" /></label>
      {onToggleAddon && <div className="customize-row">
        <span className="customize-label">Candles, knife &amp; extras <small>(optional add-ons)</small></span>
        <div className="cart-addon-list">{celebrationAddons.map((addon) => { const active = addons.includes(addon.id); return <button type="button" key={addon.id} className={`cart-addon-chip ${active ? "active" : ""}`} onClick={() => onToggleAddon(addon.id)}><span className="cart-addon-name">{active ? <Check size={14} /> : <Plus size={14} />} {active ? "With" : "Without"} {addon.label}</span><b>+{money(addon.price)}</b></button>; })}</div>
      </div>}
    </div>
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
      <label className="form-span">Extra note for our bakers <span>(optional)</span><textarea rows="2" maxLength="500" value={form.notes} onChange={(event) => set("notes", event.target.value)} placeholder="Flavour colour theme, less sugar, timing preference..." /></label>
    </div>
    {operations && !canPlaceOrder && <div className="form-error" role="status">Online ordering is temporarily unavailable. Please call or WhatsApp the bakery.</div>}
    {error && <div className="form-error" role="alert">
      <p style={{ margin: "0 0 8px" }}>{error}</p>
      <a className="button button-outline" href={`https://wa.me/${phoneNumber.replace("+", "")}?text=${encodeURIComponent(whatsappOrderText)}`} target="_blank" rel="noreferrer">
        <MessageCircle size={15} /> Send this order via WhatsApp instead
      </a>
    </div>}
    <p className="checkout-note"><Clock3 size={15} /> We’ll call to confirm your order and collection time. Payment is arranged directly with the bakery.</p>
    <button disabled={submitting || !canPlaceOrder || (form.fulfillment === "delivery" && (!deliveryZone || total < deliveryZone.minimumOrder))} className="button button-primary button-full">{submitting ? "Placing your order…" : <>Place your order · {money(orderTotal)} <ArrowRight size={16} /></>}</button>
  </form></div>;
}

function OrderConfirmation({ order, onClose }) {
  const [copied, setCopied] = useState(false);
  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(order.public_id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {}
  };
  const summaryLines = [
    `Hi Chanda Bakery! I just placed order ${order.public_id}.`,
    ...(order.items?.length ? order.items.map((item) => `• ${item.quantity}x ${item.name || item.product_name} (${item.weight})`) : []),
    `Total: ${money(order.total)}`
  ].join("\n");
  return <div className="modal-backdrop"><div className="confirmation-modal">
    <div className="confirmation-mark"><Check size={28} /></div>
    <span className="eyebrow">MADE IT TO OUR BAKERS</span>
    <h2>That's a <em>sweet</em> choice.</h2>
    <p>Your order <strong>{order.public_id}</strong> is in. We'll call you shortly to confirm your pickup or delivery time.</p>
    <div className="confirmation-total">
      <span>Order total ({order.fulfillment || "pickup"})</span>
      <strong>{money(order.total)}</strong>
    </div>
    <div className="confirmation-actions">
      <a className="button button-primary button-full" href={`https://wa.me/${phoneNumber.replace("+", "")}?text=${encodeURIComponent(summaryLines)}`} target="_blank" rel="noreferrer">
        <MessageCircle size={16} /> Send order details on WhatsApp
      </a>
      <button type="button" className="button button-outline button-full" onClick={copyId}>
        {copied ? "Copied Order ID!" : `Copy Order ID (${order.public_id})`}
      </button>
    </div>
    <button className="confirmation-close" onClick={() => { onClose(); document.querySelector("#track-order")?.scrollIntoView({ behavior: "smooth" }); }}>Track order status</button>
  </div></div>;
}

function App() {
  const [products, setProducts] = useState(initialMenuProducts);
  const [operations, setOperations] = useState(null);
  const [currentCustomer, setCurrentCustomer] = useState(null);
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
    if (!admin && !account) {
      fetchSessionUser().then((user) => {
        if (user?.role === "customer") setCurrentCustomer(user);
      }).catch(() => {});
    }
  }, [syncCatalog, admin, account]);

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
      currentCustomer={currentCustomer}
      syncError={syncError}
      syncing={syncing}
      onRetrySync={syncCatalog}
      onOrderPlaced={setConfirmation}
    />
    {confirmation && <OrderConfirmation order={confirmation} onClose={() => setConfirmation(null)} />}
  </>;
}

export default App;
