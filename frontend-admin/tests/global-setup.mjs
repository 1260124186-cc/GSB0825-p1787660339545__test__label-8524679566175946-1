import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const FIXTURES_DIR = path.resolve(__dirname, 'fixtures');

const KB = 1024;

/**
 * 在真实浏览器中用 Canvas 生成测试图片，保证编码结果与线上环境一致：
 * - small.jpg / small.png : 小于 50KB（应原样通过，不压缩）
 * - large.jpg / large.png : 大于 50KB（应被压缩到 50KB 以下）
 * - fake.jpg              : 扩展名合法但内容损坏（应走处理失败分支）
 * - animation.gif         : 合法 GIF（应被类型校验拒绝）
 * - notes.txt             : 非图片文件（应被类型校验拒绝）
 */
export default async function globalSetup() {
    fs.mkdirSync(FIXTURES_DIR, { recursive: true });

    const browser = await chromium.launch();
    const page = await browser.newPage();

    // 用固定种子的伪随机数保证每次生成的图片一致（测试结果可复现）
    const images = await page.evaluate(() => {
        let seed = 42;
        const rand = () => {
            seed |= 0;
            seed = (seed + 0x6D2B79F5) | 0;
            let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };

        const makeCanvas = (w, h, draw) => {
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            draw(canvas.getContext('2d'), w, h);
            return canvas;
        };

        // 小 JPG：简单渐变，压缩后远低于 50KB
        const smallJpg = makeCanvas(320, 240, (ctx, w, h) => {
            const g = ctx.createLinearGradient(0, 0, w, h);
            g.addColorStop(0, '#3b82f6');
            g.addColorStop(1, '#10b981');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
            ctx.fillStyle = '#ffffff';
            ctx.font = '24px sans-serif';
            ctx.fillText('small jpg', 20, 40);
        });

        // 小 PNG：少量纯色块
        const smallPng = makeCanvas(200, 150, (ctx, w, h) => {
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(0, 0, w, h);
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(20, 20, 60, 40);
            ctx.fillStyle = '#3b82f6';
            ctx.fillRect(100, 60, 80, 60);
        });

        // 大 JPG：2000x1500 + 800 个随机圆形，远超 50KB，但可压缩到达标
        const largeJpg = makeCanvas(2000, 1500, (ctx, w, h) => {
            const g = ctx.createLinearGradient(0, 0, w, h);
            g.addColorStop(0, '#0ea5e9');
            g.addColorStop(1, '#f59e0b');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
            for (let i = 0; i < 800; i++) {
                ctx.fillStyle = `hsl(${Math.floor(rand() * 360)}, 70%, 60%)`;
                ctx.beginPath();
                ctx.arc(rand() * w, rand() * h, 10 + rand() * 80, 0, Math.PI * 2);
                ctx.fill();
            }
        });

        // 大 PNG：1600x1200 + 2000 个随机色块，远超 50KB
        const largePng = makeCanvas(1600, 1200, (ctx, w, h) => {
            ctx.fillStyle = '#111827';
            ctx.fillRect(0, 0, w, h);
            for (let i = 0; i < 2000; i++) {
                ctx.fillStyle = `hsl(${Math.floor(rand() * 360)}, 80%, 55%)`;
                ctx.fillRect(rand() * w, rand() * h, 5 + rand() * 60, 5 + rand() * 60);
            }
        });

        return {
            'small.jpg': smallJpg.toDataURL('image/jpeg', 0.7),
            'small.png': smallPng.toDataURL('image/png'),
            'large.jpg': largeJpg.toDataURL('image/jpeg', 0.92),
            'large.png': largePng.toDataURL('image/png'),
        };
    });

    const sizes = {};
    for (const [name, dataUrl] of Object.entries(images)) {
        const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
        fs.writeFileSync(path.join(FIXTURES_DIR, name), buf);
        sizes[name] = buf.length;
    }

    // 伪造的 JPG：MIME 类型能通过校验，但解码必然失败。
    // 注意必须大于 50KB：小于 50KB 的文件会走“原样通过”分支，不会触发解码。
    fs.writeFileSync(
        path.join(FIXTURES_DIR, 'fake.jpg'),
        Buffer.from('this is not a real jpeg file, just fake bytes. '.repeat(2000))
    );
    // 合法的 1x1 GIF，用于类型拒绝测试
    fs.writeFileSync(
        path.join(FIXTURES_DIR, 'animation.gif'),
        Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')
    );
    // 纯文本文件
    fs.writeFileSync(path.join(FIXTURES_DIR, 'notes.txt'), Buffer.from('plain text file'));

    await browser.close();

    // 生成结果自检，避免 fixture 尺寸漂移导致测试失真
    const assert = (cond, msg) => {
        if (!cond) throw new Error(`[fixtures] ${msg}`);
    };
    assert(sizes['small.jpg'] < 50 * KB, `small.jpg 应小于 50KB，实际 ${sizes['small.jpg']}`);
    assert(sizes['small.png'] < 50 * KB, `small.png 应小于 50KB，实际 ${sizes['small.png']}`);
    assert(sizes['large.jpg'] > 50 * KB, `large.jpg 应大于 50KB，实际 ${sizes['large.jpg']}`);
    assert(sizes['large.png'] > 50 * KB, `large.png 应大于 50KB，实际 ${sizes['large.png']}`);

    console.log('[fixtures] 测试图片已生成:', sizes);
}
