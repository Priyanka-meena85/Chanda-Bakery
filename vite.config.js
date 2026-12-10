import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

function escapeHtmlAttribute(value) {
  return value.replace(/[&"<>]/g, (character) => ({
    "&": "&amp;",
    "\"": "&quot;",
    "<": "&lt;",
    ">": "&gt;"
  })[character]);
}

export default defineConfig(({ mode }) => {
  const environment = { ...loadEnv(mode, process.cwd(), "VITE_"), ...process.env };
  const verificationTags = [
    ["google-site-verification", environment.VITE_GOOGLE_SITE_VERIFICATION],
    ["msvalidate.01", environment.VITE_BING_SITE_VERIFICATION]
  ].filter(([, value]) => value).map(([name, value]) =>
    `<meta name="${name}" content="${escapeHtmlAttribute(value)}" />`
  ).join("\n    ");

  return {
    plugins: [
      react(),
      {
        name: "search-engine-verification",
        transformIndexHtml(html) {
          return html.replace("</head>", `${verificationTags ? `${verificationTags}\n    ` : ""}</head>`);
        }
      }
    ],
    build: {
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("node_modules/react") || id.includes("node_modules/react-dom")) return "react-vendor";
            if (id.includes("node_modules/lucide-react")) return "icons-vendor";
          }
        }
      }
    },
    server: {
      proxy: {
        "/api": "http://localhost:4000"
      }
    }
  };
});
