#!/usr/bin/env bash
set -euo pipefail

# CS:WEB 4K 轻量 Rust 服务端一键部署脚本（systemd + Nginx 静动分离）
# 相比 PM2 + npx + tsx + Node (~235 MiB)，Rust 单进程常驻内存仅约 8~15 MiB。
#
# 用法：
#   bash deploy.sh                         # 拉取/构建前端与 Rust 后端并由 systemd 启动（默认 3000 端口）
#   bash deploy.sh --nginx 39.108.190.100  # 同时配置 Nginx 8443 HTTPS（静态资源由 Nginx 直出，仅 /ws 和 /api 反代至 Rust）
#   bash deploy.sh --skip-frontend         # 跳过前端打包（仅重编/重启 Rust 后端）
#   bash deploy.sh --skip-rust             # 跳过 Rust 编译（仅更新前端静态资源并重启）

APP_NAME="${APP_NAME:-cs4k}"
APP_PORT="${PORT:-3000}"
HTTPS_PORT="${HTTPS_PORT:-8443}"
PUBLIC_IP=""
SKIP_FRONTEND=0
SKIP_RUST=0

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
    --skip-build|--skip-frontend)
      SKIP_FRONTEND=1
      shift 1
      ;;
    --skip-rust)
      SKIP_RUST=1
      shift 1
      ;;
    *)
      echo "未知参数: $1"
      echo "用法: bash deploy.sh [--nginx 公网IP] [--port 3000] [--https-port 8443] [--skip-frontend] [--skip-rust]"
      exit 1
      ;;
  esac
done

if ! [[ "$APP_PORT" =~ ^[0-9]+$ ]] || (( APP_PORT < 1 || APP_PORT > 65535 )); then
  echo "错误：无效端口号 APP_PORT=$APP_PORT"
  exit 1
fi
if ! [[ "$HTTPS_PORT" =~ ^[0-9]+$ ]] || (( HTTPS_PORT < 1 || HTTPS_PORT > 65535 )); then
  echo "错误：无效 HTTPS 端口号 HTTPS_PORT=$HTTPS_PORT"
  exit 1
fi
if [[ -n "$PUBLIC_IP" ]] && ! [[ "$PUBLIC_IP" =~ ^[A-Za-z0-9._:-]+$ ]]; then
  echo "错误：无效 --nginx 主机/IP 参数: $PUBLIC_IP"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"
RUN_USER="$(id -un)"
RUN_GROUP="$(id -gn)"
RUST_BIN="${SCRIPT_DIR}/rust-server/target/release/cs4k-server"
STATIC_ROOT="/var/www/${APP_NAME}"

echo "==> [1/5] 同步代码与环境检查"
if [[ -d .git ]]; then
  git pull --ff-only || echo "提示：跳过 git pull（存在本地修改或未配置上游分支）"
fi

if [[ "$SKIP_FRONTEND" -eq 0 ]]; then
  command -v node >/dev/null 2>&1 || { echo "错误：构建前端需要 Node.js 18+"; exit 1; }
  command -v npm >/dev/null 2>&1 || { echo "错误：构建前端需要 npm"; exit 1; }

  echo "==> [2/5] 安装前端依赖、导出地图数据并构建 dist/"
  npm install --legacy-peer-deps
  node scripts/export-maps.mjs
  export NODE_OPTIONS="--max-old-space-size=768"
  if ! npm run build; then
    echo "警告：默认 Vite 构建失败（部分云主机 CPU 不兼容 Vite 8 原生打包器），自动回退至 Vite 6 重试..."
    npm install --no-save vite@6 @vitejs/plugin-react@4 --legacy-peer-deps
    npm run build
  fi
else
  echo "==> [2/5] 已跳过前端构建（使用现有 dist 目录）"
  if command -v node >/dev/null 2>&1 && [[ -f scripts/export-maps.mjs ]]; then
    node scripts/export-maps.mjs
  fi
fi

if [[ "$SKIP_RUST" -eq 0 ]]; then
  echo "==> [3/5] 检查 Rust 工具链并编译轻量单进程后端"
  export PATH="$HOME/.cargo/bin:$PATH"

  if ! command -v cc >/dev/null 2>&1; then
    echo "检测到缺少 C 链接器 (cc)，正在安装..."
    if command -v apt-get >/dev/null 2>&1; then
      sudo apt-get update -qq && sudo apt-get install -y -qq build-essential pkg-config
    elif command -v yum >/dev/null 2>&1; then
      sudo yum install -y -q gcc
    elif command -v dnf >/dev/null 2>&1; then
      sudo dnf install -y -q gcc
    else
      echo "错误：请先手动安装 gcc / build-essential 后重试"
      exit 1
    fi
  fi

  if ! command -v cargo >/dev/null 2>&1; then
    echo "未检测到 Rust，正在安装最小化 rustup 工具链..."
    if curl -fsSL --connect-timeout 3 https://rsproxy.cn/rustup-init.sh >/dev/null 2>&1; then
      export RUSTUP_DIST_SERVER="https://rsproxy.cn"
      export RUSTUP_UPDATE_ROOT="https://rsproxy.cn/rustup"
      curl --proto '=https' --tlsv1.2 -sSf https://rsproxy.cn/rustup-init.sh | sh -s -- -y --profile minimal
      mkdir -p "$HOME/.cargo"
      if [[ ! -f "$HOME/.cargo/config.toml" ]]; then
        cat > "$HOME/.cargo/config.toml" <<'CARGO_CFG'
[source.crates-io]
replace-with = 'rsproxy-sparse'
[source.rsproxy-sparse]
registry = "sparse+https://rsproxy.cn/index/"
CARGO_CFG
      fi
    else
      curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
    fi
    export PATH="$HOME/.cargo/bin:$PATH"
  fi

  # 限制单任务编译，防止 1.6 GiB 机器编译阶段内存飙高
  (cd "${SCRIPT_DIR}/rust-server" && CARGO_BUILD_JOBS=1 cargo build --release)
else
  echo "==> [3/5] 已跳过 Rust 编译"
fi

if [[ ! -x "$RUST_BIN" ]]; then
  echo "错误：未找到编译后的 Rust 二进制文件: $RUST_BIN"
  exit 1
fi

echo "==> [4/5] 清理旧版 PM2/Node 进程并注册 systemd 服务 (${APP_NAME}.service)"
if command -v pm2 >/dev/null 2>&1; then
  pm2 delete "$APP_NAME" >/dev/null 2>&1 || true
  # 若 PM2 已无其他托管应用，直接关闭 52 MiB 的 PM2 God Daemon
  if [[ "$(pm2 jlist 2>/dev/null | tr -d '[:space:]')" == "[]" ]]; then
    pm2 kill >/dev/null 2>&1 || true
    echo "✓ 已停止空闲的 PM2 守护进程（释放约 50 MiB 内存）"
  else
    pm2 save >/dev/null 2>&1 || true
  fi
fi

BIND_ADDR="0.0.0.0"
SERVE_DIST="${SCRIPT_DIR}/dist"
if [[ -n "$PUBLIC_IP" || -d "$STATIC_ROOT" ]]; then
  if [[ -n "$PUBLIC_IP" ]]; then
    BIND_ADDR="127.0.0.1"
  fi
  sudo mkdir -p "$STATIC_ROOT"
  sudo rm -rf "${STATIC_ROOT:?}/"*
  sudo cp -r "${SCRIPT_DIR}/dist/." "$STATIC_ROOT/"
  sudo chmod -R a+rX "$STATIC_ROOT"
  SERVE_DIST="$STATIC_ROOT"
fi

sudo tee "/etc/systemd/system/${APP_NAME}.service" >/dev/null <<EOF
[Unit]
Description=CS:WEB 4K Lightweight Rust Multiplayer Server
After=network.target

[Service]
Type=simple
User=${RUN_USER}
Group=${RUN_GROUP}
WorkingDirectory=${SCRIPT_DIR}
Environment=PORT=${APP_PORT}
Environment=BIND_ADDR=${BIND_ADDR}
Environment=DIST_DIR=${SERVE_DIST}
ExecStart=${RUST_BIN}
Restart=always
RestartSec=2
LimitNOFILE=4096
MemoryMax=128M

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable "${APP_NAME}.service" >/dev/null 2>&1
sudo systemctl restart "${APP_NAME}.service"

sleep 1
if curl -fsS "http://127.0.0.1:${APP_PORT}/api/rooms" >/dev/null 2>&1; then
  echo "✓ Rust 联机后端已就绪: http://${BIND_ADDR}:${APP_PORT}"
  MAIN_PID="$(systemctl show -p MainPID --value "${APP_NAME}.service" 2>/dev/null || true)"
  if [[ -n "$MAIN_PID" && "$MAIN_PID" != "0" ]]; then
    RSS_KB="$(ps -o rss= -p "$MAIN_PID" 2>/dev/null | tr -d '[:space:]' || echo 0)"
    RSS_MB="$(awk "BEGIN { printf \"%.1f\", ${RSS_KB:-0}/1024 }")"
    echo "✓ 当前 Rust 后端常驻内存 (RSS): ${RSS_MB} MiB (PID ${MAIN_PID})"
  fi
else
  echo "警告：服务启动中或端口未响应，请执行 'sudo journalctl -u ${APP_NAME} -n 30 --no-pager' 查看日志"
fi

if [[ -n "$PUBLIC_IP" ]]; then
  echo "==> [5/5] 配置 Nginx 8443 静动分离 (${PUBLIC_IP}:${HTTPS_PORT})"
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

    root ${STATIC_ROOT};
    index index.html;

    gzip on;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml;
    gzip_min_length 1024;

    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
        try_files \$uri =404;
    }

    location /ws {
        proxy_pass http://127.0.0.1:${APP_PORT};
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_read_timeout 86400s;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:${APP_PORT};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
    }

    location / {
        add_header Cache-Control "no-cache";
        try_files \$uri \$uri/ /index.html;
    }
}
EOF

  sudo nginx -t && sudo systemctl reload nginx
  echo "✓ 部署完成！静态资源由 Nginx 直出，访问: https://${PUBLIC_IP}:${HTTPS_PORT}"
else
  echo "==> [5/5] 部署完成（未修改 Nginx）"
  echo "如需同时配置 Nginx 8443 静动分离 HTTPS 代理，请运行: bash deploy.sh --nginx <你的公网IP>"
fi
