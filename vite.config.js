import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const apiTarget = (env.VITE_API_BASE_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');

  return {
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
      },
    },
  };
});