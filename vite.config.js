import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// DEV SERVER ONLY. Vercel serves api/*.js in production; plain Vite doesn't, and
// answers /api/* with index.html, so "Add by link" would fail locally.
const devApi = {
  name: "fly-dev-api",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use("/api/unfurl", async (req, res) => (await import("./api/unfurl.js")).default(req, res));
    server.middlewares.use("/api/image", async (req, res) => (await import("./api/image.js")).default(req, res));
  },
};

export default defineConfig({
  plugins: [react(), devApi],

  // DEV SERVER ONLY — none of this affects `vite build` or production.
  //
  // Vite rejects any request whose Host header it doesn't recognise (a
  // DNS-rebinding protection), which means a dev server running in a cloud
  // sandbox is unreachable by default: v0 serves this app from a
  // *.vercel.run host and the preview showed "Blocked request. This host is
  // not allowed."
  //
  // A leading dot allows a domain and all of its subdomains, so this covers
  // whichever sandbox host v0 hands out on a given run rather than pinning one.
  server: {
    allowedHosts: [".vercel.run", ".vercel.app"],
  },
});
