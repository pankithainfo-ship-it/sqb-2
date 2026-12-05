import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig, loadEnv } from 'vite'
import shippingDetailsApi from './server/shippingDetailsApi.js'
import accountApi from './server/accountApi.js'
import productDetailsApi from './server/productDetailsApi.js'
import adminApi from './server/adminApi.js'
import productsApi from './server/productsApi.js'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  return {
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
      productDetailsApi(),
      adminApi({ email: env.SQB_ADMIN_EMAIL, password: env.SQB_ADMIN_PASSWORD }),
      productsApi(),
    ],
  }
})
