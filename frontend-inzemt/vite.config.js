import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Only used by `npm run dev` in this folder: forward API calls to the backend.
    // In production the backend serves the built site itself on the same origin.
    proxy: {
      '/api': 'http://localhost:5001',
    },
  },
})
