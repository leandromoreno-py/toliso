import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base = nome do repositório, para funcionar no GitHub Pages
export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE ?? '/toliso/',
})
