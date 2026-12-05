import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Frontend tests: React pages rendered in jsdom with the API module mocked (no server or database needed)
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.js'],
    css: false,
  },
});
