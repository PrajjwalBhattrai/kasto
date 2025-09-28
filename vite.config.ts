import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    // Proxy API calls during development to the backend server. Use VITE_API_BASE if provided, otherwise localhost.
    proxy: {
      '^/api': {
        target: process.env.VITE_API_BASE || process.env.VITE_API_PROXY_TARGET || 'http://localhost:3001',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path,
      },
    },
  },
  assetsInclude: ['**/*.jpg', '**/*.png'],
});