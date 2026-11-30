import { defineConfig } from 'vite';
import { resolve } from 'path';

const pages = [
  'index',
  'admin',
  'enterprise',
  'dashboard',
  'reports',
  'qa',
  'proposal',
  'portfolio',
  'monitoring',
  'assistance',
  'offline'
];

const input = Object.fromEntries(
  pages.map(name => [name, resolve(__dirname, `${name}.html`)])
);

export default defineConfig({
  base: './',
  server: {
    port: 5173,
    open: false
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input
    }
  },
  publicDir: false
});
