import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Vite 配置：开发与预览服务都监听 0.0.0.0，并放行反向代理域名（发布环境要求）
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
})
