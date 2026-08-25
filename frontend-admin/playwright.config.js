import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: './tests',
    // 每次跑测试前先在真实浏览器里生成 fixtures，保证尺寸约束满足断言
    globalSetup: './tests/global-setup.mjs',
    timeout: 60_000,
    retries: 0,
    reporter: [['list']],
    use: {
        headless: true,
        acceptDownloads: true,
    },
    projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
