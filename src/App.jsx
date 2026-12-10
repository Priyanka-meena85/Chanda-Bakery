import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, ArrowUpRight, BadgeCheck, CakeSlice, Check,
  BarChart3, ChevronDown, ChevronRight, Clock3, Cookie, CreditCard,
  DoorOpen, Filter, Heart, MapPin, MessageCircle, Minus, PackageCheck, Phone,
  Pencil, Plus, Save, Search, Send, Settings2, ShieldCheck, ShoppingBag, Sparkles,
  Store, UserRound, Users, X
} from "lucide-react";
import { createAssistantReply } from "./bakery-assistant.js";
import { api } from "./api.js";

const money = (amount) => `₹${Number(amount || 0).toLocaleString("en-IN")}`;
const minimumIndiaDateTime = (hoursAhead = 0) => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23"
}).format(new Date(Date.now() + hoursAhead * 60 * 60 * 1000)).replace(" ", "T");
const phoneNumber = "+918193083083";
const directionsUrl = "https://www.google.com/maps/dir/?api=1&destination=1369%2C+Nehru+Kunj%2C+Gail+Gaon%2C+Dibiyapur%2C+Uttar+Pradesh+206244";
const googleListingUrl = "https://www.google.com/search?q=Chanda+Bakery&kgmid=%2Fg%2F11w1q362b2";
const statusNames = {
  new: "New", confirmed: "Confirmed", in_production: "In production",
  quality_check: "Quality check", ready: "Ready", completed: "Completed", cancelled: "Cancelled"
};
const nextStatus = {
  new: "confirmed", confirmed: "in_production", in_production: "quality_check",
  quality_check: "ready", ready: "completed"
};

function Brand({ compact = false }) {
  return (
    <a className={`brand ${compact ? "brand-compact" : ""}`} href="/" aria-label="Chanda Bakery home">
      <img src="/chanda-logo.png" alt="" />
      <span className="brand-type"><strong>chanda</strong><small>BAKERY · MADE WITH LOVE</small></span>
    </a>
  );
}

function Shop({ products, operations, onOrderPlaced }) {
  const [category, setCategory] = useState("All cakes");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const categories = useMemo(() => {
    const standard = ["Chocolate", "Classic", "Fruit", "Indian favourites", "Dry cakes"];
    const available = new Set(products.map((product) => product.category));
    return ["All cakes", ...standard, ...[...available].filter((item) => !standard.includes(item)).sort()];
  }, [products]);
  const visibleProducts = useMemo(() => products.filter((product) => {
    const categoryMatches = category === "All cakes" || product.category === category;
    return categoryMatches && product.name.toLowerCase().includes(search.toLowerCase());
  }), [category, products, search]);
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
  const handleHeroTilt = (event) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const horizontal = (event.clientX - bounds.left) / bounds.width - 0.5;
    const vertical = (event.clientY - bounds.top) / bounds.height - 0.5;
    event.currentTarget.style.setProperty("--hero-tilt-x", `${-vertical * 9}deg`);
    event.currentTarget.style.setProperty("--hero-tilt-y", `${horizontal * 11}deg`);
  };
  const resetHeroTilt = (event) => {
    event.currentTarget.style.setProperty("--hero-tilt-x", "0deg");
    event.currentTarget.style.setProperty("--hero-tilt-y", "0deg");
  };

  return (
    <>
      <div className="announcement"><Sparkles size={14} /> A little joy, freshly baked in Dibiyapur <span>·</span> Orders for every celebration</div>
      <header className="site-header">
        <Brand />
        <nav className="main-nav" aria-label="Main navigation">
          <a className="nav-active" href="#home">Home</a><a href="#menu">Our cakes</a><a href="#how-to-order">How to order</a><a href="#story">Our story</a><a href="#faq">FAQs</a><a href="#visit">Find us</a>
        </nav>
        <div className="header-actions">
          <a className="text-link admin-link" href="/admin">Bakery team <ArrowUpRight size={14} /></a>
          <a className="text-link account-link" href="/account"><UserRound size={16} /><span>My account</span></a>
          <button className="bag-button" onClick={() => setCartOpen(true)} aria-label={`Open bag, ${cart.length} items`}>
            <ShoppingBag size={18} /><span>Bag</span>{cart.length > 0 && <b>{cart.reduce((sum, item) => sum + item.quantity, 0)}</b>}
          </button>
        </div>
      </header>

      <main>
        <section className="hero" id="home">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> OUR LITTLE BAKERY IN DIBIYAPUR</div>
            <h1>For the moments<br />that <em>mean everything.</em></h1>
            <p className="hero-description">Handcrafted cakes, familiar flavours, and a little extra love in every slice. Let's make your next celebration delicious.</p>
            <div className="hero-actions">
              <a className="button button-primary" href="#menu">Find your cake <ArrowRight size={17} /></a>
              <a className="button button-quiet" href={`https://wa.me/${phoneNumber.replace("+", "")}`} target="_blank" rel="noreferrer"><Phone size={16} /> Order on WhatsApp</a>
            </div>
            <div className="hero-social-proof"><div className="avatar-stack"><span>C</span><span>♡</span><span>✿</span></div><div><strong>Made fresh, made with love</strong><small>From our bakery to your celebrations</small></div></div>
          </div>
          <div className="hero-art" onPointerMove={handleHeroTilt} onPointerLeave={resetHeroTilt}>
            <div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" />
            <div className="hero-image-frame"><img src="/chanda-logo.png" alt="Chanda Bakery's baker, proudly holding a celebration cake" /></div>
            {featuredProduct && <a className="hero-featured-card" href="#menu">
              <img src={featuredProduct.imageUrl} alt="" />
              <span><small>BAKERY FAVOURITE</small><strong>{featuredProduct.name}</strong><em>From {money(featuredProduct.halfPrice)} · ½ kg</em></span>
              <ArrowUpRight size={16} />
            </a>}
            <div className="hero-sticker"><span>♡</span><small>BAKED WITH</small><strong>LOVE</strong></div>
            <div className="hero-caption"><CakeSlice size={16} /> A little sweetness goes a long way</div>
          </div>
          <div className="hero-index">01 <span /> 03</div>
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
            <label className="search-field"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a flavour" aria-label="Search cakes" /></label>
          </div>
          <div className="product-grid">
            {visibleProducts.map((product, index) => <ProductCard key={product.id} product={product} index={index} onAdd={addToCart} />)}
            {visibleProducts.length === 0 && <div className="empty-products"><Cookie size={25} /><p>No cakes found. Try another flavour.</p></div>}
          </div>
          <div className="menu-footnote"><span><BadgeCheck size={16} /> Prices in INR · freshly prepared to order</span><a href={`tel:${phoneNumber}`}>Have a special request? Call us <ArrowRight size={14} /></a></div>
        </section>

        <section className="story-section" id="story">
          <div className="story-art"><div className="story-photo"><img src="https://images.unsplash.com/photo-1557308536-ee471ef2c390?auto=format&fit=crop&w=1100&q=85" alt="A freshly decorated cake made for sharing" loading="lazy" /></div><div className="story-note"><span>✳</span> A LITTLE MORE<br />LOVE IN EVERY<br />LAYER.</div></div>
          <div className="story-copy"><div className="eyebrow"><span className="eyebrow-line" /> FROM OUR OVEN, WITH LOVE</div><h2>Some things just<br />taste like <em>together.</em></h2><p>At Chanda Bakery, we believe the best part of a cake is the people gathered around it. We're a neighbourhood bakery in Dibiyapur, making the classics you love and the memories you keep.</p><a className="button button-outline" href={`https://wa.me/${phoneNumber.replace("+", "")}`} target="_blank" rel="noreferrer">Tell us what you're celebrating <ArrowRight size={16} /></a></div>
        </section>

        <section className="faq-section" id="faq">
          <div className="faq-layout section-wrap">
            <div className="faq-intro">
              <div className="faq-title">
                <div className="eyebrow"><span className="eyebrow-line" /> HERE TO HELP</div>
                <h2>A few things to know, <em>before you order.</em></h2>
                <p>Quick answers for a smooth celebration. Need something more personal? Our bakery team is happy to help.</p>
              </div>
              <a className="button button-outline" href={`https://wa.me/${phoneNumber.replace("+", "")}`} target="_blank" rel="noreferrer">Ask our bakery team <ArrowUpRight size={15} /></a>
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
            <div className="visit-card-mark"><img src="/chanda-logo.png" alt="Chanda Bakery logo" /></div>
            <strong>Chanda Bakery</strong>
            <p>Made with love, just around the corner.</p>
            <div className="visit-card-bottom"><span>DIBIYAPUR · EST. WITH LOVE</span><Heart size={16} /></div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-main">
          <div className="footer-brand">
            <Brand compact />
            <p>Freshly baked cakes and familiar flavours for the moments that bring us together.</p>
            <a className="footer-whatsapp" href={`https://wa.me/${phoneNumber.replace("+", "")}`} target="_blank" rel="noreferrer"><MessageCircle size={15} /> Say hello on WhatsApp <ArrowUpRight size={14} /></a>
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
            <a className="footer-contact-link" href={`https://wa.me/${phoneNumber.replace("+", "")}`} target="_blank" rel="noreferrer">Ask us a question <ArrowRight size={14} /></a>
          </div>
        </div>
        <div className="footer-bottom"><span>© {new Date().getFullYear()} Chanda Bakery</span><span><Heart size={13} /> Made with love in Dibiyapur</span></div>
      </footer>

      {notice && <div className="toast"><Check size={16} /> {notice}</div>}
      <BakeryAssistant products={products} onAdd={addToCart} onOpenMenu={() => document.querySelector("#menu")?.scrollIntoView({ behavior: "smooth" })} />
      {cartOpen && <div className="drawer-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setCartOpen(false)}><aside className="cart-drawer"><div className="drawer-heading"><div><span className="eyebrow">A LITTLE SOMETHING GOOD</span><h3>Your bag <span>({cart.reduce((sum, item) => sum + item.quantity, 0)})</span></h3></div><button className="icon-button" onClick={() => setCartOpen(false)} aria-label="Close bag"><X size={20} /></button></div>{cart.length === 0 ? <div className="cart-empty"><ShoppingBag size={30} /><strong>Your bag is waiting for cake.</strong><button className="button button-primary" onClick={() => { setCartOpen(false); document.querySelector("#menu")?.scrollIntoView({ behavior: "smooth" }); }}>Explore the menu <ArrowRight size={15} /></button></div> : <><div className="cart-items">{cart.map((item) => <div className="cart-item" key={item.key}><div className="cart-item-art"><CakeSlice size={20} /></div><div className="cart-item-info"><strong>{item.name}</strong><small>{item.weight} · {money(item.price)} each</small><div className="quantity-control"><button onClick={() => changeQuantity(item.key, -1)} aria-label={`Remove one ${item.name}`}><Minus size={13} /></button><span>{item.quantity}</span><button onClick={() => changeQuantity(item.key, 1)} aria-label={`Add one ${item.name}`}><Plus size={13} /></button></div></div><b>{money(item.price * item.quantity)}</b></div>)}</div><div className="cart-summary"><div><span>Subtotal</span><strong>{money(cartTotal)}</strong></div><small>We'll confirm your pickup or delivery details with you.</small><button className="button button-primary button-full" onClick={() => { setCartOpen(false); setCheckoutOpen(true); }}>Continue to checkout <ArrowRight size={16} /></button></div></>}</aside></div>}
      {checkoutOpen && <Checkout cart={cart} total={cartTotal} operations={operations} onClose={() => setCheckoutOpen(false)} onSuccess={(order) => { setCart([]); setCheckoutOpen(false); onOrderPlaced(order); }} />}
    </>
  );
}

function ProductCard({ product, index, onAdd }) {
  const cardRef = useRef(null);
  useEffect(() => {
    const card = cardRef.current;
    if (!card || !("IntersectionObserver" in window)) {
      card?.classList.add("reveal-visible");
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        card.classList.add("reveal-visible");
        observer.unobserve(card);
      }
    }, { threshold: 0.12 });
    observer.observe(card);
    return () => observer.disconnect();
  }, []);
  const tiltCard = (event) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || event.pointerType !== "mouse") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const horizontal = (event.clientX - bounds.left) / bounds.width - 0.5;
    const vertical = (event.clientY - bounds.top) / bounds.height - 0.5;
    event.currentTarget.style.setProperty("--card-tilt-x", `${-vertical * 7}deg`);
    event.currentTarget.style.setProperty("--card-tilt-y", `${horizontal * 7}deg`);
  };
  const resetCardTilt = (event) => {
    event.currentTarget.style.setProperty("--card-tilt-x", "0deg");
    event.currentTarget.style.setProperty("--card-tilt-y", "0deg");
  };
  return <article
    ref={cardRef}
    className="product-card reveal-card"
    style={{ "--reveal-delay": `${Math.min(index, 8) * 35}ms` }}
    onPointerMove={tiltCard}
    onPointerLeave={resetCardTilt}
  >
    <div className="product-image"><img src={product.imageUrl} alt={product.name} loading="lazy" /><span className="product-heart"><Heart size={16} /></span>{product.featured && <span className="product-tag">BAKERY FAVOURITE</span>}</div>
    <div className="product-info"><span className="product-category">{product.category}</span><h3>{product.name}</h3>{product.halfPrice ? <><div className="product-prices"><span><small>½ kg</small><strong>{money(product.halfPrice)}</strong></span><i /><span><small>1 kg</small><strong>{money(product.kiloPrice)}</strong></span></div><div className="product-buttons"><button onClick={() => onAdd(product, "0.5kg")}>½ kg <Plus size={14} /></button><button onClick={() => onAdd(product, "1kg")}>1 kg <Plus size={14} /></button></div></> : <a className="enquire-link" href={`https://wa.me/${phoneNumber.replace("+", "")}?text=${encodeURIComponent(`Hi Chanda Bakery, I'd like to enquire about ${product.name}.`)}`} target="_blank" rel="noreferrer">Ask us for today's price <ArrowRight size={14} /></a>}</div>
  </article>;
}

function BakeryAssistant({ products, onAdd, onOpenMenu }) {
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
    if (open) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, open]);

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
    {open && <section className="assistant-panel" aria-label="Chanda Bakery chat helper">
      <header className="assistant-header">
        <div className="assistant-avatar"><CakeSlice size={18} /></div>
        <div><strong>A little help from Chanda</strong><small><span /> Menu & bakery information</small></div>
        <button className="assistant-close" onClick={() => setOpen(false)} aria-label="Close bakery helper"><X size={17} /></button>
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
    <button className={`assistant-launcher ${open ? "launcher-open" : ""}`} onClick={() => setOpen((value) => !value)} aria-label={open ? "Close bakery helper" : "Chat with Chanda Bakery"} aria-expanded={open}>
      {open ? <X size={21} /> : <><MessageCircle size={21} /><span>Need a hand?</span><i /></>}
    </button>
  </div>;
}

function CustomerAccount() {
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
    api("/api/auth/me").then(({ user: currentUser }) => {
      if (!active) return;
      setUser(currentUser);
      setOwnerSession(currentUser.role === "owner");
      setAuthenticated(currentUser.role === "customer");
    }).catch((requestError) => {
      if (!active) return;
      if (requestError.message !== "Please sign in to continue.") setError(requestError.message);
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
        <label>Password<input autoComplete={registerMode ? "new-password" : "current-password"} type="password" required minLength={registerMode ? "8" : "1"} maxLength="128" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder={registerMode ? "At least 8 characters" : "Your password"} /></label>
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
      <div className="account-contact"><MessageCircle size={16} /><span>Need a hand with an order?</span><a href="https://wa.me/918193083083" target="_blank" rel="noreferrer">Message the bakery</a></div>
    </main>}
    <footer className="account-footer">CHANDA BAKERY · MADE WITH LOVE</footer>
  </div>;
}

function Checkout({ cart, total, operations, onClose, onSuccess }) {
  const initialFulfillment = operations.pickupEnabled ? "pickup" : "delivery";
  const [form, setForm] = useState({
    name: "", phone: "", email: "", fulfillment: initialFulfillment, address: "",
    postalCode: operations.deliveryZones[0]?.postalCode || "", requestedAt: "",
    paymentMethod: "upi", notes: ""
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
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
  const deliveryZone = operations.deliveryZones.find((zone) => zone.postalCode === form.postalCode);
  const deliveryAvailable = operations.deliveryEnabled && operations.deliveryZones.length > 0;
  const orderTotal = total + (form.fulfillment === "delivery" ? deliveryZone?.fee || 0 : 0);
  const minimumDateTime = minimumIndiaDateTime(operations.minimumLeadTimeHours);
  const canPlaceOrder = operations.pickupEnabled || deliveryAvailable;
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><form className="checkout-modal" onSubmit={submit}>
    <div className="modal-heading"><div><span className="eyebrow">LET'S MAKE IT OFFICIAL</span><h3>One sweet order.</h3></div><button type="button" className="icon-button" onClick={onClose} aria-label="Close checkout"><X size={20} /></button></div>
    <div className="checkout-order-summary"><span>{cart.reduce((sum, item) => sum + item.quantity, 0)} cake{cart.length === 1 && cart[0].quantity === 1 ? "" : "s"}{form.fulfillment === "delivery" && deliveryZone ? ` · delivery ${money(deliveryZone.fee)}` : ""}</span><strong>{money(orderTotal)}</strong></div>
    <div className="form-grid">
      <label>Your name<input required minLength="2" maxLength="100" value={form.name} onChange={(event) => set("name", event.target.value)} placeholder="The name we should know" /></label>
      <label>Phone number<input required minLength="7" maxLength="25" value={form.phone} onChange={(event) => set("phone", event.target.value)} placeholder="+91" /></label>
      <label className="form-span">Email <span>(optional)</span><input type="email" value={form.email} onChange={(event) => set("email", event.target.value)} placeholder="you@example.com" /></label>
      <label>How would you like it?<select value={form.fulfillment} onChange={(event) => set("fulfillment", event.target.value)}>{operations.pickupEnabled && <option value="pickup">I'll pick it up</option>}{deliveryAvailable && <option value="delivery">I'd like delivery</option>}</select></label>
      <label>Pay at the bakery<select value={form.paymentMethod} onChange={(event) => set("paymentMethod", event.target.value)}><option value="upi">UPI</option><option value="cash">Cash</option></select></label>
      {form.fulfillment === "delivery" && <>
        <label className="form-span">Delivery area<select required value={form.postalCode} onChange={(event) => set("postalCode", event.target.value)}>{operations.deliveryZones.map((zone) => <option key={zone.postalCode} value={zone.postalCode}>{zone.postalCode} · {zone.fee ? `delivery ${money(zone.fee)}` : "no delivery fee"}</option>)}</select></label>
        <label className="form-span">Delivery address<input required maxLength="500" value={form.address} onChange={(event) => set("address", event.target.value)} placeholder="House, street, locality, city" /></label>
        {deliveryZone?.minimumOrder > total && <p className="form-span checkout-inline-note">This area has a {money(deliveryZone.minimumOrder)} minimum order.</p>}
      </>}
      {(operations.minimumLeadTimeHours > 0 || operations.maximumOrdersPerDay > 0) && <label className="form-span">Requested pickup or delivery time<input type="datetime-local" required min={minimumDateTime} value={form.requestedAt} onChange={(event) => set("requestedAt", event.target.value)} /><small>Choose a time at least {operations.minimumLeadTimeHours} hours ahead. We’ll confirm it with you.</small></label>}
      {operations.minimumLeadTimeHours === 0 && operations.maximumOrdersPerDay === 0 && <label className="form-span">Requested pickup or delivery time <span>(optional)</span><input type="datetime-local" min={minimumDateTime} value={form.requestedAt} onChange={(event) => set("requestedAt", event.target.value)} /></label>}
      <label className="form-span">A note for our bakers <span>(optional)</span><textarea rows="2" maxLength="500" value={form.notes} onChange={(event) => set("notes", event.target.value)} placeholder="A message on the cake, a special request..." /></label>
    </div>
    {!canPlaceOrder && <div className="form-error" role="status">Online ordering is temporarily unavailable. Please call or WhatsApp the bakery.</div>}
    {error && <div className="form-error" role="alert">{error}</div>}
    <p className="checkout-note"><Clock3 size={15} /> We’ll call to confirm your order and collection time. Payment is arranged directly with the bakery.</p>
    <button disabled={submitting || !canPlaceOrder || (form.fulfillment === "delivery" && (!deliveryZone || total < deliveryZone.minimumOrder))} className="button button-primary button-full">{submitting ? "Placing your order…" : <>Place your order · {money(orderTotal)} <ArrowRight size={16} /></>}</button>
  </form></div>;
}

function OrderConfirmation({ order, onClose }) {
  return <div className="modal-backdrop"><div className="confirmation-modal"><div className="confirmation-mark"><Check size={28} /></div><span className="eyebrow">MADE IT TO OUR BAKERS</span><h2>That's a <em>sweet</em> choice.</h2><p>Your order <strong>{order.public_id}</strong> is in. We'll give you a call shortly to confirm the details.</p><div className="confirmation-total"><span>Order total</span><strong>{money(order.total)}</strong></div><a className="button button-primary button-full" href={`https://wa.me/${phoneNumber.replace("+", "")}?text=${encodeURIComponent(`Hi Chanda Bakery! I just placed order ${order.public_id}.`)}`} target="_blank" rel="noreferrer">Message us on WhatsApp <ArrowRight size={16} /></a><button className="confirmation-close" onClick={onClose}>Back to the bakery</button></div></div>;
}

function Admin({ products }) {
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
  const [stats, setStats] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [adminProducts, setAdminProducts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [message, setMessage] = useState("");
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "", role: "staff" });

  useEffect(() => {
    let active = true;
    Promise.all([
      api("/api/auth/status"),
      api("/api/auth/mfa/pending"),
      api("/api/auth/me").catch((err) => {
        if (err.message === "Please sign in to continue.") return null;
        throw err;
      })
    ]).then(([status, pendingMfa, session]) => {
      if (!active) return;
      setSetupRequired(status.setupRequired);
      if (status.setupRequired) {
        setAuthMode("signup");
        setAuthForm((current) => ({ ...current, role: "owner" }));
      }
      setMfaStep(pendingMfa.mfaStep);
      if (session?.user && ["owner", "staff"].includes(session.user.role)) {
        setCurrentUser(session.user);
        setAuthenticated(true);
      } else if (session?.user) {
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
        baseRequests.push(
          api("/api/admin/owner-applications"),
          api("/api/admin/team-requests"),
          api("/api/admin/analytics?days=30")
        );
      }
      const [orderData, statsData, productData, applicationData = [], teamData = [], analyticsData = null] = await Promise.all(baseRequests);
      setOrders(orderData);
      setStats(statsData);
      setAdminProducts(productData);
      setApplications(applicationData);
      setTeamRequests(teamData);
      setAnalytics(analyticsData);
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
    <main className="admin-main"><header className="admin-topbar"><div><a href="/" className="back-to-store"><ArrowLeft size={15} /> Customer storefront</a><span className="topbar-divider">/</span><span>Bakery workspace</span></div><div className="admin-user"><span className="user-avatar">{(currentUser?.name || "C").slice(0, 1).toUpperCase()}</span><span><strong>{currentUser?.name || "Chanda Bakery"}</strong><small>{isOwner ? "Owner account" : "Staff account"}</small></span><ChevronDown size={15} /></div></header>
      <div className="admin-content">
        {error && <div className="admin-error" role="alert">{error}<button onClick={() => setError("")}><X size={15} /></button></div>}
        {message && <div className="admin-toast"><Check size={15} />{message}</div>}
        {view === "overview" && <Overview stats={stats} analytics={analytics} orders={orders} setView={setView} loading={loading} isOwner={isOwner} />}
        {view === "analytics" && isOwner && <AnalyticsView />}
        {view === "orders" && <OrdersView orders={filteredOrders} statusFilter={statusFilter} setStatusFilter={setStatusFilter} onAdvance={updateStatus} loading={loading} onRefresh={refresh} />}
        {view === "customers" && <CustomersView />}
        {view === "pos" && <PosView products={products} onCreated={async () => { await refresh(); setView("orders"); setMessage("Your counter order was added to the order board."); window.setTimeout(() => setMessage(""), 2600); }} />}
        {view === "applications" && isOwner && <TeamAccessView teamRequests={teamRequests} onReviewTeam={reviewTeamRequest} applications={applications} onReviewApplication={reviewApplication} />}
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
  const [customers, setCustomers] = useState([]);
  const [selected, setSelected] = useState(null);
  const [notes, setNotes] = useState("");
  const [tags, setTags] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const loadCustomers = useCallback(async (value = "") => {
    setLoading(true);
    setError("");
    try {
      const result = await api(`/api/admin/customers?search=${encodeURIComponent(value)}`);
      setCustomers(result);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);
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
      await loadCustomers(search);
    } catch (requestError) {
      setError(requestError.message);
    }
  };
  const customer = selected?.customer;
  const contactDigits = customer?.phone.replace(/\D/g, "");
  return <>
    <div className="admin-page-heading"><div><span className="eyebrow">PEOPLE BEHIND THE CELEBRATIONS</span><h1>Customer book</h1><p>Order history and useful notes, kept together for thoughtful manual follow-up.</p></div><span className="menu-count">{customers.length} CUSTOMERS</span></div>
    {error && <div className="admin-error" role="alert">{error}<button onClick={() => setError("")}><X size={15} /></button></div>}
    {notice && <div className="account-notice"><Check size={15} />{notice}</div>}
    <div className="crm-layout">
      <section className="crm-list-panel">
        <form className="crm-search" onSubmit={(event) => { event.preventDefault(); setSearch(query); loadCustomers(query); }}><label className="search-field"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, phone or email" /></label><button className="button button-outline">Search</button></form>
        <div className="crm-customer-list">{loading ? <div className="table-state"><span className="loader" />Loading customers...</div> : customers.map((item) => <button className={`crm-customer-row ${customer?.id === item.id ? "selected" : ""}`} key={item.id} onClick={() => openCustomer(item)}><span className="crm-avatar">{item.name.slice(0, 1).toUpperCase()}</span><span className="crm-customer-name"><strong>{item.name}</strong><small>{item.phone} · {item.orderCount} orders</small></span><b>{money(item.lifetimeValue)}</b></button>)}{!loading && customers.length === 0 && <div className="crm-empty"><Users size={23} /><strong>No customers found</strong><span>Customers appear here after their first order.</span></div>}</div>
      </section>
      {customer ? <section className="crm-detail-panel">
        <div className="crm-profile-heading"><span className="crm-avatar large">{customer.name.slice(0, 1).toUpperCase()}</span><div><h2>{customer.name}</h2><p>{customer.email || "No email recorded"}</p></div><div className="crm-contact-actions"><a className="button button-outline" href={`tel:${customer.phone}`}><Phone size={14} /> Call</a>{contactDigits?.length >= 7 && <a className="button button-outline" href={`https://wa.me/${contactDigits}`} target="_blank" rel="noreferrer"><MessageCircle size={14} /> WhatsApp</a>}</div></div>
        <div className="crm-metrics"><span><strong>{customer.orderCount}</strong><small>Orders</small></span><span><strong>{money(customer.lifetimeValue)}</strong><small>Lifetime value</small></span><span><strong>{customer.lastOrderAt ? new Date(customer.lastOrderAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—"}</strong><small>Last order</small></span></div>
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
        {isSignup && <>
          <label>Account role
            <select value={form.role} onChange={(event) => set("role", event.target.value)}>
              <option value="owner">Owner{setupRequired ? " (first owner activates immediately)" : " (requires owner approval)"}</option>
              <option value="staff">Staff (requires owner approval)</option>
            </select>
          </label>
          <label>Your name<input required minLength="2" maxLength="80" autoComplete="name" value={form.name} onChange={(event) => set("name", event.target.value)} placeholder="Your name" /></label>
        </>}
        <label>Email (Login ID)<input required type="email" autoComplete="email" maxLength="254" value={form.email} onChange={(event) => set("email", event.target.value)} placeholder="you@example.com" /></label>
        <label>Password<input required type="password" autoComplete={isSignup ? "new-password" : "current-password"} minLength={isSignup ? "8" : "1"} maxLength="128" value={form.password} onChange={(event) => set("password", event.target.value)} placeholder={isSignup ? "At least 8 characters" : "Your password"} /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button disabled={busy} className="button button-primary button-full">{busy ? "One moment…" : isSignup ? "Create my account" : "Sign in"} <ArrowRight size={16} /></button>
      </form>}
      {!mfaStep && <button type="button" className="account-mode-toggle" onClick={() => setMode(isSignup ? "login" : "signup")}>{isSignup ? "Already signed up? Sign in" : "New owner or staff? Sign up"}</button>}
      <a className="auth-back" href="/">← Back to the bakery</a>
    </div>
    <span className="auth-footer">CHANDA BAKERY · MADE WITH LOVE</span>
  </div>;
}

function TeamAccessView({ teamRequests, onReviewTeam, applications, onReviewApplication }) {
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
  </>;
}

function Overview({ stats, analytics, orders, setView, loading, isOwner }) {
  const recentOrders = orders.slice(0, 5);
  return <><div className="admin-page-heading"><div><span className="eyebrow">YOUR LITTLE BAKERY, AT A GLANCE</span><h1>Good day, Chanda <span>✳</span></h1><p>Here's what's happening at the bakery today.</p></div><button className="button button-primary" onClick={() => setView("pos")}><Plus size={16} /> New counter order</button></div><div className="stat-grid">{[[ShoppingBag, "Orders today", stats?.ordersToday ?? "—", "All order channels", "pink"], [CreditCard, "Order value today", stats ? money(stats.orderValueToday) : "—", "Excluding cancelled orders", "cream"], [PackageCheck, "In the kitchen", stats?.activeOrders ?? "—", "Orders to take care of", "sage"], [Users, "Your customers", stats?.totalCustomers ?? "—", "Across all orders", "lavender"]].map(([Icon, title, value, note, tint]) => <div className="stat-card" key={title}><div className={`stat-icon ${tint}`}><Icon size={18} /></div><span className="stat-title">{title}</span><strong>{value}</strong><small>{note}</small></div>)}</div>{isOwner && <><div className="admin-section-heading"><div><h2>Performance · last 30 days</h2><p>Booked sales and customer return rate.</p></div><button className="text-action" onClick={() => setView("analytics")}>Open analytics <ArrowRight size={15} /></button></div><div className="overview-kpi-strip"><div><span>Booked sales</span><strong>{analytics ? money(analytics.summary.bookedSales) : "—"}</strong></div><div><span>Average order value</span><strong>{analytics ? money(analytics.summary.averageOrderValue) : "—"}</strong></div><div><span>Repeat customers</span><strong>{analytics ? `${analytics.summary.repeatCustomerRate}%` : "—"}</strong></div><div><span>Cancelled orders</span><strong>{analytics?.summary.cancelledOrders ?? "—"}</strong></div></div></>}<div className="admin-section-heading"><div><h2>Recent orders</h2><p>A little peek at what's on the table.</p></div><button className="text-action" onClick={() => setView("orders")}>All orders <ArrowRight size={15} /></button></div><div className="orders-table-wrap"><OrderTable orders={recentOrders} loading={loading} compact /></div><div className="admin-note"><Sparkles size={17} /><span><strong>Every order, one place.</strong> Website, walk-in, phone and WhatsApp orders all meet in the same kitchen queue.</span></div></>;
}

function OrdersView({ orders, statusFilter, setStatusFilter, onAdvance, loading, onRefresh }) {
  const filters = ["all", "new", "confirmed", "in_production", "quality_check", "ready", "completed"];
  return <><div className="admin-page-heading"><div><span className="eyebrow">THE HEART OF YOUR BAKERY</span><h1>Orders</h1><p>Every cake, from every channel, in one place.</p></div><button className="button button-outline" onClick={onRefresh}><Filter size={15} /> Refresh orders</button></div><div className="order-filters">{filters.map((filter) => <button key={filter} className={statusFilter === filter ? "filter-chip chosen" : "filter-chip"} onClick={() => setStatusFilter(filter)}>{filter === "all" ? "All orders" : statusNames[filter]}</button>)}</div><div className="orders-table-wrap"><OrderTable orders={orders} loading={loading} onAdvance={onAdvance} /></div></>;
}

function OrderTable({ orders, loading, onAdvance, compact = false }) {
  if (loading && orders.length === 0) return <div className="table-state"><span className="loader" />Loading orders...</div>;
  if (!orders.length) return <div className="table-state"><span className="table-empty-icon"><PackageCheck size={22} /></span><strong>No orders just yet</strong><span>Once a customer places an order, you'll find it here.</span></div>;
  return <table className="orders-table"><thead><tr><th>ORDER</th><th>YOUR CUSTOMER</th><th>FROM</th><th>CAKE & SIZE</th><th>TOTAL</th><th>STATUS</th>{!compact && <th>NEXT STEP</th>}</tr></thead><tbody>{orders.map((order) => <tr key={order.id}><td><strong className="order-id">{order.public_id}</strong><small>{new Date(order.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small></td><td><strong>{order.customer_name}</strong><small>{order.phone}</small></td><td><span className={`source-pill source-${order.source}`}>{order.source}</span></td><td><strong>{order.items?.[0]?.product_name || "—"}{order.items?.length > 1 ? ` + ${order.items.length - 1} more` : ""}</strong><small>{order.items?.[0]?.quantity} × {order.items?.[0]?.weight}</small></td><td><strong>{money(order.total)}</strong><small>{order.payment_method.toUpperCase()} · pay at bakery</small></td><td><span className={`status-pill status-${order.status}`}>{statusNames[order.status]}</span></td>{!compact && <td>{nextStatus[order.status] ? <button className="next-step" onClick={() => onAdvance(order, nextStatus[order.status])}>Move to {statusNames[nextStatus[order.status]]} <ChevronRight size={14} /></button> : <span className="no-next-step">{order.status === "completed" ? "All done" : "—"}</span>}</td>}</tr>)}</tbody></table>;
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
  return <><div className="admin-page-heading"><div><span className="eyebrow">ONE COUNTER, ONE ORDER SYSTEM</span><h1>Counter sale</h1><p>Ring up a walk-in, phone or WhatsApp order.</p></div><span className="pos-open-badge"><span /> READY FOR ORDERS</span></div><form className="pos-layout" onSubmit={submit}><div className="pos-left"><div className="pos-block-heading"><div><h2>Add a cake</h2><p>Search your bakery menu.</p></div><label className="search-field pos-search"><Search size={15} /><input value={query} onChange={(event) => { setQuery(event.target.value); setSelected(null); }} placeholder="Find a flavour" /></label></div><div className="pos-product-list">{availableProducts.slice(0, 8).map((product) => <button type="button" className={`pos-product ${selected?.id === product.id ? "pos-product-selected" : ""}`} key={product.id} onClick={() => setSelected(product)}><img src={product.imageUrl} alt="" /><span><strong>{product.name}</strong><small>½ kg from {money(product.halfPrice)}</small></span><Plus size={16} /></button>)}{availableProducts.length === 0 && <p className="pos-no-results">No matching cakes. Try another flavour.</p>}</div>{selected && <div className="pos-selection"><div><strong>{selected.name}</strong><button type="button" className="icon-button" onClick={() => setSelected(null)} aria-label="Remove selected product"><X size={16} /></button></div><div className="pos-selection-controls"><select value={weight} onChange={(event) => setWeight(event.target.value)}><option value="0.5kg">½ kg · {money(selected.halfPrice)}</option><option value="1kg">1 kg · {money(selected.kiloPrice)}</option></select><div className="quantity-control"><button type="button" onClick={() => setQuantity(Math.max(1, quantity - 1))}><Minus size={13} /></button><span>{quantity}</span><button type="button" onClick={() => setQuantity(Math.min(20, quantity + 1))}><Plus size={13} /></button></div><button type="button" className="text-action" onClick={addItem}>Add to order <ArrowRight size={14} /></button></div></div>}</div><div className="pos-right"><div className="pos-ticket"><div className="ticket-heading"><span><ShoppingBag size={17} /> CURRENT ORDER</span><strong>{items.length} item{items.length === 1 ? "" : "s"}</strong></div>{items.length === 0 ? <div className="ticket-empty"><CakeSlice size={24} /><span>Choose a cake to<br />start this order.</span></div> : <div className="ticket-items">{items.map((item, index) => <div className="ticket-item" key={`${item.productId}-${index}`}><div><strong>{item.name}</strong><small>{item.quantity} × {item.weight}</small></div><strong>{money(item.price * item.quantity)}</strong><button type="button" onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove ${item.name}`}><X size={14} /></button></div>)}</div>}<div className="ticket-fields"><label>Order channel<select value={source} onChange={(event) => setSource(event.target.value)}><option value="walk-in">Walk-in</option><option value="phone">Phone</option><option value="whatsapp">WhatsApp</option></select></label><label>Customer name<input required minLength="2" maxLength="100" value={customer.name} onChange={(event) => setCustomer({ ...customer, name: event.target.value })} /></label><label>Phone number<input required minLength="7" maxLength="25" value={customer.phone} onChange={(event) => setCustomer({ ...customer, phone: event.target.value })} placeholder="+91" /></label><label>Payment at bakery<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option value="upi">UPI</option><option value="cash">Cash</option></select></label>{operations && (operations.minimumLeadTimeHours > 0 || operations.maximumOrdersPerDay > 0) && <label>Requested pickup time<input type="datetime-local" required min={minimumIndiaDateTime(operations.minimumLeadTimeHours)} value={requestedAt} onChange={(event) => setRequestedAt(event.target.value)} /></label>}</div><div className="ticket-total"><span>Total</span><strong>{money(total)}</strong></div>{error && <div className="form-error" role="alert">{error}</div>}<button disabled={submitting || !operations} className="button button-primary button-full">{submitting ? "Saving order…" : !operations ? "Loading order rules…" : <>Add to central orders <ArrowRight size={15} /></>}</button><p className="ticket-footnote">This sale joins the same production queue as online orders.</p></div></div></form></>;
}

function MenuView({ products, onProductsUpdated, isOwner }) {
  const [items, setItems] = useState(products);
  useEffect(() => { setItems(products); }, [products]);
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const beginEdit = (product) => {
    setEditingId(product.id);
    setDraft({ ...product });
    setError("");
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
    <div className="admin-page-heading"><div><span className="eyebrow">A LITTLE SOMETHING FOR EVERYONE</span><h1>Menu & prices</h1><p>Edit prices, update menu details, or temporarily hide an item.</p></div><span className="menu-count">{products.length} MENU ITEMS</span></div>
    {error && <div className="admin-error" role="alert">{error}<button onClick={() => setError("")}><X size={15} /></button></div>}
    <div className="menu-admin-list">{items.map((product) => editingId === product.id && draft ? <form className="menu-edit-row" key={product.id} onSubmit={save}>
      <img src={draft.imageUrl} alt="" />
      <div className="menu-edit-fields">
        <label>Product name<input required minLength="2" maxLength="100" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
        <label>Category<input required minLength="2" maxLength="50" value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} /></label>
        <label>½ kg price<input type="number" min="1" value={draft.halfPrice ?? ""} onChange={(event) => setDraft({ ...draft, halfPrice: event.target.value ? Number(event.target.value) : null })} placeholder="Blank = enquiry only" /></label>
        <label>1 kg price<input type="number" min="1" value={draft.kiloPrice ?? ""} onChange={(event) => setDraft({ ...draft, kiloPrice: event.target.value ? Number(event.target.value) : null })} placeholder="Blank = enquiry only" /></label>
        <label className="menu-image-url">Image URL (HTTPS)<input type="url" required value={draft.imageUrl} onChange={(event) => setDraft({ ...draft, imageUrl: event.target.value })} /></label>
        <label className="menu-checkbox"><input type="checkbox" checked={draft.featured} onChange={(event) => setDraft({ ...draft, featured: event.target.checked })} /> Bakery favourite</label>
        <label className="menu-checkbox"><input type="checkbox" checked={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.checked })} /> Visible in menu</label>
      </div>
      <div className="menu-edit-actions"><button className="button button-primary" disabled={saving}><Save size={14} />{saving ? "Saving…" : "Save"}</button><button type="button" className="button button-outline" onClick={() => { setEditingId(null); setDraft(null); }}>Cancel</button></div>
    </form> : <div className={`menu-admin-row ${product.active ? "" : "menu-item-hidden"}`} key={product.id}>
      <img src={product.imageUrl} alt="" /><div className="menu-admin-name"><strong>{product.name}</strong><small>{product.category}{product.featured ? " · Bakery favourite" : ""}{product.active ? "" : " · Hidden from customers"}</small></div>
      {product.halfPrice ? <><span><small>½ kg</small><strong>{money(product.halfPrice)}</strong></span><span><small>1 kg</small><strong>{money(product.kiloPrice)}</strong></span></> : <span className="enquire-admin">Price on enquiry</span>}
      {isOwner && <button className="button button-outline menu-edit-button" onClick={() => beginEdit(product)}><Pencil size={13} /> Edit</button>}
    </div>)}</div>
    <p className="menu-admin-note"><BadgeCheck size={16} /> Prices shown began with the supplied menu. Dry cake prices remain enquiry-only until you set both sizes.</p>
  </>;
}

function App() {
  const [products, setProducts] = useState([]);
  const [operations, setOperations] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [confirmation, setConfirmation] = useState(null);
  const admin = window.location.pathname.startsWith("/admin");
  const account = window.location.pathname.startsWith("/account");
  useEffect(() => {
    localStorage.removeItem("chanda-customer-token");
    localStorage.removeItem("chanda-owner-token");
    localStorage.removeItem("chanda-customer");
    Promise.all([api("/api/products"), api("/api/operations")])
      .then(([productData, operationData]) => {
        setProducts(productData);
        setOperations(operationData);
      })
      .catch((error) => setLoadError(error.message))
      .finally(() => setLoading(false));
  }, []);
  if (admin) return <Admin products={products} />;
  if (account) return <CustomerAccount />;
  if (loading) return <div className="page-loading"><span className="loader" />Setting the table...</div>;
  if (loadError) return <div className="page-error"><CakeSlice size={28} /><h1>We'll be right back.</h1><p>{loadError}</p><button className="button button-primary" onClick={() => window.location.reload()}>Try again</button></div>;
  return <><Shop products={products} operations={operations} onOrderPlaced={setConfirmation} />{confirmation && <OrderConfirmation order={confirmation} onClose={() => setConfirmation(null)} />}</>;
}

export default App;
