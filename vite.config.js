import { defineConfig, loadEnv } from 'vite';

export function resolveApiBaseUrl(apiUrl, productionBuild) {
  const configuredUrl = apiUrl?.trim();
  if (!configuredUrl) {
    if (productionBuild) {
      throw new Error('VITE_API_URL must be configured to the deployed API origin or its /api base path.');
    }
    return '';
  }

  let url;
  try {
    url = new URL(configuredUrl);
  } catch {
    throw new Error('VITE_API_URL must be an absolute API origin or its /api base path.');
  }

  const hostname = url.hostname.toLowerCase();
  const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
    || hostname.endsWith('.localhost');
  const path = url.pathname.replace(/\/+$/, '');
  const validPath = path === '' || path === '/api';
  const validProtocol = url.protocol === 'https:' || (!productionBuild && url.protocol === 'http:');

  if (
    !validProtocol
    || !validPath
    || url.username
    || url.password
    || url.search
    || url.hash
    || (productionBuild && isLoopback)
  ) {
    throw new Error('VITE_API_URL must be a deployed API origin or its /api base path.');
  }

  return url.origin;
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const productionBuild = command === 'build' && mode === 'production';
  resolveApiBaseUrl(env.VITE_API_URL, productionBuild);
  const apiTarget = (env.VITE_API_BASE_URL || 'http://127.0.0.1:5000').replace(/\/$/, '');

  return {
    server: {
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
  };
});