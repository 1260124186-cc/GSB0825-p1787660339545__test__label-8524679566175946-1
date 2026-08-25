import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  handleFile,
  resetUI,
  showError,
  hideError,
  showLoading,
  elements,
  cacheElements,
  init,
} from '../src/script.js';
import {
  setupBrowserMocks,
  restoreBrowserMocks,
  resetAllMocks,
  setMockCanvasBlobSize,
  setImageLoadFail,
  setFileReaderFail,
  createMockJpegFile,
  createMockPngFile,
  createSmallImageFile,
  createInvalidTypeFile,
  flushPromises,
  isHidden,
  isVisible,
} from './helpers/test-utils.js';

describe('边界情况与错误处理', () => {
  let mocks;

  beforeEach(() => {
    resetAllMocks();
    cacheElements();
    mocks = setupBrowserMocks();
  });

  afterEach(() => {
    restoreBrowserMocks();
  });

  describe('重置功能', () => {
    it('resetUI 应显示上传区，隐藏结果区和错误提示', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockJpegFile(200 * 1024);
      await handleFile(file);
      await flushPromises();

      expect(isVisible(elements.resultArea)).toBe(true);

      resetUI();

      expect(isVisible(elements.dropZone)).toBe(true);
      expect(isHidden(elements.resultArea)).toBe(true);
      expect(isHidden(elements.errorToast)).toBe(true);
    });

    it('resetUI 应清空文件输入框的值', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockJpegFile(200 * 1024);

      await handleFile(file);
      await flushPromises();

      resetUI();

      expect(elements.fileInput.value).toBe('');
    });

    it('resetUI 应清空图片 src', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockJpegFile(200 * 1024);
      await handleFile(file);
      await flushPromises();

      expect(elements.originalImg.src).toContain('blob:');
      expect(elements.compressedImg.src).toContain('blob:');

      resetUI();

      expect(elements.originalImg.getAttribute('src')).toBe('');
      expect(elements.compressedImg.getAttribute('src')).toBe('');
    });

    it('resetUI 应释放 ObjectURL 防止内存泄漏', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockJpegFile(200 * 1024);
      await handleFile(file);
      await flushPromises();

      const revokeSpy = mocks.mockRevokeObjectURL;
      resetUI();

      expect(revokeSpy).toHaveBeenCalled();
    });

    it('点击重新上传按钮应触发 resetUI', async () => {
      init();
      setMockCanvasBlobSize(30 * 1024);
      const file = createMockJpegFile(200 * 1024);
      await handleFile(file);
      await flushPromises();

      expect(isVisible(elements.resultArea)).toBe(true);

      elements.reUploadBtn.click();

      expect(isVisible(elements.dropZone)).toBe(true);
      expect(isHidden(elements.resultArea)).toBe(true);
    });
  });

  describe('重复上传', () => {
    it('连续上传两张不同图片应正常处理', async () => {
      setMockCanvasBlobSize(30 * 1024);
      const file1 = createMockJpegFile(200 * 1024);
      await handleFile(file1);
      await flushPromises();

      expect(elements.originalSize.textContent).toBe('200 KB');

      setMockCanvasBlobSize(25 * 1024);
      const file2 = createMockPngFile(350 * 1024);
      await handleFile(file2);
      await flushPromises();

      expect(elements.originalSize.textContent).toBe('350 KB');
      expect(elements.compressedSize.textContent).toBe('25 KB');
    });

    it('上传失败后重新上传应能正常工作', async () => {
      setImageLoadFail(true);
      const badFile = createMockJpegFile(200 * 1024);
      await handleFile(badFile);
      await flushPromises(100);

      expect(isHidden(elements.errorToast)).toBe(false);

      setImageLoadFail(false);
      setMockCanvasBlobSize(30 * 1024);
      const goodFile = createMockJpegFile(150 * 1024);
      await handleFile(goodFile);
      await flushPromises(100);

      expect(isVisible(elements.resultArea)).toBe(true);
    });

    it('类型错误后重新上传合法图片应正常工作', async () => {
      const invalidFile = createInvalidTypeFile();
      await handleFile(invalidFile);
      await flushPromises();

      expect(isVisible(elements.errorToast)).toBe(true);

      setMockCanvasBlobSize(30 * 1024);
      const validFile = createMockJpegFile(150 * 1024);
      await handleFile(validFile);
      await flushPromises();

      expect(isVisible(elements.resultArea)).toBe(true);
    });
  });

  describe('压缩失败处理', () => {
    it('图片加载失败时应显示错误提示并重置UI', async () => {
      setImageLoadFail(true);
      const file = createMockJpegFile(200 * 1024);

      await handleFile(file);
      await flushPromises(100);

      expect(isVisible(elements.errorToast)).toBe(true);
      expect(elements.errorToast.textContent).toContain('图片处理失败');
      expect(isVisible(elements.dropZone)).toBe(true);
      expect(isHidden(elements.resultArea)).toBe(true);
    });

    it('FileReader 失败时应显示错误提示', async () => {
      setFileReaderFail(true);
      const file = createMockJpegFile(200 * 1024);

      await handleFile(file);
      await flushPromises(100);

      expect(isVisible(elements.errorToast)).toBe(true);
    });
  });

  describe('错误提示', () => {
    it('showError 应显示错误消息', () => {
      showError('测试错误消息');

      expect(isVisible(elements.errorToast)).toBe(true);
      expect(elements.errorToast.textContent).toBe('测试错误消息');
    });

    it('hideError 应隐藏错误消息', () => {
      showError('测试错误');
      expect(isVisible(elements.errorToast)).toBe(true);

      hideError();
      expect(isHidden(elements.errorToast)).toBe(true);
    });

    it('新的成功上传应隐藏之前的错误提示', async () => {
      showError('之前的错误');
      expect(isVisible(elements.errorToast)).toBe(true);

      setMockCanvasBlobSize(30 * 1024);
      const file = createMockJpegFile(150 * 1024);
      await handleFile(file);
      await flushPromises();

      expect(isHidden(elements.errorToast)).toBe(true);
    });
  });

  describe('Loading 状态', () => {
    it('showLoading(true) 应显示 loading 并隐藏其他区域', () => {
      showLoading(true);

      expect(isVisible(elements.loading)).toBe(true);
      expect(isHidden(elements.dropZone)).toBe(true);
      expect(isHidden(elements.resultArea)).toBe(true);
    });

    it('showLoading(false) 应隐藏 loading', () => {
      showLoading(true);
      expect(isVisible(elements.loading)).toBe(true);

      showLoading(false);
      expect(isHidden(elements.loading)).toBe(true);
    });
  });

  describe('各种文件大小组合', () => {
    it('应处理 1KB 的极小图片', async () => {
      const file = createSmallImageFile(1024);
      await handleFile(file);
      await flushPromises();

      expect(isVisible(elements.resultArea)).toBe(true);
      expect(elements.originalSize.textContent).toBe('1 KB');
    });

    it('应处理 1MB 的大图片', async () => {
      setMockCanvasBlobSize(45 * 1024);
      const file = createMockJpegFile(1024 * 1024);
      await handleFile(file);
      await flushPromises();

      expect(isVisible(elements.resultArea)).toBe(true);
      expect(elements.originalSize.textContent).toBe('1 MB');
    });

    it('应处理 10MB 的超大图片', async () => {
      setMockCanvasBlobSize(48 * 1024);
      const file = createMockJpegFile(10 * 1024 * 1024);
      await handleFile(file);
      await flushPromises();

      expect(isVisible(elements.resultArea)).toBe(true);
      expect(elements.originalSize.textContent).toBe('10 MB');
    });
  });

  describe('小图片直接使用场景', () => {
    it('49KB 的图片应直接使用，不调用 canvas 压缩', async () => {
      const file = createSmallImageFile(49 * 1024);
      await handleFile(file);
      await flushPromises();

      expect(mocks.mockToBlob).not.toHaveBeenCalled();
      expect(isVisible(elements.resultArea)).toBe(true);
    });

    it('小图片的压缩率应显示 0%', async () => {
      const file = createSmallImageFile(40 * 1024);
      await handleFile(file);
      await flushPromises();

      expect(elements.compressionRate.textContent).toBe('0%');
    });
  });
});
