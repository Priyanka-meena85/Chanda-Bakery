const normalize = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const formatPrice = (value) => Number(value).toLocaleString("en-IN");

const contactAction = {
  label: "Message the bakery",
  href: "https://wa.me/918193083083?text=Hi%2C%20I%20want%20to%20enquire",
  kind: "link"
};

function cakeActions(product) {
  if (!product.halfPrice || !product.kiloPrice) return [contactAction];
  return [
    { label: `½ kg · ₹${formatPrice(product.halfPrice)}`, kind: "add", productId: product.id, weight: "0.5kg" },
    { label: `1 kg · ₹${formatPrice(product.kiloPrice)}`, kind: "add", productId: product.id, weight: "1kg" }
  ];
}

export function createAssistantReply(message, products) {
  const text = normalize(message);
  const matchedCake = products.find((product) => text.includes(normalize(product.name)));

  if (/^(hi|hello|hey|good morning|good evening)\b/.test(text)) {
    return { text: "Hello! Glad you stopped by. What are we celebrating today?", actions: [] };
  }

  if (/\b(allerg|nut free|gluten free|eggless|ingredients|dairy free)\b/.test(text)) {
    return {
      text: "I don't have verified ingredient or allergen details for every cake, so I don't want to guess. Please call us before ordering and our team will check with the baker.",
      actions: [{ ...contactAction, label: "Call +91 81930 83083", href: "tel:+918193083083" }, contactAction]
    };
  }

  if (/\b(custom|design|photo|picture|birthday message|message on|personaliz)\b/.test(text)) {
    return {
      text: "That sounds special. Send us the date, cake size and any design inspiration on WhatsApp; the bakery team will confirm what's possible and share a quote.",
      actions: [contactAction]
    };
  }

  if (/\b(where|location|directions|find you|shop address|bakery address)\b/.test(text)) {
    return {
      text: "You'll find us at 1369, Nehru Kunj, Gail Gaon, Dibiyapur, Uttar Pradesh 206244. We'd love to see you.",
      actions: [{ label: "Get directions", kind: "link", href: "https://www.google.com/maps/dir/?api=1&destination=1369%2C+Nehru+Kunj%2C+Gail+Gaon%2C+Dibiyapur%2C+Uttar+Pradesh+206244" }]
    };
  }

  if (/\b(deliver|delivery|pickup|pick up|collect|address)\b/.test(text)) {
    return {
      text: "You can choose pickup or delivery at checkout. We confirm timing and delivery availability directly, so message us before ordering if you're planning for a specific time.",
      actions: [
        { label: "See the menu", kind: "menu" },
        { ...contactAction, label: "Ask about delivery" }
      ]
    };
  }

  if (/\b(hour|open|close|timing|hours)\b/.test(text)) {
    return {
      text: "I don't have verified opening hours to share. Give us a quick call and we'll let you know when to drop by.",
      actions: [{ ...contactAction, label: "Call +91 81930 83083", href: "tel:+918193083083" }]
    };
  }

  if (/\b(order status|track|tracking|my order)\b/.test(text)) {
    return {
      text: "You can check live status using your Order ID (e.g. CB-00001) and last 4 digits of your phone in the Track Order section, or message our bakery team on WhatsApp.",
      actions: [{ label: "Track order", kind: "track" }, contactAction]
    };
  }

  if (/\b(under 500|500|budget|affordable|cheap)\b/.test(text)) {
    const budgetCakes = products.filter((product) => product.halfPrice && product.halfPrice <= 500).slice(0, 2);
    if (budgetCakes.length) {
      const names = budgetCakes.map((product) => `${product.name} (₹${formatPrice(product.halfPrice)})`).join(" and ");
      return {
        text: `Great value cakes under ₹500 for ½ kg include ${names}. Want to add one to your bag?`,
        actions: budgetCakes.flatMap(cakeActions)
      };
    }
  }

  if (/\b(popular|favourite|favorite|recommend|suggest|help me choose|best seller)\b/.test(text)) {
    const favourites = products.filter((product) => product.featured && product.halfPrice).slice(0, 2);
    const flavourNames = favourites.map((product) => product.name).join(" and ");
    return {
      text: `For a celebration, ${flavourNames} are lovely places to start. Would either suit your day?`,
      actions: favourites.flatMap(cakeActions)
    };
  }

  if (matchedCake) {
    if (!matchedCake.halfPrice) {
      return {
        text: `${matchedCake.name} is on our menu, but we don't have a confirmed price listed for it yet. The bakery team can help you with today's price.`,
        actions: [contactAction]
      };
    }
    return {
      text: `${matchedCake.name} is a lovely choice. It's ₹${formatPrice(matchedCake.halfPrice)} for ½ kg or ₹${formatPrice(matchedCake.kiloPrice)} for 1 kg. Want me to add one to your bag?`,
      actions: cakeActions(matchedCake)
    };
  }

  if (/\b(menu|price|cost|how much|flavour|flavor|cake|sweet)\b/.test(text)) {
    return {
      text: "We have chocolate favourites, classic cakes, fruit flavours and more. Tell me a flavour you like, or browse the full menu and I'll help you choose.",
      actions: [{ label: "Browse the menu", kind: "menu" }, ...products.filter((product) => product.featured && product.halfPrice).slice(0, 1).flatMap(cakeActions)]
    };
  }

  return {
    text: "Happy to help. You can ask me about cake flavours and prices, pickup or delivery, custom designs, or where to find us. For anything I can't confirm, I'll connect you with the bakery team.",
    actions: [contactAction]
  };
}
