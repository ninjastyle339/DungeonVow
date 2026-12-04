import preact from "@preact/preset-vite";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [preact(), tailwindcss()],
  server: {
    proxy: {
      // Keeps the API same-origin in development, so session cookies behave
      // exactly as they do in production.
      "/api": {
        target: "http://localhost:3000",
      },
    },
  },
});
