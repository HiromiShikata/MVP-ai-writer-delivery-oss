import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [],
        test: {
          name: 'server',
          environment: 'node',
          setupFiles: ['./src/testing/setup.ts'],
          include: ['src/**/*.test.ts'],
          testTimeout: 60000,
          hookTimeout: 60000,
        },
      },
      {
        plugins: [react()],
        test: {
          name: 'web',
          environment: 'jsdom',
          setupFiles: ['./src/testing/setup.ts'],
          include: ['web/**/*.test.tsx'],
          exclude: [
            'web/src/App.real.test.tsx',
            'web/src/App.display.test.tsx',
            'web/src/superadmin-fixes.test.tsx',
            'web/src/components/CsvBulkImportDialog.test.tsx',
          ],
          testTimeout: 60000,
          hookTimeout: 60000,
        },
      },
      {
        plugins: [react()],
        test: {
          name: 'web-browser',
          environment: 'jsdom',
          setupFiles: ['./src/testing/setup.ts'],
          include: [
            'web/src/superadmin-fixes.test.tsx',
            'web/src/components/CsvBulkImportDialog.test.tsx',
          ],
          globalSetup: ['./web/src/testing/browserServer.globalSetup.ts'],
          testTimeout: 60000,
          hookTimeout: 60000,
        },
      },
      {
        plugins: [react()],
        test: {
          name: 'web-integration',
          environment: 'node',
          setupFiles: ['./src/testing/setup.ts'],
          include: [
            'web/src/App.real.test.tsx',
            'web/src/App.display.test.tsx',
          ],
          testTimeout: 60000,
          hookTimeout: 60000,
        },
      },
    ],
  },
});
