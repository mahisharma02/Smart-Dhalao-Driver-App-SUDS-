import { defineConfig, loadEnv } from 'vite'
import { resolveSupabaseConfig, validateSupabaseConfig } from './src/supabase/config.js'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  if (process.env.VERCEL === '1') {
    const { url, key } = resolveSupabaseConfig(env)
    const error = validateSupabaseConfig(url, key)
    if (error) throw new Error('Deployment configuration: ' + error)
  }
  return {
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/*.png'],
      manifest: {
        name: 'Dhalao Driver',
        short_name: 'DhalaoDrvr',
        description: 'Smart Dhalao Underground Waste Collection Driver App',
        theme_color: '#22C55E',
        background_color: '#FFFFFF',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        cleanupOutdatedCaches: true,
        runtimeCaching: [], // Never cache authenticated Supabase responses.
      },
    }),
  ],
  }
})
