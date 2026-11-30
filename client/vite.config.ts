import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: {
    // Socket.io の通信を同じホスト経由でプロキシする
    // → iPadから 192.168.3.136:3000/socket.io/ にアクセスしても
    //   自動的に localhost:3001 に転送される
    proxy: {
      '/socket.io': {
        target: 'http://localhost:3001',
        ws: true,           // WebSocket も転送
        changeOrigin: true,
      },
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})
