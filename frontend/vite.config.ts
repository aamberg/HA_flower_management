import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig(({ command }) => ({
  plugins: [react()],
  define:
    command === "build"
      ? {
          "process.env.NODE_ENV": JSON.stringify("production"),
        }
      : undefined,
  build: {
    outDir: resolve(
      import.meta.dirname,
      "../custom_components/flower_management/frontend",
    ),
    emptyOutDir: true,
    cssCodeSplit: false,
    sourcemap: false,
    lib: {
      entry: resolve(import.meta.dirname, "src/panel.tsx"),
      formats: ["es"],
      fileName: () => "flower-management-panel.js",
    },
    rollupOptions: {
      output: {
        codeSplitting: false,
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
  },
  test: {
    environment: "node",
    include: ["src/__tests__/**/*.test.ts"],
  },
}));
