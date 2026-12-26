import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// Public ngrok address of this dev server (open /ethmar on it). The API sees it as localhost.
const NGROK_HOST = 'polio-bootie-wasabi.ngrok-free.dev';
const NGROK_SITE = 'http://localhost:5173';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    allowedHosts: [NGROK_HOST],
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://localhost:8000',
        configure: proxy =>
          proxy.on('proxyReq', (req, incoming) => {
            const { origin, host } = incoming.headers;
            if (host === NGROK_HOST && (!origin || origin === `https://${NGROK_HOST}`)) {
              req.setHeader('origin', NGROK_SITE);
            } else if (!origin) {
              req.setHeader('origin', `http://${host}`);
            }
          }),
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.js',
    css: false,
  },
});
