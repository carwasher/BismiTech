import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const shopApiProxyTarget = process.env.SHOP_API_PROXY_TARGET ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5174,
    proxy: {
      '/shop-api': {
        target: shopApiProxyTarget,
        changeOrigin: true,
      },
    },
  },
});
