"""R1 원시 실행·기존 공통 소스·R3 증거의 보존을 확인한다."""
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
    ("red", (31, 0, 31, False)),
    ("green", (31, 31, 0, True)),
    ("regression", (75, 75, 0, True)),
]:
    result = json.loads((REPORT / "evidence" / (name + ".json")).read_text(encoding="utf-8-sig"))
    actual = tuple(result[key] for key in [
        "numTotalTests", "numPassedTests", "numFailedTests", "success"
    ])
    assert actual == expected, (name, actual, expected)
print("PASS: R1 파일 해시, RED/GREEN, 결정·R3 회귀, 기존 공통 소스와 R3 근거 보존")
