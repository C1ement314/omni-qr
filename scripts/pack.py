import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
VERSION = MANIFEST["version"]

DIST_DIR = ROOT / "dist"
DIST_DIR.mkdir(parents=True, exist_ok=True)

for old_zip in DIST_DIR.glob("OmniQR_v*.zip"):
    old_zip.unlink()

ZIP_PATH = DIST_DIR / f"OmniQR_v{VERSION}.zip"

EXCLUDE_DIRS = {"dist", "scripts", "store_assets", "__pycache__", ".git"}
EXCLUDE_EXT = {".bat"}

files = []
with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED) as zf:
    for p in sorted(ROOT.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(ROOT)
        if any(part in EXCLUDE_DIRS for part in rel.parts):
            continue
        if p.suffix.lower() in EXCLUDE_EXT:
            continue
        zf.write(p, rel.as_posix())
        files.append(rel.as_posix())

print(f"Packed: {ZIP_PATH} ({ZIP_PATH.stat().st_size} bytes, {len(files)} files)")
for name in files:
    print(" -", name)
