import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

function stripDevOnlyCsp(): Plugin {
  return {
    name: 'strip-dev-only-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(/ ws:\/\/localhost:\*/g, '');
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), stripDevOnlyCsp()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
