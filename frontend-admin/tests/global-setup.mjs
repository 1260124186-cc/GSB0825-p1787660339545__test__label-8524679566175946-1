// 全局初始化：使用真实 Chromium + Canvas 生成测试用图片 fixture
// - large.jpg : 640x480 随机噪声 JPEG（远大于 50KB，必须经过压缩）
// - large.png : 512x512 随机噪声 PNG（远大于 50KB，验证 PNG 输入）
// - small.jpg : 48x48 渐变 JPEG（小于 50KB，验证“不压缩直接放行”）
// - corrupt.jpg : 随机构造的损坏字节（MIME 伪装成 image/jpeg，验证解码失败）
// - notes.txt / pixel.gif : 非法类型文件
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.join(__dirname, 'fixtures');

// 合法的 1x1 GIF（用于验证 image/gif 被拒绝）
const GIF_1X1 = Buffer.from([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00,
    0x00, 0x00, 0x00, 0xff, 0xff, 0xff, 0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00,
    0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
]);

async function generateBrowserImages(page) {
    return page.evaluate(async () => {
        async function makeImage({ width, height, type, quality, noisy }) {
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            const imageData = ctx.createImageData(width, height);
            const data = imageData.data;
            for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    const i = (y * width + x) * 4;
                    if (noisy) {
                        data[i] = (Math.random() * 256) | 0;
                        data[i + 1] = (Math.random() * 256) | 0;
                        data[i + 2] = (Math.random() * 256) | 0;
                    } else {
                        data[i] = Math.round((x / width) * 255);
                        data[i + 1] = Math.round((y / height) * 255);
                        data[i + 2] = 128;
                    }
                    data[i + 3] = 255;
                }
            }
            ctx.putImageData(imageData, 0, 0);
            const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, quality));
            const bytes = new Uint8Array(await blob.arrayBuffer());
            let binary = '';
            const chunk = 0x8000;
            for (let i = 0; i < bytes.length; i += chunk) {
                binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
            }
            return { base64: btoa(binary), size: blob.size, mime: blob.type };
        }

        return {
            largeJpeg: await makeImage({ width: 640, height: 480, type: 'image/jpeg', quality: 0.92, noisy: true }),
            largePng: await makeImage({ width: 512, height: 512, type: 'image/png', quality: 1, noisy: true }),
            smallJpeg: await makeImage({ width: 48, height: 48, type: 'image/jpeg', quality: 0.9, noisy: false }),
        };
    });
}

export default async function globalSetup() {
    await fs.mkdir(FIXTURES_DIR, { recursive: true });

    const browser = await chromium.launch();
    try {
        const page = await browser.newPage();
        await page.goto('about:blank');
        const images = await generateBrowserImages(page);

        const fileMap = {
            'large.jpg': images.largeJpeg,
            'large.png': images.largePng,
            'small.jpg': images.smallJpeg,
        };
        for (const [name, img] of Object.entries(fileMap)) {
            await fs.writeFile(path.join(FIXTURES_DIR, name), Buffer.from(img.base64, 'base64'));
            console.log(`[fixtures] ${name}: ${img.size} bytes (${img.mime})`);
        }
    } finally {
        await browser.close();
    }

    // 损坏的“JPEG”：64KB 随机字节 + 正确的 MIME（大于 50KB，必然走进压缩解码路径，解码失败）
    const corrupt = Buffer.alloc(64 * 1024);
    for (let i = 0; i < corrupt.length; i++) {
        corrupt[i] = (Math.random() * 256) | 0;
    }
    await fs.writeFile(path.join(FIXTURES_DIR, 'corrupt.jpg'), corrupt);
    await fs.writeFile(path.join(FIXTURES_DIR, 'notes.txt'), Buffer.from('this is not an image\n', 'utf8'));
    await fs.writeFile(path.join(FIXTURES_DIR, 'pixel.gif'), GIF_1X1);
    console.log('[fixtures] corrupt.jpg / notes.txt / pixel.gif generated');
}
