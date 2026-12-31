import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Vite 配置：监听 0.0.0.0 并放行反向代理域名；开发时把 /api 代理到自建后端
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
})
