import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(__dirname, 'fixtures');
const fixture = (name) => path.join(FIXTURES_DIR, name);

const MAX_BYTES = 50 * 1024;
const GREEN = 'rgb(16, 185, 129)';
const RED = 'rgb(239, 68, 68)';

// 合法的 1x1 GIF（image/gif 不在允许类型内）
const GIF_1X1 = Buffer.from([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00,
    0x00, 0x00, 0x00, 0xff, 0xff, 0xff, 0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00,
    0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
]);

// 把界面上的 “12.34 KB / 800 B / 1.2 MB” 文本解析为字节数
function parseSize(text) {
    const m = text.trim().match(/^([\d.]+)\s*(B|KB|MB)$/);
    if (!m) throw new Error(`无法解析文件大小文本: "${text}"`);
    const unit = m[2];
    const multiplier = unit === 'B' ? 1 : unit === 'KB' ? 1024 : 1024 * 1024;
    return parseFloat(m[1]) * multiplier;
}

async function uploadByInput(page, file) {
    await page.setInputFiles('#fileInput', file);
}

// 压缩成功后的通用断言：结果区可见、压缩后 <=50KB、两张预览图都真实渲染
async function expectCompressedSuccess(page) {
    await expect(page.locator('#resultArea')).toBeVisible();
    await expect(page.locator('#dropZone')).toBeHidden();
    await expect(page.locator('#loading')).toBeHidden();
    await expect(page.locator('#errorToast')).toBeHidden();

    const compressedText = (await page.locator('#compressedSize').textContent()) ?? '';
    const compressedBytes = parseSize(compressedText);
    expect(compressedBytes).toBeLessThanOrEqual(MAX_BYTES);

    await expect(page.locator('#originalInfo')).toHaveText(/\d+\s*x\s*\d+\s*px/);
    await expect(page.locator('#compressedInfo')).toHaveText(/\d+\s*x\s*\d+\s*px/);

    const originalRendered = await page.$eval(
        '#originalImg',
        (img) => img.complete && img.naturalWidth > 0,
    );
    const compressedRendered = await page.$eval(
        '#compressedImg',
        (img) => img.complete && img.naturalWidth > 0,
    );
    expect(originalRendered).toBe(true);
    expect(compressedRendered).toBe(true);

    const color = await page.$eval('#compressedSize', (el) => getComputedStyle(el).color);
    expect(color).toBe(GREEN);

    return compressedBytes;
}

// 点击下载按钮并读取下载到本地的文件
async function downloadCompressed(page) {
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.click('#downloadBtn'),
    ]);
    const downloadPath = await download.path();
    return {
        suggestedFilename: download.suggestedFilename(),
        buffer: fs.readFileSync(downloadPath ?? ''),
    };
}

// 重置（回到初始上传界面）后的通用断言
async function expectInitialState(page) {
    await expect(page.locator('#dropZone')).toBeVisible();
    await expect(page.locator('#resultArea')).toBeHidden();
    await expect(page.locator('#loading')).toBeHidden();
    await expect(page.locator('#errorToast')).toBeHidden();

    const inputValue = await page.$eval('#fileInput', (el) => el.value);
    expect(inputValue).toBe('');

    const hasBlobUrl = await page.$$eval('img', (imgs) =>
        imgs.some((img) => img.src.startsWith('blob:')),
    );
    expect(hasBlobUrl).toBe(false);
}

test.describe('正常流程：不同格式 / 大小的图片上传、压缩、预览、下载', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
    });

    test('大体积 JPEG：应压缩到 50KB 以下，预览正常，下载得到合法 JPEG', async ({ page }) => {
        const originalSize = fs.statSync(fixture('large.jpg')).size;
        expect(originalSize).toBeGreaterThan(MAX_BYTES);

        await uploadByInput(page, fixture('large.jpg'));

        const compressedBytes = await expectCompressedSuccess(page);

        // 原始大小正确展示
        const originalText = (await page.locator('#originalSize').textContent()) ?? '';
        expect(parseSize(originalText)).toBeGreaterThan(MAX_BYTES);
        expect(Math.abs(parseSize(originalText) - originalSize) / originalSize).toBeLessThan(0.02);

        // 压缩率为负百分比（确实变小了）
        await expect(page.locator('#compressionRate')).toHaveText(/^-\d+(\.\d+)?%$/);

        // 下载文件：文件名、大小、JPEG 魔数
        const { suggestedFilename, buffer } = await downloadCompressed(page);
        expect(suggestedFilename).toBe('compressed.jpg');
        expect(buffer.length).toBeLessThanOrEqual(MAX_BYTES);
        expect(buffer.length).toBeLessThan(originalSize);
        expect([buffer[0], buffer[1], buffer[2]]).toEqual([0xff, 0xd8, 0xff]);
        expect(Math.abs(buffer.length - compressedBytes)).toBeLessThan(2048);
    });

    test('大体积 PNG：应压缩为 JPEG 输出且小于 50KB，预览/下载正常', async ({ page }) => {
        const originalSize = fs.statSync(fixture('large.png')).size;
        expect(originalSize).toBeGreaterThan(MAX_BYTES);

        await uploadByInput(page, fixture('large.png'));

        await expectCompressedSuccess(page);
        await expect(page.locator('#compressionRate')).toHaveText(/^-\d+(\.\d+)?%$/);

        const { buffer } = await downloadCompressed(page);
        expect(buffer.length).toBeLessThanOrEqual(MAX_BYTES);
        // 压缩输出统一为 JPEG（Canvas toBlob 指定 image/jpeg）
        expect([buffer[0], buffer[1], buffer[2]]).toEqual([0xff, 0xd8, 0xff]);
    });

    test('小于 50KB 的图片：不压缩，压缩率显示 0%，下载内容与原图一致', async ({ page }) => {
        const originalSize = fs.statSync(fixture('small.jpg')).size;
        expect(originalSize).toBeLessThanOrEqual(MAX_BYTES);

        await uploadByInput(page, fixture('small.jpg'));

        const compressedBytes = await expectCompressedSuccess(page);
        expect(Math.abs(compressedBytes - originalSize)).toBeLessThan(1024);
        await expect(page.locator('#compressionRate')).toHaveText('0%');

        // 未触发压缩时，下载到的就是原文件
        const { buffer } = await downloadCompressed(page);
        expect(buffer.equals(fs.readFileSync(fixture('small.jpg')))).toBe(true);
    });

    test('拖拽上传大图片：应正常压缩并展示结果', async ({ page }) => {
        const bytes = Array.from(fs.readFileSync(fixture('large.jpg')));
        await page.evaluate((fileBytes) => {
            const file = new File([new Uint8Array(fileBytes)], 'large.jpg', { type: 'image/jpeg' });
            const dataTransfer = new DataTransfer();
            dataTransfer.items.add(file);
            const zone = document.getElementById('dropZone');
            zone.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
            zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
        }, bytes);

        await expectCompressedSuccess(page);
        await expect(page.locator('#compressionRate')).toHaveText(/^-\d+(\.\d+)?%$/);
    });
});

test.describe('异常处理', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
    });

    test('上传 TXT 文件：提示格式错误，停留在上传界面，不进入压缩流程', async ({ page }) => {
        await uploadByInput(page, {
            name: 'notes.txt',
            mimeType: 'text/plain',
            buffer: Buffer.from('this is not an image\n', 'utf8'),
        });

        await expect(page.locator('#errorToast')).toBeVisible();
        await expect(page.locator('#errorToast')).toHaveText(/请上传\s*JPG\s*或\s*PNG/);
        await expect(page.locator('#dropZone')).toBeVisible();
        await expect(page.locator('#resultArea')).toBeHidden();
        await expect(page.locator('#loading')).toBeHidden();
    });

    test('上传 GIF 图片：类型不被允许，提示格式错误', async ({ page }) => {
        await uploadByInput(page, {
            name: 'pixel.gif',
            mimeType: 'image/gif',
            buffer: GIF_1X1,
        });

        await expect(page.locator('#errorToast')).toBeVisible();
        await expect(page.locator('#errorToast')).toHaveText(/请上传\s*JPG\s*或\s*PNG/);
        await expect(page.locator('#dropZone')).toBeVisible();
        await expect(page.locator('#resultArea')).toBeHidden();
    });

    test('上传损坏的大图片（MIME 伪装成 JPEG）：压缩解码失败，提示失败并恢复上传区', async ({ page }) => {
        // fixture 为 64KB 随机字节，大于 50KB，必然进入压缩解码路径并解码失败
        expect(fs.statSync(fixture('corrupt.jpg')).size).toBeGreaterThan(MAX_BYTES);
        await uploadByInput(page, fixture('corrupt.jpg'));

        // 解码失败应给出明确错误提示，且界面恢复为可再次上传的状态
        await expect(page.locator('#errorToast')).toBeVisible();
        await expect(page.locator('#errorToast')).toHaveText(/图片处理失败/);
        await expect(page.locator('#dropZone')).toBeVisible();
        await expect(page.locator('#resultArea')).toBeHidden();
        await expect(page.locator('#loading')).toBeHidden();
    });

    test('上传小于 50KB 的损坏图片：同样应被识别并提示失败（不放行裂图）', async ({ page }) => {
        const smallCorrupt = Buffer.alloc(2048, 0xab);

        await uploadByInput(page, {
            name: 'small-corrupt.jpg',
            mimeType: 'image/jpeg',
            buffer: smallCorrupt,
        });

        await expect(page.locator('#errorToast')).toBeVisible();
        await expect(page.locator('#errorToast')).toHaveText(/图片处理失败/);
        await expect(page.locator('#dropZone')).toBeVisible();
        await expect(page.locator('#resultArea')).toBeHidden();
    });

    test('已尽力压缩仍无法达到 50KB：红色警示并明确提示，结果区保留可下载', async ({ browser }) => {
        const context = await browser.newContext();
        // 模拟压缩算法的极端场景：Canvas 始终输出 60KB，质量与尺寸都已降到下限仍不达标
        await context.addInitScript(() => {
            HTMLCanvasElement.prototype.toBlob = function (callback) {
                const bytes = new Uint8Array(60 * 1024);
                for (let i = 0; i < bytes.length; i++) {
                    bytes[i] = 200 + (i % 50);
                }
                callback(new Blob([bytes], { type: 'image/jpeg' }));
            };
        });
        const page = await context.newPage();
        await page.goto('/');

        await uploadByInput(page, fixture('large.jpg'));

        // 结果区保留（不重置），但出现“未能达标”的错误提示
        await expect(page.locator('#resultArea')).toBeVisible();
        await expect(page.locator('#errorToast')).toBeVisible();
        await expect(page.locator('#errorToast')).toHaveText(/未能小于\s*50KB/);

        const compressedText = (await page.locator('#compressedSize').textContent()) ?? '';
        expect(parseSize(compressedText)).toBeGreaterThan(MAX_BYTES);

        const color = await page.$eval('#compressedSize', (el) => getComputedStyle(el).color);
        expect(color).toBe(RED);

        // 下载按钮仍然可用
        await expect(page.locator('#downloadBtn')).toBeVisible();

        await context.close();
    });

    test('压缩失败后再次上传合法图片：错误清除并正常压缩', async ({ page }) => {
        await uploadByInput(page, fixture('corrupt.jpg'));
        await expect(page.locator('#errorToast')).toBeVisible();

        // 恢复后上传一张合法的小图
        await uploadByInput(page, fixture('small.jpg'));

        await expect(page.locator('#errorToast')).toBeHidden();
        await expectCompressedSuccess(page);
        await expect(page.locator('#compressionRate')).toHaveText('0%');
    });
});

test.describe('重复上传与重置', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
    });

    test('点击“重新上传”：界面重置回初始状态（清空预览、输入与提示）', async ({ page }) => {
        await uploadByInput(page, fixture('large.jpg'));
        await expect(page.locator('#resultArea')).toBeVisible();

        await page.click('#reUploadBtn');

        await expectInitialState(page);
    });

    test('重置后可重复上传（包括同一个文件）并反复正常压缩', async ({ page }) => {
        // 第一次上传
        await uploadByInput(page, fixture('large.jpg'));
        await expectCompressedSuccess(page);
        const firstRate = (await page.locator('#compressionRate').textContent()) ?? '';
        expect(firstRate).toMatch(/^-\d+(\.\d+)?%$/);

        // 重置后再次选择同一个文件（验证 input.value 已清空，change 事件能再次触发）
        await page.click('#reUploadBtn');
        await expectInitialState(page);
        await uploadByInput(page, fixture('large.jpg'));
        await expectCompressedSuccess(page);

        // 再次重置，换一种格式上传
        await page.click('#reUploadBtn');
        await expectInitialState(page);
        await uploadByInput(page, fixture('large.png'));
        await expectCompressedSuccess(page);

        const { buffer } = await downloadCompressed(page);
        expect(buffer.length).toBeLessThanOrEqual(MAX_BYTES);
        expect([buffer[0], buffer[1], buffer[2]]).toEqual([0xff, 0xd8, 0xff]);
    });
});
