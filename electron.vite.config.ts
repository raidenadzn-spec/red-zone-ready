import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    resolve: { alias: { '@shared': resolve('src/shared'), '@engine': resolve('src/engine') } }
  },
  preload: {
    resolve: { alias: { '@shared': resolve('src/shared'), '@engine': resolve('src/engine') } }
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
        '@shared': resolve('src/shared'),
        '@engine': resolve('src/engine')
      }
    },
    plugins: [react()]
  }
})
