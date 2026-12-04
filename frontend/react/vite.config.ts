import path from "path";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, searchForWorkspaceRoot } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@calificaciones": path.resolve(__dirname, "../../shared/calificaciones.mjs"),
      "@documentos": path.resolve(__dirname, "../../shared/documentos.mjs"),
    },
  },
  server: {
    fs: { allow: [searchForWorkspaceRoot(__dirname), path.resolve(__dirname, "../../shared")] },
  },
});
