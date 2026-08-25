const MAX_FILE_SIZE = 50 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png'];

const elements = {};

function cacheElements() {
    elements.dropZone = document.getElementById('dropZone');
    elements.fileInput = document.getElementById('fileInput');
    elements.resultArea = document.getElementById('resultArea');
    elements.loading = document.getElementById('loading');
    elements.errorToast = document.getElementById('errorToast');
    elements.reUploadBtn = document.getElementById('reUploadBtn');
    elements.downloadBtn = document.getElementById('downloadBtn');
    elements.originalImg = document.getElementById('originalImg');
    elements.originalSize = document.getElementById('originalSize');
    elements.originalInfo = document.getElementById('originalInfo');
    elements.compressedImg = document.getElementById('compressedImg');
    elements.compressedSize = document.getElementById('compressedSize');
    elements.compressedInfo = document.getElementById('compressedInfo');
    elements.compressionRate = document.getElementById('compressionRate');
}

function init() {
    cacheElements();

    if (!elements.dropZone) return;

    elements.dropZone.addEventListener('click', () => elements.fileInput.click());

    // 文件选择变更
    elements.fileInput.addEventListener('change', (e) => handleFile(e.target.files[0]));

    // 拖拽事件
    elements.dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        elements.dropZone.classList.add('drag-over');
    });

    elements.dropZone.addEventListener('dragleave', () => {
        elements.dropZone.classList.remove('drag-over');
    });

    elements.dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        elements.dropZone.classList.remove('drag-over');
        if (e.dataTransfer.files.length > 0) {
            handleFile(e.dataTransfer.files[0]);
        }
    });

    // 重新上传
    elements.reUploadBtn.addEventListener('click', resetUI);
}

// 核心文件处理逻辑
async function handleFile(file) {
    if (!file) return;

    // 1. 验证文件类型
    if (!ALLOWED_TYPES.includes(file.type)) {
        showError('请上传 JPG 或 PNG 格式的图片');
        return;
    }

    showLoading(true);
    hideError();

    try {
        // 2. 显示原始图片信息
        displayOriginal(file);

        // 3. 智能压缩逻辑
        let compressedBlob;

        // 如果原图已经小于 50KB，则不做处理（或仅转为Blob以便统一处理逻辑，此处选择直接复制）
        if (file.size <= MAX_FILE_SIZE) {
            compressedBlob = file;
            // 注意：如果用户上传的是PNG且小于50KB，我们保留原格式。
            // 如果必须严格控制输出为JPG，可以在这里强制转换，但通常“不压缩”体验更好。
        } else {
            compressedBlob = await compressImageToTargetSize(file, MAX_FILE_SIZE);
        }

        // 4. 显示结果
        displayCompressed(compressedBlob, file.size);

    } catch (error) {
        console.error(error);
        resetUI();
        showError('图片处理失败，请重试');
    } finally {
        showLoading(false);
    }
}

// 核心算法：压缩图片到目标大小
async function compressImageToTargetSize(file, targetSize) {
    // 将文件读取为 Image 对象
    const img = await loadImage(file);

    let quality = 0.9;
    let width = img.width;
    let height = img.height;

    // 创建 Canvas
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    // 第一次尝试：保持原尺寸，降低质量
    canvas.width = width;
    canvas.height = height;
    ctx.drawImage(img, 0, 0, width, height);

    let blob = await getCanvasBlob(canvas, quality);

    // 策略A: 二分法/步进法降低质量 (最低降到 0.1)
    while (blob.size > targetSize && quality > 0.1) {
        quality -= 0.05;
        blob = await getCanvasBlob(canvas, quality);
    }

    // 策略B: 如果质量已降到最低但仍超标，开始缩小尺寸
    // 每次缩小 10%，直到达标
    while (blob.size > targetSize && width > 100) {
        width *= 0.9;
        height *= 0.9;

        canvas.width = width;
        canvas.height = height;

        // 重新绘制
        ctx.drawImage(img, 0, 0, width, height);

        // 使用较低质量进行输出
        blob = await getCanvasBlob(canvas, quality);
    }

    return blob;
}

// 辅助函数：加载图片
function loadImage(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// 辅助函数：Canvas 转 Blob
function getCanvasBlob(canvas, quality) {
    return new Promise((resolve) => {
        // 强制使用 jpeg 格式以获得更好的压缩比
        canvas.toBlob((blob) => {
            resolve(blob);
        }, 'image/jpeg', quality);
    });
}

// UI 辅助：显示原始图片
function displayOriginal(file) {
    elements.originalSize.textContent = formatSize(file.size);
    elements.originalImg.src = URL.createObjectURL(file);

    // 获取尺寸信息（需要等待图片加载，这里简化处理，在loadImage中已获取，但在UI显示时需异步）
    const tempImg = new Image();
    tempImg.onload = () => {
        elements.originalInfo.textContent = `${tempImg.width} x ${tempImg.height} px`;
    };
    tempImg.src = URL.createObjectURL(file);
}

// UI 辅助：显示压缩图片
function displayCompressed(blob, originalBytes) {
    elements.dropZone.classList.add('hidden');
    elements.resultArea.classList.remove('hidden');

    const url = URL.createObjectURL(blob);
    elements.compressedImg.src = url;
    elements.compressedSize.textContent = formatSize(blob.size);

    // 计算压缩率
    const rate = ((originalBytes - blob.size) / originalBytes * 100).toFixed(1);
    elements.compressionRate.textContent = blob.size < originalBytes ? `-${rate}%` : '0%';

    // 下载链接
    elements.downloadBtn.href = url;

    // 获取新尺寸
    const tempImg = new Image();
    tempImg.onload = () => {
        elements.compressedInfo.textContent = `${tempImg.width} x ${tempImg.height} px`;
    };
    tempImg.src = url;

    // 检查是否达标
    if (blob.size > MAX_FILE_SIZE) {
        elements.compressedSize.style.color = '#ef4444'; // Red
        showError('图片过大，已尽力压缩但未能小于50KB，建议裁剪后重试。');
    } else {
        elements.compressedSize.style.color = '#10b981'; // Green
    }
}

function resetUI() {
    elements.fileInput.value = '';
    elements.dropZone.classList.remove('hidden');
    elements.resultArea.classList.add('hidden');
    elements.errorToast.classList.add('hidden');

    // 清理 ObjectURL 以防内存泄漏
    if (elements.originalImg.src) URL.revokeObjectURL(elements.originalImg.src);
    if (elements.compressedImg.src) URL.revokeObjectURL(elements.compressedImg.src);

    elements.originalImg.src = '';
    elements.compressedImg.src = '';
}

function showLoading(show) {
    if (show) {
        elements.dropZone.classList.add('hidden');
        elements.loading.classList.remove('hidden');
        elements.resultArea.classList.add('hidden');
    } else {
        elements.loading.classList.add('hidden');
    }
}

function showError(msg) {
    elements.errorToast.textContent = msg;
    elements.errorToast.classList.remove('hidden');
}

function hideError() {
    elements.errorToast.classList.add('hidden');
}

function formatSize(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        MAX_FILE_SIZE,
        ALLOWED_TYPES,
        elements,
        cacheElements,
        init,
        handleFile,
        compressImageToTargetSize,
        loadImage,
        getCanvasBlob,
        displayOriginal,
        displayCompressed,
        resetUI,
        showLoading,
        showError,
        hideError,
        formatSize
    };
}
