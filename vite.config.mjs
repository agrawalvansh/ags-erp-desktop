import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  base: './', // <-- important for file:// loading in Electron
  plugins: [react(), tailwindcss()],
  // Strip console.log/warn/debug/info from production builds only (keep console.error)
  esbuild: {
    ...(mode === 'production' && {
      pure: ['console.log', 'console.warn', 'console.debug', 'console.info'],
    }),
  },
  build: {
    chunkSizeWarningLimit: 600, // in kB
    outDir: 'dist',
    // shared/*.js is plain CommonJS (also `require`d by the Electron main process)
    commonjsOptions: { include: [/node_modules/, /shared[\\/]/] },
    rollupOptions: {
      // Exclude html2canvas — it's an optional transitive dep of jsPDF, never imported
      external: ['html2canvas'],
      output: {
        // Separate heavy vendor libs into their own cacheable chunks.
        // Function form: accepted by Rollup (Vite 6) AND Rolldown (Vite 8) — the object form is rejected by Vite 8.
        manualChunks: (id) => {
          if (/[\\/]node_modules[\\/](jspdf|jspdf-autotable)[\\/]/.test(id)) return 'vendor-pdf';
          if (/[\\/]node_modules[\\/](react-router|react-router-dom)[\\/]/.test(id)) return 'vendor-router';
          return undefined;
        },
      },
    },
  }
}));