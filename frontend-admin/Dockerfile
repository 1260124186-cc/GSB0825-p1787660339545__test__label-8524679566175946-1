# Stage 1: Build the static files
# 使用 Node.js Alpine 版本作为构建环境，体积小且支持跨平台 (ARM/x86)
FROM node:alpine AS builder

WORKDIR /app

# 优先复制 package 文件以利用 Docker 缓存层
COPY package.json ./

# 安装构建工具 (仅 devDependencies)
RUN npm install

# 复制源代码
COPY . .

# 执行构建命令 (编译/压缩 HTML, CSS, JS 到 dist 目录)
RUN npm run build

# Stage 2: Serve with Nginx
# 使用 Nginx Alpine 版本作为生产环境服务器
FROM nginx:alpine

# 从构建阶段复制编译后的文件到 Nginx 目录
COPY --from=builder /app/dist /usr/share/nginx/html

# 暴露 80 端口
EXPOSE 80

# 启动 Nginx (daemon off 是为了让容器在前台运行)
CMD ["nginx", "-g", "daemon off;"]
