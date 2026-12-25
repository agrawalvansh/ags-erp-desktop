import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vite.dev/config/   (Vite 8 = Rolldown bundler; the old esbuild / rollupOptions / manualChunks-object keys were migrated)
export default defineConfig(({ mode }) => ({
  base: './', // <-- important for file:// loading in Electron
  plugins: [react(), tailwindcss()],
  build: {
    chunkSizeWarningLimit: 600, // in kB
    outDir: 'dist',
    // shared/*.js is plain CommonJS (also `require`d by the Electron main process). Rolldown handles CommonJS imports natively
    // (the old `commonjsOptions` is a no-op in Vite 8): tests/integration/dist-smoke.cjs proves the money code still works in the build.
    rolldownOptions: {
      // Exclude html2canvas — it's an optional transitive dep of jsPDF, never imported
      external: ['html2canvas'],
      // Strip console.log/warn/debug/info calls from production builds only (console.error stays). This replaces the old
      // `esbuild.pure` option, which Vite 8 ignores; dist-smoke.cjs fails if a single such call is left in the bundle.
      ...(mode === 'production' && {
        treeshake: { manualPureFunctions: ['console.log', 'console.warn', 'console.debug', 'console.info'] },
      }),
      output: {
        // Separate heavy vendor libs into their own cacheable chunks (the object form of manualChunks is gone in Vite 8)
        codeSplitting: {
          groups: [
            { name: 'vendor-pdf', test: /node_modules[\\/](jspdf|jspdf-autotable)[\\/]/ },
            { name: 'vendor-router', test: /node_modules[\\/](react-router|react-router-dom)[\\/]/ },
          ],
        },
      },
    },
  }
}));
