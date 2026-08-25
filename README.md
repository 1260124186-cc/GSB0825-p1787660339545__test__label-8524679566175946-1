# 智能图片极限压缩工具 (Smart Image Compressor)

## 1. How to Run

### 前置条件
*   安装 [Docker](https://www.docker.com/) 和 Docker Compose。

### 启动步骤

1.  在项目根目录下运行：
    ```bash
    docker compose up --build -d
    ```

2.  打开浏览器访问：
    [http://localhost:8081](http://localhost:8081)

3.  停止服务：
    ```bash
    docker compose down
    ```

## 2. Services

### Web 服务
- **服务名称**: `web`
- **容器名称**: `img-compressor`
- **端口映射**: `8081:80`
- **镜像**: `smart-img-compressor:latest`
- **资源限制**: CPU 0.5核，内存 128MB
- **重启策略**: `always`（自动重启）

### 服务说明
本项目是一个纯前端图片压缩工具，通过 Docker 容器化部署，使用 Nginx 提供静态文件服务。所有图片处理均在浏览器本地完成，无需后端服务。

## 3. 测试账号

本项目为纯前端应用，无需登录认证，可直接使用。用户只需在浏览器中上传图片即可体验压缩功能。

## 4. 题目内容

### 项目需求
使用 JavaScript、HTML 和 CSS 开发一个功能完整的图片压缩工具。该工具应允许用户通过文件选择器上传图片，自动检测图片大小，对大于50KB的图片进行压缩处理，确保压缩后的图片文件大小严格控制在50KB以下。界面设计应包含文件上传区域、压缩进度显示、原始图片与压缩后图片的预览对比功能，以及压缩后图片的下载按钮。实现时需确保压缩算法在保证文件大小达标的同时，尽可能保持图片的视觉质量，支持常见图片格式（JPEG、PNG等）的压缩处理，并添加适当的错误处理机制和用户操作反馈。

### 技术实现
- **前端技术栈**: HTML5 + CSS3 + JavaScript (ES6+)
- **压缩算法**: Canvas API + 双重压缩策略（质量降级 + 尺寸缩放）
- **工程化**: Docker 多阶段构建 + Nginx 生产环境部署
- **跨平台支持**: 支持 x86 和 ARM 架构

---

## 项目介绍

这是一个纯前端实现的图片压缩工具，旨在将图片文件大小严格控制在 **50KB** 以下，同时尽可能保留视觉质量。

项目已实现完整的工程化，支持 Docker 容器化部署与自动化构建（代码压缩与混淆）。

## 功能特点

*   **极限压缩**：自动检测图片大小，超过 50KB 自动触发智能压缩算法。
*   **双重算法**：结合“质量有损压缩”与“智能尺寸缩放”，确保文件达标。
*   **隐私安全**：所有处理均在浏览器本地通过 HTML5 Canvas 完成，无需上传服务器。
*   **工程化**：包含 Dockerfile 多阶段构建，产出极简体积的生产环境镜像。


## 🛠 本地开发与构建

如果您想在不使用 Docker 的情况下进行开发或手动构建：

1.  **安装依赖** (需要 Node.js 环境)：
    ```bash
    npm install
    ```

2.  **执行编译** (Minify HTML/CSS/JS)：
    ```bash
    npm run build
    ```
    构建产物将生成在 `dist/` 目录下。

3.  **本地开发**：
    直接打开 `index.html` 或使用 Live Server。

## 项目结构

*   `Dockerfile`: 多阶段构建配置 (Node Builder -> Nginx Runner)。
*   `package.json`: 定义构建脚本与依赖工具。
*   `src/`: (根目录) 源代码。
    *   `index.html`: 页面结构。
    *   `style.css`: 样式文件。
    *   `script.js`: 核心逻辑。

## 浏览器兼容性

支持所有现代浏览器（Chrome, Edge, Firefox, Safari）。
