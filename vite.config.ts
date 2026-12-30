import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

function deferRenderBlockingAssets(): Plugin {
  return {
    name: 'defer-render-blocking-assets',
    enforce: 'post',
    transformIndexHtml(html) {
      const noscriptCssTags: string[] = [];
      let transformed = html.replace(
        /<link\s+rel=["']stylesheet["']([^>]*href=["']([^"']+\.css)["'][^>]*)>/gi,
        (_match, attrs: string, href: string) => {
          const isCrossOrigin = /\bcrossorigin\b/i.test(attrs);
          const coAttr = isCrossOrigin ? ' crossorigin' : '';
          noscriptCssTags.push(`<link rel="stylesheet"${coAttr} href="${href}">`);
          return `<link rel="preload" as="style"${coAttr} href="${href}"><link rel="stylesheet"${coAttr} href="${href}" media="print" onload="this.media='all'">`;
        }
      );

      // Keep <head> free of module script tags by placing Vite's entry module script before </body>
      const moduleScripts: string[] = [];
      transformed = transformed.replace(
        /<script\s+type=["']module["'][^>]*src=["']\/assets\/[^"']+["'][^>]*><\/script>\s*/gi,
        (match) => {
          moduleScripts.push(match.trim());
          return '';
        }
      );

      if (noscriptCssTags.length > 0) {
        transformed = transformed.replace(
          /(<body\b[^>]*>)/i,
          `$1\n    <noscript>${noscriptCssTags.join('')}</noscript>`
        );
      }

      if (moduleScripts.length > 0) {
        transformed = transformed.replace(
          /(<\/body>)/i,
          `    ${moduleScripts.join('\n    ')}\n$1`
        );
      }

      return transformed;
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), deferRenderBlockingAssets()],
    resolve: {
      dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'firebase/storage',
        'firebase/messaging',
        'lucide-react',
        'dompurify',
        '@stripe/stripe-js',
        '@tiptap/core',
        '@tiptap/react',
        '@tiptap/starter-kit',
        '@tiptap/extension-image',
        '@tiptap/extension-link',
        '@tiptap/extension-placeholder',
        '@tiptap/extension-table',
        '@tiptap/extension-underline',
        '@tiptap/pm/state',
        'd3',
        'framer-motion',
        'qrcode',
        'recharts',
      ],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('@tiptap') || id.includes('prosemirror')) {
              return 'vendor-tiptap';
            }
            if (
              id.includes('/node_modules/react/') ||
              id.includes('/node_modules/react-dom/') ||
              id.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            if (id.includes('/node_modules/firebase/') || id.includes('/node_modules/@firebase/')) {
              return 'vendor-firebase';
            }
            if (
              id.includes('/node_modules/recharts/') ||
              id.includes('/node_modules/d3-') ||
              id.includes('/node_modules/d3/') ||
              id.includes('/node_modules/victory-vendor/')
            ) {
              return 'vendor-charts';
            }
            if (
              id.includes('/node_modules/framer-motion/') ||
              id.includes('/node_modules/motion/') ||
              id.includes('/node_modules/motion-dom/') ||
              id.includes('/node_modules/motion-utils/')
            ) {
              return 'vendor-motion';
            }
            if (id.includes('/node_modules/lucide-react/')) {
              return 'vendor-icons';
            }
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
