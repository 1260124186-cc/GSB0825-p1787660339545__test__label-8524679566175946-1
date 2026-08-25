let mockCanvasBlobSize = 30 * 1024;
let mockImageWidth = 800;
let mockImageHeight = 600;
let shouldImageLoadFail = false;
let shouldFileReaderFail = false;

export function setMockCanvasBlobSize(bytes) {
  mockCanvasBlobSize = bytes;
}

export function setMockImageDimensions(width, height) {
  mockImageWidth = width;
  mockImageHeight = height;
}

export function setImageLoadFail(shouldFail) {
  shouldImageLoadFail = shouldFail;
}

export function setFileReaderFail(shouldFail) {
  shouldFileReaderFail = shouldFail;
}

export function resetAllMocks() {
  mockCanvasBlobSize = 30 * 1024;
  mockImageWidth = 800;
  mockImageHeight = 600;
  shouldImageLoadFail = false;
  shouldFileReaderFail = false;
}

let originalImage;
let originalFileReader;
let originalCreateObjectURL;
let originalRevokeObjectURL;
let originalCanvasGetContext;
let originalCanvasToBlob;

export function setupBrowserMocks() {
  const mockDrawImage = vi.fn();
  const mockGetContext = vi.fn(() => ({
    drawImage: mockDrawImage,
  }));

  const mockToBlob = vi.fn(function(callback, type, quality) {
    const blob = new Blob(['mock-compressed-image-data'], { type: 'image/jpeg' });
    Object.defineProperty(blob, 'size', { value: mockCanvasBlobSize });
    setTimeout(() => callback(blob), 0);
  });

  originalCanvasGetContext = HTMLCanvasElement.prototype.getContext;
  originalCanvasToBlob = HTMLCanvasElement.prototype.toBlob;
  HTMLCanvasElement.prototype.getContext = mockGetContext;
  HTMLCanvasElement.prototype.toBlob = mockToBlob;

  let objectUrlCounter = 0;
  const createdObjectUrls = [];
  const revokedObjectUrls = [];

  const mockCreateObjectURL = vi.fn((obj) => {
    const url = `blob:mock-url-${objectUrlCounter++}`;
    createdObjectUrls.push({ url, obj });
    return url;
  });

  const mockRevokeObjectURL = vi.fn((url) => {
    revokedObjectUrls.push(url);
  });

  originalCreateObjectURL = URL.createObjectURL;
  originalRevokeObjectURL = URL.revokeObjectURL;
  URL.createObjectURL = mockCreateObjectURL;
  URL.revokeObjectURL = mockRevokeObjectURL;

  function MockImage() {
    this.width = mockImageWidth;
    this.height = mockImageHeight;
    this.onload = null;
    this.onerror = null;
    this.src = '';
    const self = this;
    setTimeout(() => {
      if (shouldImageLoadFail) {
        if (self.onerror) self.onerror(new Error('Image load failed'));
      } else {
        if (self.onload) self.onload();
      }
    }, 0);
  }

  originalImage = window.Image;
  window.Image = MockImage;
  global.Image = MockImage;

  function MockFileReader() {
    this.onload = null;
    this.onerror = null;
    this.result = 'data:image/jpeg;base64,mockdata';
    const self = this;
    this.readAsDataURL = vi.fn((file) => {
      setTimeout(() => {
        if (shouldFileReaderFail) {
          if (self.onerror) self.onerror(new Error('FileReader error'));
        } else {
          if (self.onload) self.onload({ target: { result: self.result } });
        }
      }, 0);
    });
  }

  originalFileReader = window.FileReader;
  window.FileReader = MockFileReader;
  global.FileReader = MockFileReader;

  return {
    mockDrawImage,
    mockGetContext,
    mockToBlob,
    mockCreateObjectURL,
    mockRevokeObjectURL,
    createdObjectUrls,
    revokedObjectUrls,
  };
}

export function restoreBrowserMocks() {
  if (originalImage) {
    window.Image = originalImage;
    global.Image = originalImage;
  }
  if (originalFileReader) {
    window.FileReader = originalFileReader;
    global.FileReader = originalFileReader;
  }
  if (originalCreateObjectURL) {
    URL.createObjectURL = originalCreateObjectURL;
  }
  if (originalRevokeObjectURL) {
    URL.revokeObjectURL = originalRevokeObjectURL;
  }
  if (originalCanvasGetContext) {
    HTMLCanvasElement.prototype.getContext = originalCanvasGetContext;
  }
  if (originalCanvasToBlob) {
    HTMLCanvasElement.prototype.toBlob = originalCanvasToBlob;
  }
}

export function createMockFile(options = {}) {
  const {
    name = 'test-image.jpg',
    type = 'image/jpeg',
    size = 100 * 1024,
  } = options;

  const file = new File(['mock-image-content'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

export function createMockPngFile(size = 200 * 1024) {
  return createMockFile({
    name: 'test-image.png',
    type: 'image/png',
    size,
  });
}

export function createMockJpegFile(size = 200 * 1024) {
  return createMockFile({
    name: 'test-image.jpg',
    type: 'image/jpeg',
    size,
  });
}

export function createSmallImageFile(size = 30 * 1024) {
  return createMockFile({
    name: 'small-image.jpg',
    type: 'image/jpeg',
    size,
  });
}

export function createInvalidTypeFile() {
  return createMockFile({
    name: 'document.pdf',
    type: 'application/pdf',
    size: 100 * 1024,
  });
}

export function createGifFile() {
  return createMockFile({
    name: 'animated.gif',
    type: 'image/gif',
    size: 500 * 1024,
  });
}

export async function flushPromises(ms = 50) {
  await new Promise(resolve => setTimeout(resolve, ms));
}

export function isHidden(element) {
  return element.classList.contains('hidden');
}

export function isVisible(element) {
  return !element.classList.contains('hidden');
}
