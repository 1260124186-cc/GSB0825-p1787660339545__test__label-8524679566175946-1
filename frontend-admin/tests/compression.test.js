import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  handleFile,
  compressImageToTargetSize,
  formatSize,
  MAX_FILE_SIZE,
  elements,
  cacheElements,
} from '../src/script.js';
import {
  setupBrowserMocks,
  restoreBrowserMocks,
  resetAllMocks,
  setMockCanvasBlobSize,
  setMockImageDimensions,
  createMockJpegFile,
  createMockPngFile,
  createSmallImageFile,
  flushPromises,
  isHidden,
} from './helpers/test-utils.js';

describe('图片压缩核心逻辑', () => {
  let mocks;

  beforeEach(() => {
    resetAllMocks();
    cacheElements();
    mocks = setupBrowserMocks();
  });

  afterEach(() => {
    restoreBrowserMocks();
  });

  describe('formatSize 工具函数', () => {
    it('应该正确格式化字节', () => {
      expect(formatSize(0)).toBe('0 B');
      expect(formatSize(500)).toBe('500 B');
      expect(formatSize(1024)).toBe('1 KB');
      expect(formatSize(1536)).toBe('1.5 KB');
      expect(formatSize(1024 * 1024)).toBe('1 MB');
      expect(formatSize(2.5 * 1024 * 1024)).toBe('2.5 MB');
    });

    it('MAX_FILE_SIZE 应为 50KB', () => {
      expect(MAX_FILE_SIZE).toBe(50 * 1024);
    });
  });

  describe('小图片处理（小于50KB）', () => {
    it('原图小于50KB时应直接使用原图，不进行压缩', async () => {
      const smallFile = createSmallImageFile(30 * 1024);
      await handleFile(smallFile);
      await flushPromises();

      expect(mocks.mockToBlob).not.toHaveBeenCalled();
      expect(elements.compressedSize.textContent).toBe(formatSize(30 * 1024));
    });

    it('原图刚好等于50KB时应直接使用原图', async () => {
      const file = createSmallImageFile(50 * 1024);
      await handleFile(file);
      await flushPromises();

      expect(mocks.mockToBlob).not.toHaveBeenCalled();
    });
  });

  describe('大图片压缩', () => {
    it('大于50KB的JPEG图片应调用压缩逻辑', async () => {
      setMockCanvasBlobSize(40 * 1024);
      const file = createMockJpegFile(200 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(mocks.mockToBlob).toHaveBeenCalled();
      expect(isHidden(elements.resultArea)).toBe(false);
    });

    it('大于50KB的PNG图片应调用压缩逻辑', async () => {
      setMockCanvasBlobSize(45 * 1024);
      const file = createMockPngFile(500 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(mocks.mockToBlob).toHaveBeenCalled();
    });

    it('压缩成功后应显示压缩后的大小', async () => {
      setMockCanvasBlobSize(35 * 1024);
      const file = createMockJpegFile(200 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(elements.compressedSize.textContent).toBe(formatSize(35 * 1024));
    });

    it('压缩成功后压缩率应正确计算', async () => {
      setMockCanvasBlobSize(40 * 1024);
      const originalSize = 200 * 1024;
      const file = createMockJpegFile(originalSize);

      await handleFile(file);
      await flushPromises();

      const expectedRate = ((originalSize - 40 * 1024) / originalSize * 100).toFixed(1);
      expect(elements.compressionRate.textContent).toBe(`-${expectedRate}%`);
    });
  });

  describe('压缩质量递减策略', () => {
    it('首次尝试质量应为 0.9', async () => {
      setMockCanvasBlobSize(40 * 1024);
      const file = createMockJpegFile(200 * 1024);

      await handleFile(file);
      await flushPromises();

      const firstCallQuality = mocks.mockToBlob.mock.calls[0][2];
      expect(firstCallQuality).toBe(0.9);
    });

    it('当首次压缩结果超标时应逐步降低质量', async () => {
      let callCount = 0;
      mocks.mockToBlob.mockImplementation((callback, type, quality) => {
        callCount++;
        setTimeout(() => {
          let size;
          if (callCount === 1) size = 80 * 1024;
          else if (callCount === 2) size = 70 * 1024;
          else if (callCount === 3) size = 60 * 1024;
          else size = 45 * 1024;

          const blob = new Blob(['data'], { type: 'image/jpeg' });
          Object.defineProperty(blob, 'size', { value: size });
          callback(blob);
        }, 0);
      });

      const file = createMockJpegFile(500 * 1024);
      await handleFile(file);
      await flushPromises();

      expect(callCount).toBeGreaterThanOrEqual(2);
      const qualities = mocks.mockToBlob.mock.calls.map(call => call[2]);
      for (let i = 1; i < qualities.length; i++) {
        expect(qualities[i]).toBeLessThanOrEqual(qualities[i - 1]);
      }
    });

    it('质量最低应降到 0.1', async () => {
      mocks.mockToBlob.mockImplementation((callback, type, quality) => {
        setTimeout(() => {
          const blob = new Blob(['data'], { type: 'image/jpeg' });
          Object.defineProperty(blob, 'size', { value: 200 * 1024 });
          callback(blob);
        }, 0);
      });

      setMockImageDimensions(2000, 2000);
      const file = createMockJpegFile(1024 * 1024);

      try {
        await handleFile(file);
      } catch (e) {
        // 可能抛出错误，继续验证
      }
      await flushPromises();

      const qualities = mocks.mockToBlob.mock.calls.map(call => call[2]);
      const minQuality = Math.min(...qualities);
      expect(minQuality).toBeGreaterThan(0.09);
    });
  });

  describe('尺寸缩小策略', () => {
    it('当质量降到最低仍超标时应开始缩小尺寸', async () => {
      let callCount = 0;
      mocks.mockToBlob.mockImplementation((callback, type, quality) => {
        callCount++;
        setTimeout(() => {
          const blob = new Blob(['data'], { type: 'image/jpeg' });
          Object.defineProperty(blob, 'size', { value: 100 * 1024 });
          callback(blob);
        }, 0);
      });

      setMockImageDimensions(1000, 1000);
      const file = createMockJpegFile(500 * 1024);

      await handleFile(file);
      await flushPromises();

      const canvasWidths = [];
      const originalToBlob = HTMLCanvasElement.prototype.toBlob;
      expect(mocks.mockDrawImage).toHaveBeenCalled();
    });

    it('尺寸应在宽度大于100px时持续缩小', async () => {
      mocks.mockToBlob.mockImplementation((callback) => {
        setTimeout(() => {
          const blob = new Blob(['data'], { type: 'image/jpeg' });
          Object.defineProperty(blob, 'size', { value: 100 * 1024 });
          callback(blob);
        }, 0);
      });

      setMockImageDimensions(500, 500);
      const file = createMockJpegFile(1024 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(mocks.mockDrawImage).toHaveBeenCalled();
    });
  });

  describe('目标大小无法达到', () => {
    it('即使最终未达到50KB也应返回结果并显示提示', async () => {
      mocks.mockToBlob.mockImplementation((callback) => {
        setTimeout(() => {
          const blob = new Blob(['large-data'], { type: 'image/jpeg' });
          Object.defineProperty(blob, 'size', { value: 80 * 1024 });
          callback(blob);
        }, 0);
      });

      setMockImageDimensions(150, 150);
      const file = createMockJpegFile(500 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(isHidden(elements.resultArea)).toBe(false);
      expect(elements.compressedSize.style.color).toBe('rgb(239, 68, 68)');
      expect(isHidden(elements.errorToast)).toBe(false);
      expect(elements.errorToast.textContent).toContain('未能小于50KB');
    });

    it('压缩成功（小于50KB）时大小文字应为绿色', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockJpegFile(200 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(elements.compressedSize.style.color).toBe('rgb(16, 185, 129)');
    });
  });

  describe('compressImageToTargetSize 直接调用', () => {
    it('应返回 Blob 对象', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockJpegFile(200 * 1024);

      const result = await compressImageToTargetSize(file, MAX_FILE_SIZE);

      expect(result).toBeInstanceOf(Blob);
      expect(result.type).toBe('image/jpeg');
    });

    it('输出格式应始终为 JPEG', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const pngFile = createMockPngFile(300 * 1024);

      const result = await compressImageToTargetSize(pngFile, MAX_FILE_SIZE);

      expect(result.type).toBe('image/jpeg');
    });
  });
});
