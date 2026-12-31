#!/bin/zsh
cd "${0:A:h}" || exit 1
if python3 tools/research.py; then
  echo "目录已刷新。已打开的工作台请重新载入。"
else
  echo "刷新失败，请根据上方提示核对文件和登记信息。"
  read -r "?按回车键关闭"
  exit 1
fi
