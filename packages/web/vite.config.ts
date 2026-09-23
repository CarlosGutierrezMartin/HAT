import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// React Compiler through Babel (stable 1.0), as documented by @vitejs/plugin-react 6 (ADR 0020).
export default defineConfig({
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
    // Everything is served from 127.0.0.1: no CDN, no external requests.
    assetsInlineLimit: 0,
  },
  server: {
    // `pnpm --filter @hat/web dev` proxies the API of a running `hat start`.
    proxy: { "/api": `http://127.0.0.1:${process.env.HAT_PORT ?? 4777}` },
  },
});
