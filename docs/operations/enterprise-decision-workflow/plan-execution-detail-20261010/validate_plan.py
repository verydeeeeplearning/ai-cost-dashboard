"""계획 연결과 기존 제품·원장·stage 보존만 검사합니다. 제품 시험은 실행하지 않습니다."""

from pathlib import Path
import csv
import hashlib
import json
import re
import subprocess


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
PLAN = ROOT / "docs/plans/enterprise-decision-workflow"
BASE_VALIDATOR = HERE.parent / "plan-detail-20261010/validate_plan.py"

# 기존 계획 검사 로직을 재사용하되 결과는 이번 실행 폴더에만 기록합니다.
namespace = {"__file__": str(Path(__file__).resolve()), "__name__": "plan_validation"}
try:
    exec(compile(BASE_VALIDATOR.read_text(encoding="utf-8"), str(BASE_VALIDATOR), "exec"), namespace)
except SystemExit as outcome:
    if outcome.code not in (0, 1):
        raise

report = json.loads((HERE / "validation.json").read_text(encoding="utf-8"))
errors = report["errors"]
before = json.loads((HERE / "preservation-before.json").read_text(encoding="utf-8"))
changed = []
for name, expected in before["protectedFiles"].items():
    path = ROOT / name
    if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        changed.append(name)
if changed:
    errors.append("보존 대상 변경: " + ", ".join(changed))

git = ["git", "-c", f"safe.directory={ROOT.as_posix()}"]
staged_hash = hashlib.sha256(subprocess.check_output(git + ["diff", "--cached", "--binary"], cwd=ROOT)).hexdigest()
if staged_hash != before["stagedDiffSha256"]:
    errors.append("기존 stage 변경의 내용이 달라졌습니다.")
if report["head"] != before["head"]:
    errors.append("문서 작업 중 HEAD가 달라졌습니다.")

with (PLAN / "delivery-handoffs.csv").open(encoding="utf-8-sig", newline="") as source:
    handoffs = list(csv.DictReader(source))
task_ids = {f"DWI-{number:02}" for number in range(1, 49)}
if len(handoffs) != 14 or len({row["handoff_id"] for row in handoffs}) != 14:
    errors.append("검증 인계 14건의 ID 수 불일치")
for row in handoffs:
    for field in ("producer_task", "consumer_task", "release_owner"):
        if row[field] not in task_ids:
            errors.append(f"인계 작업 ID 오류: {row['handoff_id']} {field}")
    for field in ("required_artifact", "verification"):
        if not row[field].strip():
            errors.append(f"인계 조건 누락: {row['handoff_id']} {field}")
    if row["observed_status"] not in ("observed_local", "pending"):
        errors.append(f"알 수 없는 인계 상태: {row['handoff_id']}")
    if row["observed_status"] == "observed_local":
        evidence = ROOT / row["evidence"]
        if not row["evidence"] or not evidence.is_file():
            errors.append(f"국소 인계 증거 누락: {row['handoff_id']}")
    elif row["evidence"]:
        errors.append(f"미실행 인계에 완료 증거가 설정됨: {row['handoff_id']}")

execution_text = (PLAN / "08-execution-units-and-verification.md").read_text(encoding="utf-8")
covered = set()
for match in re.finditer(r"DWI-(\d{2})(?:~(\d{2}))?", execution_text):
    first = int(match.group(1))
    last = int(match.group(2) or first)
    covered.update(f"DWI-{number:02}" for number in range(first, last + 1))
if covered != task_ids:
    errors.append("실행 단위의 작업 연결 누락: " + ", ".join(sorted(task_ids - covered)))

report["passed"] = not errors
report["counts"]["verificationHandoffs"] = len(handoffs)
report["preservation"] = {
    "protectedFileCount": len(before["protectedFiles"]),
    "changedProtectedFiles": changed,
    "stagedDiffSha256Before": before["stagedDiffSha256"],
    "stagedDiffSha256After": staged_hash,
    "headUnchanged": report["head"] == before["head"],
}
report["handoffStates"] = {
    state: sum(row["observed_status"] == state for row in handoffs)
    for state in ("observed_local", "pending")
}
report["limitations"].append("인계 증거 파일의 존재를 확인합니다. 과거 제품 시험을 다시 실행하거나 현재 PASS로 승격하지 않습니다.")
(HERE / "validation.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps({"passed": report["passed"], "counts": report["counts"],
                  "preservation": report["preservation"], "handoffStates": report["handoffStates"],
                  "errors": errors}, ensure_ascii=False, indent=2))
raise SystemExit(0 if report["passed"] else 1)
