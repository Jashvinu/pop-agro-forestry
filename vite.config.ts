import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    outDir: "dist",
    sourcemap: mode === "development",
    minify: mode === "production",
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["@tanstack/react-query", "react", "react-dom", "react-router-dom"],
          charts: ["recharts"],
          maps: ["@turf/turf", "leaflet", "react-leaflet"],
          ui: ["@radix-ui/react-slot", "@radix-ui/react-tabs", "@radix-ui/react-tooltip", "lucide-react"],
        },
      },
    },
  },
}));
