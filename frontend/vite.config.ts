import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@elio': path.resolve(__dirname, '../elio-react-components'),
    },
  },
  server: {
    port: 6050,
    proxy: {
      '/api': 'http://localhost:3131',
      '/chat': 'http://localhost:3131',
      '/modes': 'http://localhost:3131',
    },
  },
  optimizeDeps: {
    exclude: ['@huggingface/transformers', 'kokoro-js'],
  },
})
