"""어댑터 원시 증거와 보존 파일을 대사한다. 과거 기대 충돌은 FAIL로 별도 유지한다."""
from pathlib import Path
import hashlib
import json

ROOT = Path(__file__).resolve().parents[5]
REPORT = Path(__file__).resolve().parent
manifest = json.loads((REPORT / "manifest.json").read_text(encoding="utf-8"))
for entry in manifest["files"]:
    path = ROOT / entry["path"]
    assert path.is_relative_to(ROOT) and path.is_file(), entry["path"]
    assert hashlib.sha256(path.read_bytes()).hexdigest() == entry["sha256"], entry["path"]
for name, expected in [
    ("red", (35, 1, 34, 0, False)),
    ("red-evidence-shape", (39, 38, 1, 0, False)),
    ("red-missing-row-lineage", (39, 37, 2, 0, False)),
    ("green", (39, 39, 0, 0, True)),
    ("regression", (122, 122, 0, 0, True)),
    ("historical-probe", (2, 0, 1, 1, False)),
]:
    result = json.loads((REPORT / "evidence" / (name + ".json")).read_text(encoding="utf-8-sig"))
    actual = tuple(result[key] for key in [
        "numTotalTests", "numPassedTests", "numFailedTests", "numPendingTests", "success"
    ])
    assert actual == expected, (name, actual, expected)
print("PASS: hash·원시 결과 대사; owning 39/회귀 122 PASS, 과거 G04 기대 FAIL 1 별도 보존")
