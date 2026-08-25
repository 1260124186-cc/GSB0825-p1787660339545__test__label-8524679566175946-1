import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  handleFile,
  elements,
  ALLOWED_TYPES,
  cacheElements,
  init,
} from '../src/script.js';
import {
  setupBrowserMocks,
  restoreBrowserMocks,
  resetAllMocks,
  createMockJpegFile,
  createMockPngFile,
  createInvalidTypeFile,
  createGifFile,
  flushPromises,
  isHidden,
} from './helpers/test-utils.js';

describe('文件上传与验证', () => {
  let mocks;

  beforeEach(() => {
    resetAllMocks();
    cacheElements();
    mocks = setupBrowserMocks();
  });

  afterEach(() => {
    restoreBrowserMocks();
  });

  describe('文件类型验证', () => {
    it('应该接受 JPEG 格式图片', async () => {
      const file = createMockJpegFile(100 * 1024);
      await handleFile(file);
      await flushPromises();

      expect(isHidden(elements.errorToast)).toBe(true);
      expect(isHidden(elements.resultArea)).toBe(false);
    });

    it('应该接受 JPG 格式图片', async () => {
      const file = new File(['content'], 'photo.jpg', { type: 'image/jpg' });
      Object.defineProperty(file, 'size', { value: 100 * 1024 });
      await handleFile(file);
      await flushPromises();

      expect(isHidden(elements.errorToast)).toBe(true);
      expect(isHidden(elements.resultArea)).toBe(false);
    });

    it('应该接受 PNG 格式图片', async () => {
      const file = createMockPngFile(200 * 1024);
      await handleFile(file);
      await flushPromises();

      expect(isHidden(elements.errorToast)).toBe(true);
      expect(isHidden(elements.resultArea)).toBe(false);
    });

    it('应该拒绝 PDF 文件', async () => {
      const file = createInvalidTypeFile();
      await handleFile(file);
      await flushPromises();

      expect(isHidden(elements.errorToast)).toBe(false);
      expect(elements.errorToast.textContent).toContain('JPG 或 PNG');
    });

    it('应该拒绝 GIF 文件', async () => {
      const file = createGifFile();
      await handleFile(file);
      await flushPromises();

      expect(isHidden(elements.errorToast)).toBe(false);
      expect(elements.errorToast.textContent).toContain('JPG 或 PNG');
    });

    it('应该拒绝无类型文件', async () => {
      const file = new File(['content'], 'unknown', { type: '' });
      Object.defineProperty(file, 'size', { value: 100 * 1024 });
      await handleFile(file);
      await flushPromises();

      expect(isHidden(elements.errorToast)).toBe(false);
    });

    it('ALLOWED_TYPES 常量应包含正确的类型', () => {
      expect(ALLOWED_TYPES).toContain('image/jpeg');
      expect(ALLOWED_TYPES).toContain('image/jpg');
      expect(ALLOWED_TYPES).toContain('image/png');
      expect(ALLOWED_TYPES).toHaveLength(3);
    });
  });

  describe('空文件和边界情况', () => {
    it('传入 null 时应安全返回，不抛出错误', async () => {
      await expect(handleFile(null)).resolves.not.toThrow();
      expect(isHidden(elements.errorToast)).toBe(true);
    });

    it('传入 undefined 时应安全返回', async () => {
      await expect(handleFile(undefined)).resolves.not.toThrow();
    });
  });

  describe('拖拽上传', () => {
    beforeEach(() => {
      init();
    });

    it('拖拽区域 dragover 事件应添加 drag-over 类', () => {
      const dropZone = elements.dropZone;
      const event = new Event('dragover', { cancelable: true });
      Object.defineProperty(event, 'preventDefault', { value: vi.fn() });
      dropZone.dispatchEvent(event);

      expect(dropZone.classList.contains('drag-over')).toBe(true);
    });

    it('拖拽区域 dragleave 事件应移除 drag-over 类', () => {
      const dropZone = elements.dropZone;
      dropZone.classList.add('drag-over');

      const event = new Event('dragleave');
      dropZone.dispatchEvent(event);

      expect(dropZone.classList.contains('drag-over')).toBe(false);
    });
  });

  describe('点击上传', () => {
    beforeEach(() => {
      init();
    });

    it('点击上传区域应触发文件输入框点击', () => {
      const fileInput = elements.fileInput;
      const clickSpy = vi.spyOn(fileInput, 'click');

      elements.dropZone.click();

      expect(clickSpy).toHaveBeenCalled();
    });
  });
});
