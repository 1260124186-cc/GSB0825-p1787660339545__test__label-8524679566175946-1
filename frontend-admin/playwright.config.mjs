import { defineConfig } from '@playwright/test';

const PORT = process.env.TEST_PORT || '4173';

export default defineConfig({
    testDir: './tests',
    testMatch: '**/*.spec.mjs',
    timeout: 60_000,
    expect: { timeout: 10_000 },
    fullyParallel: false,
    retries: 0,
    reporter: [['list']],
    globalSetup: './tests/global-setup.mjs',
    use: {
        baseURL: `http://127.0.0.1:${PORT}`,
        headless: true,
        actionTimeout: 15_000,
    },
    webServer: {
        command: 'node tests/server.mjs',
        url: `http://127.0.0.1:${PORT}`,
        reuseExistingServer: true,
        timeout: 30_000,
    },
});
