#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/Applications/ChatGPT.app/Contents/Resources:/opt/homebrew/bin:/usr/local/bin:$PATH"
wb_node="$(ls -d "$HOME"/.workbuddy/binaries/node/versions/current/bin 2>/dev/null || true)"
[[ -n "$wb_node" && -x "$wb_node/node" ]] && export PATH="$wb_node:$PATH"
url="http://127.0.0.1:8765"
ready() {
  curl --noproxy '*' -fsS --max-time 2 "$url/api/update/status" 2>/dev/null | grep -q '"service": "oil-weekly"'
}
if ready; then
  open "$url/"
  exit 0
fi
if [[ ! -x .venv/bin/python ]] || ! command -v node >/dev/null; then
  echo '项目 Python 环境或 Node.js 不可用。'
  exit 1
fi
echo '正在启动原油看板。更新完成后可按 Ctrl+C 停止服务。'
(
  for i in {1..30}; do
    sleep 0.3
    if ready; then
      open "$url/"
      exit
    fi
  done
  echo '启动超时，请检查服务日志及端口 8765。'
) &
exec .venv/bin/python -m src.serve 8765
