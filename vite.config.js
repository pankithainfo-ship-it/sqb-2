import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig } from 'vite'
import shippingDetailsApi from './server/shippingDetailsApi.js'
import accountApi from './server/accountApi.js'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  server: {
    host: '127.0.0.1',
  },
  preview: {
    host: '127.0.0.1',
  },
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    shippingDetailsApi(),
    accountApi(),
  ],
})
