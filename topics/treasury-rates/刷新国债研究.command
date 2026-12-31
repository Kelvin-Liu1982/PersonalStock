#!/bin/zsh
set -e
cd "${0:A:h}"
python3 -B update.py --online
cd ../..
python3 -B tools/research.py
