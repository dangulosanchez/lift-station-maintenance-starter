import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const { ADMIN_API_TARGET } = loadEnv(mode, process.cwd(), "");
  const proxy = { "/api": ADMIN_API_TARGET || "http://127.0.0.1:4000" };

  return {
    plugins: [react()],
    server: { port: 5181, strictPort: true, proxy },
    preview: { port: 5181, strictPort: true, proxy },
  };
});
