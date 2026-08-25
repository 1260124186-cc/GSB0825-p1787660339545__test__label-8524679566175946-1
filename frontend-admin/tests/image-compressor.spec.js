import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PAGE_URL = pathToFileURL(path.resolve(__dirname, '../src/index.html')).href;
const FIXTURES_DIR = path.resolve(__dirname, 'fixtures');
const MAX_SIZE = 50 * 1024; // 与 script.js 中的目标大小保持一致

const fixture = (name) => path.join(FIXTURES_DIR, name);

/**
 * 将 UI 上展示的 "49.3 KB" 之类文本解析为字节数。
 * formatSize 只保留两位小数，解析回来存在最多 0.005KB ≈ 5.12B 的舍入误差。
 */
const SIZE_TOLERANCE = 6;

function parseSizeToBytes(text) {
    const m = text.trim().match(/^([\d.]+)\s*(B|KB|MB)$/);
    if (!m) throw new Error(`无法解析大小文本: "${text}"`);
    const value = parseFloat(m[1]);
    if (m[2] === 'MB') return value * 1024 * 1024;
    if (m[2] === 'KB') return value * 1024;
    return value;
}

/** 上传文件并等待结果区出现 */
async function uploadAndWaitResult(page, fixtureName) {
    await page.setInputFiles('#fileInput', fixture(fixtureName));
    await expect(page.locator('#resultArea')).toBeVisible();
}

/** 点击下载按钮，返回下载文件的字节内容 */
async function downloadCompressed(page) {
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.click('#downloadBtn'),
    ]);
    expect(download.suggestedFilename()).toBe('compressed.jpg');
    const filePath = await download.path();
    return fs.readFileSync(filePath);
}

test.beforeEach(async ({ page }) => {
    await page.goto(PAGE_URL);
});

test.describe('不同格式和大小的图片：压缩 / 预览 / 下载', () => {
    test('小于 50KB 的 JPG：原样通过，预览正常，可下载', async ({ page }) => {
        await uploadAndWaitResult(page, 'small.jpg');

        // 原图与压缩结果大小一致，压缩率为 0%
        const originalBytes = parseSizeToBytes(await page.locator('#originalSize').textContent());
        const compressedBytes = parseSizeToBytes(await page.locator('#compressedSize').textContent());
        const realSize = fs.statSync(fixture('small.jpg')).size;
        expect(Math.abs(originalBytes - realSize)).toBeLessThanOrEqual(SIZE_TOLERANCE);
        expect(Math.abs(compressedBytes - realSize)).toBeLessThanOrEqual(SIZE_TOLERANCE);
        await expect(page.locator('#compressionRate')).toHaveText('0%');

        // 预览图成功加载，尺寸信息正确展示
        await expect(page.locator('#originalInfo')).toHaveText('320 x 240 px');
        await expect(page.locator('#compressedInfo')).toHaveText('320 x 240 px');
        expect(await page.locator('#compressedImg').evaluate((img) => img.naturalWidth)).toBe(320);

        // 下载得到与原文件完全一致的字节
        const downloaded = await downloadCompressed(page);
        expect(downloaded.equals(fs.readFileSync(fixture('small.jpg')))).toBe(true);
    });

    test('小于 50KB 的 PNG：原样通过并保留 PNG 格式', async ({ page }) => {
        await uploadAndWaitResult(page, 'small.png');

        await expect(page.locator('#compressionRate')).toHaveText('0%');
        await expect(page.locator('#originalInfo')).toHaveText('200 x 150 px');

        const downloaded = await downloadCompressed(page);
        // PNG magic bytes: 89 50 4E 47
        expect([...downloaded.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    });

    test('大于 50KB 的 JPG：压缩到 50KB 以下，预览与下载正常', async ({ page }) => {
        await uploadAndWaitResult(page, 'large.jpg');

        // 压缩后大小达标，且显示负压缩率
        const compressedBytes = parseSizeToBytes(await page.locator('#compressedSize').textContent());
        expect(compressedBytes).toBeLessThanOrEqual(MAX_SIZE);
        await expect(page.locator('#compressionRate')).toHaveText(/^-\d+(\.\d)?%$/);
        // 达标时大小显示为绿色
        await expect(page.locator('#compressedSize')).toHaveCSS('color', 'rgb(16, 185, 129)');

        // 原图与压缩图均能预览，尺寸信息展示
        await expect(page.locator('#originalInfo')).toHaveText('2000 x 1500 px');
        await expect(page.locator('#compressedInfo')).toHaveText(/\d+ x \d+ px/);
        expect(await page.locator('#originalImg').evaluate((img) => img.naturalWidth)).toBe(2000);
        expect(await page.locator('#compressedImg').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);

        // 下载文件真实存在、达标且为合法 JPEG
        const downloaded = await downloadCompressed(page);
        expect(downloaded.length).toBeLessThanOrEqual(MAX_SIZE);
        expect(downloaded.length).toBeGreaterThan(0);
        expect([downloaded[0], downloaded[1]]).toEqual([0xff, 0xd8]); // JPEG SOI
    });

    test('大于 50KB 的 PNG：压缩为 50KB 以下的 JPEG', async ({ page }) => {
        await uploadAndWaitResult(page, 'large.png');

        const compressedBytes = parseSizeToBytes(await page.locator('#compressedSize').textContent());
        expect(compressedBytes).toBeLessThanOrEqual(MAX_SIZE);
        await expect(page.locator('#compressedSize')).toHaveCSS('color', 'rgb(16, 185, 129)');

        const downloaded = await downloadCompressed(page);
        expect(downloaded.length).toBeLessThanOrEqual(MAX_SIZE);
        expect([downloaded[0], downloaded[1]]).toEqual([0xff, 0xd8]);
    });
});

test.describe('异常场景', () => {
    test('非法格式（GIF / TXT）：提示错误，不进入压缩流程', async ({ page }) => {
        for (const name of ['animation.gif', 'notes.txt']) {
            await page.setInputFiles('#fileInput', fixture(name));
            await expect(page.locator('#errorToast')).toBeVisible();
            await expect(page.locator('#errorToast')).toHaveText('请上传 JPG 或 PNG 格式的图片');
            // 停留在上传态
            await expect(page.locator('#dropZone')).toBeVisible();
            await expect(page.locator('#resultArea')).toBeHidden();
        }
    });

    test('损坏的图片（伪装 JPG）：提示处理失败并回到上传态', async ({ page }) => {
        await page.setInputFiles('#fileInput', fixture('fake.jpg'));

        await expect(page.locator('#errorToast')).toBeVisible();
        await expect(page.locator('#errorToast')).toHaveText('图片处理失败，请重试');
        // 失败后 UI 复位，可以重新上传
        await expect(page.locator('#dropZone')).toBeVisible();
        await expect(page.locator('#resultArea')).toBeHidden();
        await expect(page.locator('#loading')).toBeHidden();
    });

    test('目标大小无法达到：给出明确警告并以红色标识大小', async ({ page }) => {
        // 强制压缩产物恒为 200KB，模拟“尽力压缩仍不达标”的极端情况
        await page.addInitScript(() => {
            HTMLCanvasElement.prototype.toBlob = function (callback) {
                callback(new Blob([new Uint8Array(200 * 1024)], { type: 'image/jpeg' }));
            };
        });
        await page.goto(PAGE_URL);

        await uploadAndWaitResult(page, 'large.jpg');

        // 结果区仍展示，但大小为红色并弹出警告
        const compressedBytes = parseSizeToBytes(await page.locator('#compressedSize').textContent());
        expect(compressedBytes).toBeGreaterThan(MAX_SIZE);
        await expect(page.locator('#compressedSize')).toHaveCSS('color', 'rgb(239, 68, 68)');
        await expect(page.locator('#errorToast')).toBeVisible();
        await expect(page.locator('#errorToast')).toContainText('未能小于50KB');
    });
});

test.describe('重复上传与重置', () => {
    test('重新上传按钮：重置结果区，恢复到初始上传状态', async ({ page }) => {
        await uploadAndWaitResult(page, 'large.jpg');
        await page.click('#reUploadBtn');

        await expect(page.locator('#dropZone')).toBeVisible();
        await expect(page.locator('#resultArea')).toBeHidden();
        await expect(page.locator('#errorToast')).toBeHidden();
        // 文件输入已清空，图片引用已释放
        await expect(page.locator('#fileInput')).toHaveValue('');
        await expect(page.locator('#originalImg')).toHaveAttribute('src', '');
        await expect(page.locator('#compressedImg')).toHaveAttribute('src', '');
    });

    test('重置后上传另一张图片：结果正确刷新', async ({ page }) => {
        await uploadAndWaitResult(page, 'large.jpg');
        await expect(page.locator('#compressionRate')).toHaveText(/^-\d+(\.\d)?%$/);

        await page.click('#reUploadBtn');
        await uploadAndWaitResult(page, 'small.jpg');

        // 新结果替换旧结果
        const compressedBytes = parseSizeToBytes(await page.locator('#compressedSize').textContent());
        expect(Math.abs(compressedBytes - fs.statSync(fixture('small.jpg')).size)).toBeLessThanOrEqual(SIZE_TOLERANCE);
        await expect(page.locator('#compressionRate')).toHaveText('0%');
        await expect(page.locator('#originalInfo')).toHaveText('320 x 240 px');
    });

    test('重置后重复上传同一文件：change 事件正常触发，可再次压缩', async ({ page }) => {
        await uploadAndWaitResult(page, 'large.jpg');
        await page.click('#reUploadBtn');

        // 同一文件再次选择（fileInput.value 已清空，change 才会触发）
        await uploadAndWaitResult(page, 'large.jpg');

        const compressedBytes = parseSizeToBytes(await page.locator('#compressedSize').textContent());
        expect(compressedBytes).toBeLessThanOrEqual(MAX_SIZE);
        const downloaded = await downloadCompressed(page);
        expect(downloaded.length).toBeLessThanOrEqual(MAX_SIZE);
    });

    test('压缩失败后可直接重新上传，无需手动重置', async ({ page }) => {
        await page.setInputFiles('#fileInput', fixture('fake.jpg'));
        await expect(page.locator('#errorToast')).toHaveText('图片处理失败，请重试');

        // 失败自动复位后直接上传合法图片，错误提示被清除
        await uploadAndWaitResult(page, 'small.jpg');
        await expect(page.locator('#errorToast')).toBeHidden();
        await expect(page.locator('#compressionRate')).toHaveText('0%');
    });
});
