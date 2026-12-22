"""Download the public FHRMA false-signal recordings (about 180 MB on disk) at a pinned revision."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

REPO = "https://github.com/utsb-fmm/FHRMA.git"
REVISION = "407a279ea55458b0512fd709646c5646dc2ef669"
DATA = Path(__file__).resolve().parents[1] / "data"


def main() -> None:
    target = DATA / "fhrma"
    if (target / "FSdataset" / "expertAnnotations.mat").exists():
        print(f"already present: {target}")
        return
    DATA.mkdir(parents=True, exist_ok=True)

    def git(*args: str) -> None:
        subprocess.run(["git", *args], check=True)

    git("clone", "--filter=blob:none", "--no-checkout", REPO, str(target))
    git("-C", str(target), "sparse-checkout", "set", "FSdataset")
    git("-C", str(target), "checkout", REVISION)
    print(f"ready: {target}")


if __name__ == "__main__":
    sys.exit(main())
