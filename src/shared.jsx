import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export const money = (amount) => `₹${Number(amount || 0).toLocaleString("en-IN")}`;

export const minimumIndiaDateTime = (hoursAhead = 0) => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23"
}).format(new Date(Date.now() + hoursAhead * 60 * 60 * 1000)).replace(" ", "T");

export const phoneNumber = "+918193083083";
export const whatsappEnquiryUrl = `https://wa.me/${phoneNumber.replace("+", "")}?text=${encodeURIComponent("Hi, I want to enquire")}`;
export const directionsUrl = "https://www.google.com/maps/dir/?api=1&destination=1369%2C+Nehru+Kunj%2C+Gail+Gaon%2C+Dibiyapur%2C+Uttar+Pradesh+206244";
export const googleListingUrl = "https://www.google.com/search?q=Chanda+Bakery&kgmid=%2Fg%2F11w1q362b2";

export const celebrationAddons = [
  { id: "candles", label: "Sparkler & Party Candles", price: 40 },
  { id: "topper", label: "Happy Birthday Cake Topper", price: 60 },
  { id: "knife", label: "Cake Knife & Tissue Set", price: 25 }
];

export const fallbackOperations = {
  pickupEnabled: true,
  deliveryEnabled: false,
  minimumLeadTimeHours: 0,
  maximumOrdersPerDay: 0,
  deliveryZones: []
};

export const statusNames = {
  new: "New", confirmed: "Confirmed", in_production: "In production",
  quality_check: "Quality check", ready: "Ready", completed: "Completed", cancelled: "Cancelled"
};

export const nextStatus = {
  new: "confirmed", confirmed: "in_production", in_production: "quality_check",
  quality_check: "ready", ready: "completed"
};

export function Brand({ compact = false, lazy = false }) {
  return (
    <a className={`brand ${compact ? "brand-compact" : ""}`} href="/" aria-label="Chanda Bakery home">
      <img
        src="/chanda-logo.webp"
        alt=""
        width={compact ? 56 : 46}
        height={compact ? 58 : 48}
        loading={lazy ? "lazy" : "eager"}
        decoding="async"
      />
      <span className="brand-type"><strong>chanda</strong><small>BAKERY · MADE WITH LOVE</small></span>
    </a>
  );
}

export function PasswordInput({ value, onChange, autoComplete, minLength, placeholder }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="password-field">
      <input
        type={visible ? "text" : "password"}
        required
        autoComplete={autoComplete}
        minLength={minLength}
        maxLength="128"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
      />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setVisible((current) => !current)}
        aria-label={visible ? "Hide password" : "Show password"}
      >
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}
