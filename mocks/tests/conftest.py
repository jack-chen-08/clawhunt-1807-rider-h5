import sys
from pathlib import Path

# 让 tests/ 能 import 到上一层的 app.py
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
