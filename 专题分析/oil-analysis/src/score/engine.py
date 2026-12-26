"""Build and browser share one scoring implementation."""
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parent


def script():
    return "\n".join((ROOT / name).read_text(encoding="utf-8")
                     for name in ("governance.js", "engine.js"))


def apply(data):
    result = subprocess.run(
        ["node", "-e", "const engine=require('./engine');"
         "const data=JSON.parse(require('fs').readFileSync(0,'utf8'));"
         "process.stdout.write(JSON.stringify(engine.history(data)))"],
        cwd=ROOT, input=json.dumps(data, allow_nan=False), text=True,
        stdout=subprocess.PIPE, timeout=90, check=True)
    data.update(json.loads(result.stdout))
    data["kpis"]["composite"] = data["risk"]["score"]
    for key in ("igeo", "igeoBreak"):
        data.pop(key, None)
