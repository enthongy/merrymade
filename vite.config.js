import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Local parity with Vercel: /api requests are served by the functions in api/.
    // Run `npx vercel dev --listen 5173` to use this proxy; plain `vite` alone
    // has no backend, so /api calls 404 here.
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
})
