import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const base = process.env.GITHUB_ACTIONS === 'true'
  ? '/aegis-one-emergency-response/'
  : '/'

export default defineConfig({
  base,
  plugins: [react(), tailwindcss()],
})
