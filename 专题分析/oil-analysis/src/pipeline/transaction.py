"""Single writer, staged build and crash recovery for local publication."""
from contextlib import contextmanager
import fcntl
import json
from pathlib import Path
import shutil

from src.pipeline.governance import atomic

TREES=('data/dataset','data/processed','data/governance','data/operations','output/vendor')
OUTPUTS=('crude_oil_dashboard.html','oil_analysis.json','oil_data_inventory.html','oil_update.json')


@contextmanager
def lock(root):
    with (root/'.oil.lock').open('a') as handle:
        fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
        yield


def stage(root,dest):
    for name in ('src','assets','data','tools','config','Annual Outlook/data'):
        if (root/name).exists():
            shutil.copytree(root/name,dest/name,ignore=shutil.ignore_patterns('__pycache__','node_modules','.DS_Store','.git'))
    for name in ('output/vendor',):
        if (root/name).exists():
            shutil.copytree(root/name,dest/name)
    (dest/'output').mkdir(exist_ok=True)
    for name in OUTPUTS:
        if (root/'output'/name).exists():
            shutil.copy2(root/'output'/name,dest/'output'/name)
    shutil.copy2(root/'run.py',dest/'run.py')


def files(root):
    for name in TREES:
        for p in (root/name).rglob('*'):
            if p.is_file() and not p.name.startswith('.'):
                yield p.relative_to(root)
    for name in OUTPUTS:
        if (root/'output'/name).exists():
            yield Path('output')/name


def recover(root):
    undo=root/'.oil-rollback'
    manifest=undo/'manifest.json'
    if manifest.exists():
        for name,had_old in json.loads(manifest.read_text()).items():
            if not (name in ['output/'+n for n in OUTPUTS] or any(name.startswith(t+'/') for t in TREES)) or '..' in Path(name).parts:
                raise ValueError('非法回退路径')
            if had_old:
                atomic(root/name,(undo/name).read_bytes())
            else:
                (root/name).unlink(missing_ok=True)
        manifest.unlink()
    if undo.exists():
        shutil.rmtree(undo)


def commit(root,dest):
    undo=root/'.oil-rollback'
    undo.mkdir()
    manifest={}
    for rel in files(dest):
        path=root/rel
        if path.exists():
            if path.read_bytes()==(dest/rel).read_bytes():
                continue
            (undo/rel).parent.mkdir(exist_ok=True,parents=True)
            shutil.copy2(path,undo/rel)
        manifest[str(rel)]=path.exists()
    marker=undo/'manifest.json'
    atomic(marker,json.dumps(manifest).encode())
    try:
        # Publish the user-facing entry point last. A crashed process leaves its undo log.
        for name in sorted(manifest,key=lambda n:n.endswith('crude_oil_dashboard.html')):
            raw=(dest/name).read_bytes()
            atomic(root/name,raw)
            if (root/name).read_bytes()!=raw:
                raise OSError('回读失败 '+name)
        marker.unlink()
    except BaseException:
        recover(root)
        raise
    shutil.rmtree(undo)
