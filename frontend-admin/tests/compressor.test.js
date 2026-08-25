// tests/compressor.test.js
// 图片压缩工具的集成测试：加载真实 index.html + script.js，
// 覆盖不同格式/大小、压缩/预览/下载，以及失败、非法、无法达标、重复上传、重置等边界。
import { describe, it, expect, beforeEach } from 'vitest';
import {
  loadApp,
  createFile,
  els,
  uploadViaInput,
  uploadViaDrop,
  clickReupload,
  waitFor,
  MAX_FILE_SIZE,
} from './harness.js';

const KB = 1024;

// 结果区渲染完成的标志：结果区可见且压缩后尺寸文本已更新
async function waitForResult() {
  await waitFor(() => !els().resultArea.classList.contains('hidden'));
  await waitFor(() => els().compressedSize.textContent !== '0 KB');
}

function parseSizeToBytes(text) {
  const [num, unit] = text.split(' ');
  const v = parseFloat(num);
  return unit === 'MB' ? v * KB * KB : unit === 'KB' ? v * KB : v;
}

describe('智能图片压缩工具', () => {
  beforeEach(() => {
    loadApp();
  });

  describe('不同格式与大小的正常压缩流程', () => {
    it('大尺寸 JPEG 上传后应被压缩到 50KB 以下，并展示预览与下载', async () => {
      uploadViaInput(createFile({ type: 'image/jpeg', size: 400 * KB, width: 1200, height: 900 }));
      await waitForResult();

      const e = els();
      // 上传区隐藏、结果区显示
      expect(e.dropZone.classList.contains('hidden')).toBe(true);
      expect(e.resultArea.classList.contains('hidden')).toBe(false);
      // 原始信息
      expect(e.originalSize.textContent).toBe('400 KB');
      await waitFor(() => e.originalInfo.textContent === '1200 x 900 px');
      // 压缩后达标
      const compressedBytes = parseSizeToBytes(e.compressedSize.textContent);
      expect(compressedBytes).toBeLessThanOrEqual(MAX_FILE_SIZE);
      expect(e.compressedSize.style.color).toBe('rgb(16, 185, 129)'); // green
      // 预览与下载
      expect(e.compressedImg.src).toBeTruthy();
      expect(e.downloadBtn.getAttribute('href')).toBeTruthy();
      expect(e.downloadBtn.getAttribute('download')).toBe('compressed.jpg');
      // 压缩率为负值（体积下降）
      expect(e.compressionRate.textContent).toMatch(/^-\d/);
    });

    it('大尺寸 PNG 上传后同样应被压缩到 50KB 以下', async () => {
      uploadViaInput(createFile({ type: 'image/png', size: 500 * KB, width: 1000, height: 1000, name: 'a.png' }));
      await waitForResult();

      const compressedBytes = parseSizeToBytes(els().compressedSize.textContent);
      expect(compressedBytes).toBeLessThanOrEqual(MAX_FILE_SIZE);
    });

    it('小于 50KB 的图片应原样保留，不做压缩，压缩率显示 0%', async () => {
      uploadViaInput(createFile({ type: 'image/jpeg', size: 20 * KB, width: 300, height: 200 }));
      await waitForResult();

      const e = els();
      expect(e.originalSize.textContent).toBe('20 KB');
      // 未压缩：体积等于原图
      expect(parseSizeToBytes(e.compressedSize.textContent)).toBe(20 * KB);
      expect(e.compressionRate.textContent).toBe('0%');
      expect(e.compressedSize.style.color).toBe('rgb(16, 185, 129)'); // green，达标
    });

    it('通过拖拽上传也应正常压缩', async () => {
      uploadViaDrop(createFile({ type: 'image/jpeg', size: 300 * KB, width: 800, height: 600 }));
      await waitForResult();

      expect(parseSizeToBytes(els().compressedSize.textContent)).toBeLessThanOrEqual(MAX_FILE_SIZE);
    });
  });

  describe('图片不合法', () => {
    it('不支持的格式（GIF）应提示错误且不进入处理流程', async () => {
      uploadViaInput(createFile({ type: 'image/gif', size: 100 * KB }));

      const e = els();
      await waitFor(() => !e.errorToast.classList.contains('hidden'));
      expect(e.errorToast.textContent).toContain('JPG 或 PNG');
      // 不应显示加载或结果
      expect(e.loading.classList.contains('hidden')).toBe(true);
      expect(e.resultArea.classList.contains('hidden')).toBe(true);
      expect(e.dropZone.classList.contains('hidden')).toBe(false);
    });

    it('声称是 JPEG 但内容损坏无法解码，应提示处理失败并重置界面', async () => {
      uploadViaInput(createFile({ type: 'image/jpeg', size: 300 * KB, corrupt: true }));

      const e = els();
      await waitFor(() => e.errorToast.textContent.includes('图片处理失败'));
      // 处理失败后回到初始态
      await waitFor(() => e.dropZone.classList.contains('hidden') === false);
      expect(e.resultArea.classList.contains('hidden')).toBe(true);
      expect(e.loading.classList.contains('hidden')).toBe(true);
    });

    it('空文件（无 file）不应抛错也不应改变界面', async () => {
      expect(() => uploadViaDrop(null)).not.toThrow();
      const e = els();
      expect(e.resultArea.classList.contains('hidden')).toBe(true);
      expect(e.dropZone.classList.contains('hidden')).toBe(false);
    });
  });

  describe('压缩失败', () => {
    it('FileReader 读取失败时应捕获并提示处理失败', async () => {
      uploadViaInput(createFile({ type: 'image/jpeg', size: 300 * KB, readError: true }));

      const e = els();
      await waitFor(() => e.errorToast.textContent.includes('图片处理失败'));
      expect(e.loading.classList.contains('hidden')).toBe(true);
      expect(e.resultArea.classList.contains('hidden')).toBe(true);
    });
  });

  describe('目标大小无法达到', () => {
    it('极难压缩的图片即便降质并缩放仍超 50KB，应标红并给出提示', async () => {
      uploadViaInput(
        createFile({ type: 'image/jpeg', size: 800 * KB, width: 1000, height: 800, hardToCompress: true })
      );
      await waitForResult();

      const e = els();
      const compressedBytes = parseSizeToBytes(e.compressedSize.textContent);
      expect(compressedBytes).toBeGreaterThan(MAX_FILE_SIZE); // 未达标
      expect(e.compressedSize.style.color).toBe('rgb(239, 68, 68)'); // red
      await waitFor(() => e.errorToast.textContent.includes('未能小于50KB'));
      // 尽管未达标，仍应提供预览与下载
      expect(e.compressedImg.src).toBeTruthy();
      expect(e.downloadBtn.getAttribute('href')).toBeTruthy();
    });
  });

  describe('重复上传', () => {
    it('连续上传两张不同图片，第二张的结果应覆盖第一张', async () => {
      uploadViaInput(createFile({ type: 'image/jpeg', size: 400 * KB, width: 1200, height: 900 }));
      await waitForResult();
      expect(els().originalSize.textContent).toBe('400 KB');

      // 第二张：不同大小/尺寸
      uploadViaInput(createFile({ type: 'image/png', size: 600 * KB, width: 1600, height: 1200, name: 'b.png' }));
      await waitFor(() => els().originalSize.textContent === '600 KB');
      await waitForResult();

      const e = els();
      expect(e.originalSize.textContent).toBe('600 KB');
      await waitFor(() => e.originalInfo.textContent === '1600 x 1200 px');
      expect(parseSizeToBytes(e.compressedSize.textContent)).toBeLessThanOrEqual(MAX_FILE_SIZE);
    });

    it('失败上传后再上传合法图片，应能正常恢复并压缩', async () => {
      // 先来一张损坏图片
      uploadViaInput(createFile({ type: 'image/jpeg', size: 300 * KB, corrupt: true }));
      await waitFor(() => els().errorToast.textContent.includes('图片处理失败'));

      // 再上传正常图片
      uploadViaInput(createFile({ type: 'image/jpeg', size: 300 * KB, width: 800, height: 600 }));
      await waitForResult();
      expect(parseSizeToBytes(els().compressedSize.textContent)).toBeLessThanOrEqual(MAX_FILE_SIZE);
    });
  });

  describe('重置', () => {
    it('点击“重新上传”应清空结果并回到上传态', async () => {
      uploadViaInput(createFile({ type: 'image/jpeg', size: 400 * KB, width: 1200, height: 900 }));
      await waitForResult();

      clickReupload();

      const e = els();
      expect(e.resultArea.classList.contains('hidden')).toBe(true);
      expect(e.dropZone.classList.contains('hidden')).toBe(false);
      expect(e.errorToast.classList.contains('hidden')).toBe(true);
      expect(e.originalImg.getAttribute('src')).toBe('');
      expect(e.compressedImg.getAttribute('src')).toBe('');
      expect(e.fileInput.value).toBe('');
    });

    it('重置后可再次上传并得到正确结果', async () => {
      uploadViaInput(createFile({ type: 'image/jpeg', size: 400 * KB, width: 1200, height: 900 }));
      await waitForResult();
      clickReupload();

      uploadViaInput(createFile({ type: 'image/jpeg', size: 250 * KB, width: 900, height: 700 }));
      await waitForResult();
      expect(parseSizeToBytes(els().compressedSize.textContent)).toBeLessThanOrEqual(MAX_FILE_SIZE);
    });
  });
});
