import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Na Vercel (ou em casa) o site fica na raiz "/".
// No GitHub Pages o workflow define VITE_BASE=/toliso/.
export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE ?? '/',
})
