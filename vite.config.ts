import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const persistState = process.env.OCELOT_PERSIST_STATE;

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    cloudflare(persistState ? { persistState: { path: persistState } } : {}),
  ],
  server: {
    host: "127.0.0.1",
    port: Number(process.env.OCELOT_WEB_PORT ?? 7049),
    strictPort: true,
    allowedHosts: ["ocelot.dev.hexly.ai"],
  },
  build: { target: "es2022" },
});
