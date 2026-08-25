// tests/harness.js
// 测试驱动器：在 jsdom 中加载真实的 index.html + script.js，
// 并对浏览器专有 API（Image / FileReader / URL / Canvas）做确定性 mock，
// 从而在不改动任何源码的前提下对压缩工具做集成测试。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { vi } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.resolve(__dirname, '../src');

const htmlSource = fs.readFileSync(path.join(SRC_DIR, 'index.html'), 'utf8');
const scriptSource = fs.readFileSync(path.join(SRC_DIR, 'script.js'), 'utf8');

// 从 index.html 中抽取 <body> 内部结构（去掉 <script> 引用，脚本我们手动执行）
function extractBodyInner(html) {
  const m = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  let inner = m ? m[1] : html;
  return inner.replace(/<script[\s\S]*?<\/script>/gi, '');
}
const BODY_INNER = extractBodyInner(htmlSource);

// url 字符串 -> 元数据 的全局映射，供 mock 的 Image 解析尺寸/是否损坏
const urlRegistry = new Map();
let urlSeq = 0;

// ---- 压缩体积模型 ----
// size = 面积 * quality * K
//   普通图片 K=0.5：仅靠降质即可收敛到 50KB 以下
//   hardToCompress K=2000：即便降到最低质量并缩到最小尺寸（宽>100）仍超标（模拟无法达标）
function computeBlobSize(width, height, quality, img) {
  const K = img && img.hardToCompress ? 2000 : 0.5;
  const area = Math.max(1, width) * Math.max(1, height);
  return Math.max(1, Math.round(area * quality * K));
}

function registerMeta(obj) {
  const url = `mockurl://${++urlSeq}`;
  urlRegistry.set(url, (obj && obj.__meta) || null);
  return url;
}

// ---- Mock 实现 ----
class MockImage {
  constructor() {
    this.onload = null;
    this.onerror = null;
    this.width = 0;
    this.height = 0;
    this._src = '';
  }
  set src(value) {
    this._src = value;
    Promise.resolve().then(() => {
      const meta = urlRegistry.get(value);
      if (!meta || meta.corrupt) {
        // 无法解析（图片损坏 / 非法内容）
        if (this.onerror) this.onerror(new Error('decode error'));
        return;
      }
      this.width = meta.width;
      this.height = meta.height;
      this.naturalWidth = meta.width;
      this.naturalHeight = meta.height;
      this.hardToCompress = !!meta.hardToCompress;
      if (this.onload) this.onload();
    });
  }
  get src() {
    return this._src;
  }
}

class MockFileReader {
  constructor() {
    this.onload = null;
    this.onerror = null;
    this.result = null;
  }
  readAsDataURL(file) {
    Promise.resolve().then(() => {
      if (file && file.__readError) {
        if (this.onerror) this.onerror(new Error('read error'));
        return;
      }
      const url = registerMeta(file);
      this.result = url;
      if (this.onload) this.onload({ target: { result: url } });
    });
  }
}

const mockURL = {
  createObjectURL: (obj) => registerMeta(obj),
  revokeObjectURL: (url) => urlRegistry.delete(url),
};

function installCanvasMock() {
  // jsdom 不实现 canvas，这里覆写原型方法产出确定性结果
  const proto = window.HTMLCanvasElement.prototype;
  proto.getContext = function () {
    const canvas = this;
    return {
      canvas,
      drawImage(img) {
        canvas.__lastImg = img; // 记录最近绘制的图片，供 toBlob 判断压缩难度
      },
    };
  };
  proto.toBlob = function (cb, type, quality) {
    const size = computeBlobSize(this.width, this.height, quality, this.__lastImg);
    const blob = {
      size,
      type: type || 'image/jpeg',
      __meta: { width: Math.round(this.width), height: Math.round(this.height) },
    };
    Promise.resolve().then(() => cb(blob));
  };
}

// 安装 / 重置所有 mock 与 DOM，然后执行真实的 script.js
export function loadApp() {
  urlRegistry.clear();
  urlSeq = 0;

  document.body.innerHTML = BODY_INNER;

  globalThis.Image = MockImage;
  window.Image = MockImage;
  globalThis.FileReader = MockFileReader;
  window.FileReader = MockFileReader;
  globalThis.URL = mockURL;
  window.URL = mockURL;

  installCanvasMock();

  // 包在 IIFE 中执行，避免多次 eval 时顶层 const 重复声明；
  // 内部的 document / Image / FileReader / URL 均解析到上面安装的全局 mock。
  // eslint-disable-next-line no-eval
  (0, eval)(`(function(){\n${scriptSource}\n})();`);
}

// 构造 mock 文件对象（源码只读取 file.type / file.size，并把 file 交给 FileReader/URL）
export function createFile(opts = {}) {
  const {
    type = 'image/jpeg',
    size = 300 * 1024,
    width = 1000,
    height = 800,
    corrupt = false,
    hardToCompress = false,
    readError = false,
    name = 'test.jpg',
  } = opts;
  return {
    type,
    size,
    name,
    __readError: readError,
    __meta: { width, height, corrupt, hardToCompress },
  };
}

export function els() {
  return {
    dropZone: document.getElementById('dropZone'),
    fileInput: document.getElementById('fileInput'),
    resultArea: document.getElementById('resultArea'),
    loading: document.getElementById('loading'),
    errorToast: document.getElementById('errorToast'),
    reUploadBtn: document.getElementById('reUploadBtn'),
    downloadBtn: document.getElementById('downloadBtn'),
    originalImg: document.getElementById('originalImg'),
    originalSize: document.getElementById('originalSize'),
    originalInfo: document.getElementById('originalInfo'),
    compressedImg: document.getElementById('compressedImg'),
    compressedSize: document.getElementById('compressedSize'),
    compressedInfo: document.getElementById('compressedInfo'),
    compressionRate: document.getElementById('compressionRate'),
  };
}

// 通过文件选择器上传
export function uploadViaInput(file) {
  const input = document.getElementById('fileInput');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new window.Event('change'));
}

// 通过拖拽上传
export function uploadViaDrop(file) {
  const dropZone = document.getElementById('dropZone');
  const evt = new window.Event('drop');
  evt.dataTransfer = { files: file ? [file] : [] };
  dropZone.dispatchEvent(evt);
}

export function clickReupload() {
  document.getElementById('reUploadBtn').dispatchEvent(new window.Event('click'));
}

// 轮询等待，直到断言函数返回真值（默认最多 ~1s）
export async function waitFor(fn, { timeout = 1000, interval = 5 } = {}) {
  const start = Date.now();
  for (;;) {
    try {
      const v = fn();
      if (v) return v;
    } catch (_) {
      /* 条件尚未满足 */
    }
    if (Date.now() - start > timeout) {
      throw new Error('waitFor 超时：条件未在预期时间内满足');
    }
    await new Promise((r) => setTimeout(r, interval));
  }
}

export const MAX_FILE_SIZE = 50 * 1024;

export { vi };
