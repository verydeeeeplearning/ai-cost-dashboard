"""R3 원시 실행·보존 자료의 해시와 시험 판정을 확인한다."""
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
    ("red", (53, 2, 51, False)),
    ("red-source-fields", (60, 57, 3, False)),
    ("green", (60, 60, 0, True)),
    ("regression", (33, 33, 0, True)),
]:
    result = json.loads((REPORT / "evidence" / (name + ".json")).read_text(encoding="utf-8-sig"))
    actual = tuple(result[key] for key in [
        "numTotalTests", "numPassedTests", "numFailedTests", "success"
    ])
    assert actual == expected, (name, actual, expected)
print("PASS: R3 파일 해시, RED/GREEN, 관련 회귀, 원시 공개 고정 자료 보존")
