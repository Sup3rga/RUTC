import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  clearScreen: false,
  // Deux pages : l'application bureau (index.html) et la saisie mobile (mobile.html, servie aux téléphones).
  build: { rollupOptions: { input: { main: path.resolve(__dirname, 'index.html'), mobile: path.resolve(__dirname, 'mobile.html') } } },
  server: { port: 1420, strictPort: true },
})
