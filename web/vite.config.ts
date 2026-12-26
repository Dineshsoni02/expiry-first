import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5100,
    strictPort: true,
    // The API compares Host with Origin to refuse other websites, so the Host header has to stay as it is.
    proxy: { '/api': { target: 'http://127.0.0.1:4100', changeOrigin: false } },
  },
});
