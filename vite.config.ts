import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { handleProxy } from './server/proxy.mjs';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'globetv-proxy',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url?.startsWith('/api/proxy')) return handleProxy(req, res);
          next();
        });
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url?.startsWith('/api/proxy')) return handleProxy(req, res);
          next();
        });
      },
    },
  ],
  server: { port: 5173 },
  build: { target: 'es2020', chunkSizeWarningLimit: 1200 },
});
