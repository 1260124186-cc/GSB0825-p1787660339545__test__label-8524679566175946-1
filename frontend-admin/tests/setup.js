import { beforeEach } from 'vitest';

beforeEach(() => {
  document.body.innerHTML = `
    <div class="app-container">
      <div class="upload-area" id="dropZone">
        <input type="file" id="fileInput" accept="image/png, image/jpeg, image/jpg" hidden>
      </div>
      <div id="errorToast" class="toast hidden"></div>
      <div id="loading" class="loading hidden">
        <div class="spinner"></div>
        <p>正在智能压缩中...</p>
      </div>
      <div id="resultArea" class="result-area hidden">
        <div class="preview-container">
          <div class="card original-card">
            <div class="card-header">
              <span class="badge gray">原始图片</span>
              <span id="originalSize" class="size-text">0 KB</span>
            </div>
            <div class="img-wrapper">
              <img id="originalImg" alt="原始预览">
            </div>
            <div class="file-info" id="originalInfo">-</div>
          </div>
          <div class="card compressed-card">
            <div class="card-header">
              <span class="badge green">压缩后</span>
              <span id="compressedSize" class="size-text">0 KB</span>
            </div>
            <div class="img-wrapper">
              <img id="compressedImg" alt="压缩预览">
            </div>
            <div class="file-info">
              <span id="compressedInfo">-</span>
              <span id="compressionRate" class="rate-badge">-0%</span>
            </div>
          </div>
        </div>
        <div class="actions">
          <button id="reUploadBtn" class="btn secondary">重新上传</button>
          <a id="downloadBtn" class="btn primary" download="compressed.jpg">
            下载压缩图片 ⬇️
          </a>
        </div>
      </div>
    </div>
  `;
});
