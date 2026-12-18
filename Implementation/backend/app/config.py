import os
from pathlib import Path


BACKEND_DIR = Path(__file__).resolve().parents[1]
# REPOSITORY_ROOT = BACKEND_DIR.parent.parent
DEFAULT_INPUT_DIR = BACKEND_DIR / "data" / "projects"
INPUT_DIR = Path(os.getenv("INPUT_DIR", str(DEFAULT_INPUT_DIR))).expanduser().resolve()
