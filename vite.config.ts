import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { ossAudioProxy, ossMediaProxy, ossUploadProxy } from './config/ossProxy';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const ossTarget = env.OSS_UPLOAD_TARGET || 'https://ai-interview-storage.oss-cn-hangzhou.aliyuncs.com';
  const proxy = {
    '/api': { target: env.API_PROXY_TARGET || 'http://127.0.0.1:8000', changeOrigin: true, ws: true },
    ...ossUploadProxy(ossTarget),
    ...ossAudioProxy(ossTarget),
    ...ossMediaProxy(ossTarget),
  };
  return {
    cacheDir: process.env.VITE_CACHE_DIR || 'node_modules/.vite',
    // Prebuild the upload SDK so the first resume upload cannot trigger a late optimizer reload.
    optimizeDeps: {
      include: ['ali-oss', 'echarts/core', 'echarts/charts', 'echarts/components', 'echarts/renderers'],
    },
    plugins: [react(), tailwindcss()],
    server: {
      warmup: { clientFiles: ['./src/components/charts/Charts.tsx', './src/pages/Dashboard.tsx'] },
      port: 5173,
      strictPort: true,
      proxy,
    },
    preview: { proxy },
    build: {
      chunkSizeWarningLimit: 750,
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom', 'react-router-dom'],
            antd: ['antd'],
            query: ['@tanstack/react-query'],
            charts: ['echarts'],
          },
        },
      },
    },
  };
});
