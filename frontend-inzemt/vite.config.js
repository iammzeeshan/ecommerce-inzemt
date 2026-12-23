import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { env, cwd } from 'node:process'
import { defineConfig, loadEnv } from 'vite'
import { validateProductionApiUrl } from './src/apiConfig.js'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  if (mode === 'production') {
    const viteEnv = loadEnv(mode, cwd(), 'VITE_')
    validateProductionApiUrl(env.VITE_API_URL || viteEnv.VITE_API_URL)
  }

  return {
    plugins: [react(), tailwindcss()],
    server: {
      // Used only by `npm run dev`; production API calls use VITE_API_URL.
      proxy: {
        '/api': 'http://localhost:5001',
      },
    },
  }
})
