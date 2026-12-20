"""v0.16: 3D models for the colony.

Models are glTF binary files (.glb), usually made in Blender. They are looked up in this order,
so a model you drop into your own data folder wins over the one that ships with the hub:

  <data folder>/models/<world>/<kind>/<id>.glb
  <data folder>/models/shared/<kind>/<id>.glb
  desktop/models/<world>/<kind>/<id>.glb
  desktop/models/shared/<kind>/<id>.glb

Anything without a model is drawn by the viewer as a block model made from its pixel art,
so the colony always has something to show. See MODELS.md for how to make them.
"""
import hashlib
import os
import re
import time

HERE = os.path.dirname(os.path.abspath(__file__))
BUILT_IN = os.path.join(os.path.dirname(HERE), "models")
KINDS = ("buildings", "rooms", "pets", "resident", "accessories", "visitors", "decor", "props")
SAFE = re.compile(r"[a-z0-9_]{1,40}")
MAX_BYTES = 40 * 1024 * 1024

_cache = {"at": 0.0, "key": None, "data": None}


def roots(data_dir, world):
    out = []
    for base in ([os.path.join(data_dir, "models")] if data_dir else []) + [BUILT_IN]:
        out.append(os.path.join(base, world))
        out.append(os.path.join(base, "shared"))
    return out


def _scan(data_dir, world):
    """{kind: {id: absolute path}} with the first match winning, plus a version for the whole set."""
    found = {k: {} for k in KINDS}
    stamp = []
    for root in roots(data_dir, world):
        for kind in KINDS:
            folder = os.path.join(root, kind)
            try:
                names = sorted(os.listdir(folder))
            except OSError:
                continue
            for n in names:
                if not n.endswith(".glb"):
                    continue
                mid = n[:-4].lower()
                if not SAFE.fullmatch(mid) or mid in found[kind]:
                    continue
                p = os.path.join(folder, n)
                try:
                    st = os.stat(p)
                except OSError:
                    continue
                if st.st_size > MAX_BYTES:
                    continue
                found[kind][mid] = p
                stamp.append(f"{kind}/{mid}:{st.st_size}:{int(st.st_mtime)}:{p}")
    version = hashlib.md5("|".join(stamp).encode()).hexdigest()[:10]
    return found, version


def scan(data_dir, world, max_age=10):
    """Cached for a few seconds: the status poll asks for the version often."""
    key = (data_dir, world)
    now = time.time()
    if _cache["key"] != key or now - _cache["at"] > max_age:
        _cache.update(at=now, key=key, data=_scan(data_dir, world))
    return _cache["data"]


def manifest(data_dir, world):
    found, version = scan(data_dir, world)
    return {"world": world, "version": version,
            "models": {k: {mid: f"/models/{k}/{mid}.glb" for mid in sorted(v)} for k, v in found.items()}}


def version(data_dir, world):
    return scan(data_dir, world)[1]


def path_for(data_dir, world, kind, mid):
    if kind not in KINDS or not SAFE.fullmatch(mid or ""):
        return None
    return scan(data_dir, world, max_age=2)[0][kind].get(mid)
