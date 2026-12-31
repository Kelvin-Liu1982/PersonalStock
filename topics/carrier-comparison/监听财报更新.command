#!/bin/zsh
cd "${0:A:h}/../.." || exit 1
echo "正在监听本地财报和底稿。保留此窗口，按 Control-C 停止。"
exec python3 tools/research.py --watch
