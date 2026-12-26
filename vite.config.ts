import { cpSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  build: {
    copyPublicDir: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          supabase: ['@supabase/supabase-js'],
          dexie: ['dexie', 'dexie-react-hooks'],
          i18n: ['i18next', 'react-i18next']
        }
      }
    }
  },
  plugins: [
    {
      name: 'web-assets',
      apply: 'build',
      generateBundle(_, files) {
        const entry = Object.values(files).find(file => file.type === 'chunk' && file.isEntry && file.name === 'index');
        if (!entry) throw new Error('Missing website entry');
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ entry: '/' + entry.fileName }) });
      },
      writeBundle({ dir }) {
        if (dir) cpSync('public', dir, { recursive: true, filter: path => !/\.apk$/i.test(path) });
      }
    },
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      injectRegister: false,
      injectManifest: {
        globIgnores: ['version.json'],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json,woff2,mp3}']
      },
      includeAssets: [
        'audio/applepay.mp3',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/icon.svg'
      ],
      manifest: {
        name: 'Udhaar Khata',
        short_name: 'Udhaar Khata',
        description: 'Offline-first digital udhaar book for local shopkeepers',
        theme_color: '#0F766E',
        background_color: '#FFF8EC',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable'
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          },
          {
            src: '/icons/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml'
          }
        ]
      },
    })
  ]
});
