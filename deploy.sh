#!/usr/bin/env bash
set -euo pipefail

# CS:WEB 4K 一键部署脚本
# 用法：
#   bash deploy.sh                         # 拉取/安装/打包并启动服务（默认 3000 端口）
#   bash deploy.sh --nginx 39.108.190.100  # 同时配置独立的 Nginx 8443 HTTPS 反向代理（不改动 80/443）

APP_NAME="${APP_NAME:-cs4k}"
APP_PORT="${PORT:-3000}"
HTTPS_PORT="${HTTPS_PORT:-8443}"
PUBLIC_IP=""
SKIP_BUILD=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --nginx)
      PUBLIC_IP="${2:-}"
      shift 2
      ;;
    --port)
      APP_PORT="${2:-3000}"
      shift 2
      ;;
    --https-port)
      HTTPS_PORT="${2:-8443}"
      shift 2
      ;;
    --skip-build)
      SKIP_BUILD=1
      shift 1
      ;;
    *)
      echo "未知参数: $1"
      echo "用法: bash deploy.sh [--nginx 公网IP] [--port 3000] [--https-port 8443] [--skip-build]"
      exit 1
      ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "==> [1/4] 检查环境与同步代码"
command -v node >/dev/null 2>&1 || { echo "错误：未检测到 Node.js，请先安装 Node.js 18+"; exit 1; }
command -v npm >/dev/null 2>&1 || { echo "错误：未检测到 npm"; exit 1; }

if [[ -d .git ]]; then
  git pull --ff-only || echo "提示：跳过 git pull（存在本地修改或未配置上游分支）"
fi

echo "==> [2/4] 安装依赖并构建前端"
npm install --legacy-peer-deps

if [[ "$SKIP_BUILD" -eq 0 ]]; then
  export NODE_OPTIONS="--max-old-space-size=1024"
  if ! npm run build; then
    echo "警告：默认 Vite 构建失败（部分云主机 CPU 不兼容 Vite 8 原生打包器），自动回退至 Vite 6 重试..."
    npm install --no-save vite@6 @vitejs/plugin-react@4 --legacy-peer-deps
    npm run build
  fi
else
  echo "已跳过前端构建（使用现有 dist 目录）"
fi

echo "==> [3/4] 启动 PM2 后台服务 (端口: ${APP_PORT})"
if command -v pm2 >/dev/null 2>&1; then
  PM2_BIN="pm2"
else
  PM2_BIN="npx pm2"
fi

$PM2_BIN delete "$APP_NAME" >/dev/null 2>&1 || true
NODE_ENV=production PORT="$APP_PORT" $PM2_BIN start "npx tsx server.ts" --name "$APP_NAME"
$PM2_BIN save

sleep 2
if curl -fsS "http://127.0.0.1:${APP_PORT}/api/rooms" >/dev/null 2>&1; then
  echo "✓ 本地服务已就绪: http://127.0.0.1:${APP_PORT}"
else
  echo "警告：服务启动中或端口未响应，请执行 '$PM2_BIN logs $APP_NAME' 查看日志"
fi

if [[ -n "$PUBLIC_IP" ]]; then
  echo "==> [4/4] 配置独立 Nginx HTTPS 反向代理 (${PUBLIC_IP}:${HTTPS_PORT} -> 127.0.0.1:${APP_PORT})"
  sudo mkdir -p /etc/nginx/ssl
  if [[ ! -f /etc/nginx/ssl/${APP_NAME}.cer || ! -f /etc/nginx/ssl/${APP_NAME}.key ]]; then
    sudo openssl req -x509 -nodes -days 3650 -newkey rsa:2048 \
      -keyout "/etc/nginx/ssl/${APP_NAME}.key" \
      -out "/etc/nginx/ssl/${APP_NAME}.cer" \
      -subj "/CN=${PUBLIC_IP}" \
      -addext "subjectAltName=IP:${PUBLIC_IP}"
  fi

  sudo tee "/etc/nginx/conf.d/${APP_NAME}.conf" >/dev/null <<EOF
server {
    listen ${HTTPS_PORT} ssl;
    server_name _;

    ssl_certificate /etc/nginx/ssl/${APP_NAME}.cer;
    ssl_certificate_key /etc/nginx/ssl/${APP_NAME}.key;

    location / {
        proxy_pass http://127.0.0.1:${APP_PORT};
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_read_timeout 86400s;
    }
}
EOF

  sudo nginx -t && sudo systemctl reload nginx
  echo "✓ 部署完成！请确保云防火墙已放行 TCP ${HTTPS_PORT}，访问: https://${PUBLIC_IP}:${HTTPS_PORT}"
else
  echo "==> [4/4] 部署完成（未修改 Nginx）"
  echo "如需同时配置独立的 8443 HTTPS 代理，请运行: bash deploy.sh --nginx <你的公网IP>"
fi
