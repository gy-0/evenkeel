import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  server: { proxy: { "/api": process.env.PLAINSIGHT_API_ORIGIN ?? "http://localhost:8000" } },
  build: {
    rollupOptions: {
      output: {
        // Long-lived vendor chunks: charts only load with the app, and a deploy that changes our code keeps these cached.
        manualChunks: (id) => {
          if (!id.includes("node_modules")) return undefined;
          if (/recharts|d3-|victory|decimal\.js/.test(id)) return "charts";
          if (/motion|framer/.test(id)) return "motion";
          if (/@radix-ui|cmdk|vaul/.test(id)) return "ui";
          if (/react-dom|scheduler|\/react\//.test(id)) return "react";
          return undefined;
        },
      },
    },
  },
});
