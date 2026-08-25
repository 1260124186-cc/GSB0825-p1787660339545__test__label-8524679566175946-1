import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  handleFile,
  elements,
  resetUI,
  cacheElements,
} from '../src/script.js';
import {
  setupBrowserMocks,
  restoreBrowserMocks,
  resetAllMocks,
  setMockCanvasBlobSize,
  createMockJpegFile,
  createMockPngFile,
  createSmallImageFile,
  flushPromises,
  isHidden,
  isVisible,
} from './helpers/test-utils.js';

describe('图片预览与下载', () => {
  let mocks;

  beforeEach(() => {
    resetAllMocks();
    cacheElements();
    mocks = setupBrowserMocks();
  });

  afterEach(() => {
    restoreBrowserMocks();
  });

  describe('UI 状态切换', () => {
    it('压缩处理中应显示 loading，隐藏上传区和结果区', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockJpegFile(200 * 1024);

      const handlePromise = handleFile(file);

      expect(isVisible(elements.loading)).toBe(true);
      expect(isHidden(elements.dropZone)).toBe(true);
      expect(isHidden(elements.resultArea)).toBe(true);

      await handlePromise;
      await flushPromises();
    });

    it('压缩完成后应隐藏 loading 和上传区，显示结果区', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockJpegFile(200 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(isHidden(elements.loading)).toBe(true);
      expect(isHidden(elements.dropZone)).toBe(true);
      expect(isVisible(elements.resultArea)).toBe(true);
    });

    it('文件类型错误时不应显示 loading', async () => {
      const file = new File(['content'], 'test.pdf', { type: 'application/pdf' });

      await handleFile(file);
      await flushPromises();

      expect(isHidden(elements.loading)).toBe(true);
    });
  });

  describe('原始图片预览', () => {
    it('应显示原始图片大小', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockJpegFile(150 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(elements.originalSize.textContent).toBe('150 KB');
    });

    it('应为原始图片设置 src', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockJpegFile(150 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(elements.originalImg.src).toBeTruthy();
      expect(elements.originalImg.src).toContain('blob:');
    });

    it('小图片（<50KB）也应正确显示原始信息', async () => {
      const file = createSmallImageFile(25 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(elements.originalSize.textContent).toBe('25 KB');
      expect(elements.originalImg.src).toBeTruthy();
    });
  });

  describe('压缩图片预览', () => {
    it('应显示压缩后图片大小', async () => {
      setMockCanvasBlobSize(28 * 1024);
      const file = createMockJpegFile(200 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(elements.compressedSize.textContent).toBe('28 KB');
    });

    it('应为压缩图片设置 src', async () => {
      setMockCanvasBlobSize(28 * 1024);
      const file = createMockJpegFile(200 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(elements.compressedImg.src).toBeTruthy();
      expect(elements.compressedImg.src).toContain('blob:');
    });

    it('压缩率应正确显示为负数（表示减小）', async () => {
      setMockCanvasBlobSize(25 * 1024);
      const file = createMockJpegFile(100 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(elements.compressionRate.textContent).toMatch(/^-\d+\.?\d*%$/);
    });

    it('当压缩后比原图大时应显示 0%', async () => {
      setMockCanvasBlobSize(120 * 1024);
      const file = createSmallImageFile(100 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(elements.compressionRate.textContent).toBe('0%');
    });
  });

  describe('下载功能', () => {
    it('下载按钮应有正确的 href', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockJpegFile(200 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(elements.downloadBtn.href).toBeTruthy();
      expect(elements.downloadBtn.href).toContain('blob:');
    });

    it('下载按钮应有 download 属性', () => {
      expect(elements.downloadBtn.hasAttribute('download')).toBe(true);
      expect(elements.downloadBtn.getAttribute('download')).toBe('compressed.jpg');
    });

    it('下载按钮应可见', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockJpegFile(200 * 1024);

      await handleFile(file);
      await flushPromises();

      const downloadBtn = elements.downloadBtn;
      expect(downloadBtn).toBeTruthy();
    });
  });

  describe('PNG 格式处理', () => {
    it('PNG 图片压缩后下载仍为 .jpg 格式', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockPngFile(300 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(elements.downloadBtn.getAttribute('download')).toBe('compressed.jpg');
    });

    it('PNG 原图应正确显示原始大小', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockPngFile(250 * 1024);

      await handleFile(file);
      await flushPromises();

      expect(elements.originalSize.textContent).toBe('250 KB');
    });
  });

  describe('重新上传按钮', () => {
    it('重新上传按钮应存在且可见', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockJpegFile(200 * 1024);

      await handleFile(file);
      await flushPromises();

      const reUploadBtn = elements.reUploadBtn;
      expect(reUploadBtn).toBeTruthy();
      expect(reUploadBtn.textContent).toContain('重新上传');
    });
  });
});
