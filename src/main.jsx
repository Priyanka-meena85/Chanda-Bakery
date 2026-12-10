import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles.css";

const fontLink = document.getElementById("chanda-fonts");
if (fontLink) {
  const enableFonts = () => {
    fontLink.media = "all";
  };
  fontLink.addEventListener("load", enableFonts, { once: true });
  if (fontLink.sheet) enableFonts();
  window.setTimeout(enableFonts, 1500);
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
