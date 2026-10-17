"""기존 공통 QA guard의 경로별 논리 합계와 보존 연결 정책으로 검사합니다."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
import sys
import uuid

root = Path.cwd()
policy = root / "output/reference-data-pipeline-p05-20261017/run.py"
spec = importlib.util.spec_from_file_location("presentation_shared_storage_policy", policy)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
# 2026-10-17 사용자 승인: 공통 QA 합계만 128GB로 늘리고 나머지 보호 조건은 유지합니다.
module.g.cap = 128_000_000_000
additional = int(sys.argv[1]) if len(sys.argv) > 1 else 0
assert additional >= 0
server_reservation = 1024**3
result = {
    "format": "presentation-global-storage-policy/2",
    "measuredAt": datetime.now(timezone.utc).isoformat(),
    "policy": str(policy),
    "policySha256": hashlib.sha256(policy.read_bytes()).hexdigest(),
    "serverReservationBytes": server_reservation,
    "additionalBytes": additional,
    "counting": "경로별 논리 파일 크기 합계. 중복 루트 경로만 합치며 hardlink inode로 크기를 줄이지 않습니다.",
    "canStart": False,
}
try:
    result.update(module.guard(server_reservation + additional))
    result["canStart"] = True
except Exception as error:
    result["error"] = str(error)
    message = str(error).split(": ", 1)
    if len(message) == 2:
        try:
            result["rejectedMeasurement"] = json.loads(message[1])
        except json.JSONDecodeError:
            pass
output = root / "docs/operations/customer-presentation-scenarios/remediation-20261017" / ("global-storage-" + str(uuid.uuid4()) + ".json")
output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps({"output": str(output), "totalBytes": result.get("totalBytes", result.get("rejectedMeasurement", {}).get("totalBytes")), "reservationBytes": server_reservation, "additionalBytes": additional, "canStart": result["canStart"]}))
sys.exit(0 if result["canStart"] else 1)
