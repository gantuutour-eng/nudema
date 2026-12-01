import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

export default defineConfig(({ command }) => ({
  root: 'frontend',
  base: command === 'serve' ? '/' : '/react-ui/',
  publicDir: false,
  plugins: [
    react(),
    {
      name: 'manrope-license',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'Manrope-OFL.txt',
          source: readFileSync(new URL('./assets/fonts/manrope/OFL.txt', import.meta.url), 'utf8'),
        });
      },
    },
  ],
  build: { outDir: '../react-ui', emptyOutDir: true, sourcemap: false },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': 'http://127.0.0.1:4323',
      '/assets/brand': 'http://127.0.0.1:4323',
      '/assets/storefront': 'http://127.0.0.1:4323',
      '/nudema-store.js': 'http://127.0.0.1:4323',
      '/nudema-cart.js': 'http://127.0.0.1:4323',
    },
  },
}));
