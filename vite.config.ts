import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'scheduler'],
            'vendor-lucide': ['lucide-react'],
            'vendor-recharts': ['recharts'],
            'vendor-xlsx': ['xlsx'],
            'vendor-motion': ['motion']
          }
        }
      }
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: {
        '/api/cj': {
          target: 'https://developers.cjdropshipping.com/api2.0/v1',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/cj/, ''),
          secure: false
        }
      }
    },
  };
});
