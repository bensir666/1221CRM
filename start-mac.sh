#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "=== 恒建通外贸建材私有化 CRM 本地一键启动 ==="
if ! command -v node >/dev/null 2>&1; then
  echo "❌ 未检测到 Node.js，请先安装 Node.js 20+ (https://nodejs.org)"
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "📦 首次运行：正在安装依赖..."
  npm install
fi

if [ ! -d "dist" ]; then
  echo "🔨 正在构建前端界面..."
  npm run build
fi

PORT="${PORT:-8080}"
echo "🚀 启动服务: http://localhost:${PORT}"
echo "   预设 6 大角色测试账号（密码均为 123456）：boss / manager / sales1 / warehouse / finance / dealer_ng"

(sleep 2 && open "http://localhost:${PORT}" 2>/dev/null || true) &
PORT="${PORT}" node server.js
