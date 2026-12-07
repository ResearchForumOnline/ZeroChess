"""Set up a unique disposable database before any application imports."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory

_test_directory = TemporaryDirectory(prefix="zerochess-pytest-")
_db = Path(_test_directory.name, "games.db").resolve().as_posix()
os.environ["THEGAME_DATABASE_URL"] = f"sqlite:///{_db}"


def pytest_sessionfinish() -> None:
    from app.db.session import engine

    engine.dispose()
    _test_directory.cleanup()
