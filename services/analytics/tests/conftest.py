import os
import sys
import tempfile
from pathlib import Path

# Use a fresh temporary DuckDB so tests never depend on (or mutate) a
# developer's local, possibly stale, demo database. Must run before `main` is imported.
os.environ["TOKENGUARD_ANALYTICS_DB"] = str(Path(tempfile.mkdtemp()) / "test.duckdb")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
