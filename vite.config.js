import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const configuredApiUrl = env.VITE_API_BASE_URL || env.VITE_API_URL;
  const apiTarget = (process.env.VITE_API_BASE_URL === ''
    ? 'http://127.0.0.1:4000'
    : configuredApiUrl
    ? configuredApiUrl.replace(/\/api\/?$/, '').replace(/\/$/, '')
    : 'http://127.0.0.1:4000');

  return {
    plugins: [react()],
    resolve: {
      dedupe: ['react', 'react-dom'],
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react/jsx-runtime'],
    },
    server: {
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
          configure(proxy) {
            proxy.on('error', (error, request, response) => {
              console.error('[vite proxy] API request failed.', {
                method: request.method,
                code: error.code || 'PROXY_ERROR',
                message: error.message,
              });
              if (!response || response.headersSent || typeof response.writeHead !== 'function') return;
              response.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
              response.end(JSON.stringify({
                error: 'API backend unavailable',
                message: 'The API backend is unavailable. Start it and verify the configured proxy port.',
              }));
            });
          },
        },
        '/uploads': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
  };
});