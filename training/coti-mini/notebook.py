"""Build a self-contained Colab notebook from synthetic files only."""
import base64
import json
import sys
import zlib
from pathlib import Path

src = Path(__file__).parent
v2 = "--v2" in sys.argv
out = Path(".coti/mini-v2" if v2 else ".coti/mini")
cells = []


def cell(code):
    cells.append(dict(cell_type="code", execution_count=None, metadata={},
                      outputs=[], source=code.splitlines(True)))


cells.append(dict(cell_type="markdown", metadata={}, source=[
    f"# Coti Mini v{2 if v2 else 1}\nSeleccioná GPU y ejecutá todas las celdas en un entorno nuevo. "
    "Usa ejemplos sintéticos. El ZIP contiene el adaptador LoRA y las predicciones."]))
cell("%pip install -q transformers==4.53.3 peft==0.16.0 accelerate==1.8.1")
files = {p.name: p.read_text() for p in [src/"evaluate.py", src/"run.py",
         *(out/(s+".jsonl") for s in ("train", "validation", "test"))]}
payload = base64.b64encode(zlib.compress(json.dumps(files).encode())).decode()
cell(f"""import base64, json, zlib
from pathlib import Path
files = json.loads(zlib.decompress(base64.b64decode('{payload}')))
for name, content in files.items():
    Path(name).write_text(content)
print(list(files))""")
cell("%run run.py")
cell("""from google.colab import files
from zipfile import ZipFile, ZIP_DEFLATED
with ZipFile('coti-mini.zip','w',ZIP_DEFLATED) as archive:
    for path in [Path('base.jsonl'), Path('mini.jsonl'), *Path('adapter').glob('*')]:
        archive.write(path)
files.download('coti-mini.zip')""")
nb = dict(nbformat=4, nbformat_minor=4, cells=cells,
          metadata=dict(accelerator="GPU", kernelspec=dict(name="python3", display_name="Python 3")))
path = out/"train.ipynb"
path.write_text(json.dumps(nb, ensure_ascii=False).replace("coti-mini.zip","coti-mini-v2.zip" if v2 else "coti-mini.zip"))
print(path)
