"""현재 구현 상태를 보존하면서 구현계획의 연결을 검사합니다. 제품 시험은 실행하지 않습니다."""

from pathlib import Path
from urllib.parse import unquote
import csv
import hashlib
import json
import re
import subprocess


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
PLAN = ROOT / "docs/plans/enterprise-decision-workflow"
errors = []


def rows(name):
    with (PLAN / name).open(encoding="utf-8-sig", newline="") as source:
        return list(csv.DictReader(source))


def parts(value):
    return set(filter(None, value.split(";")))


def require(condition, message):
    if not condition:
        errors.append(message)


tasks = rows("execution-ledger.csv")
new_criteria = rows("acceptance-map.csv")
old_tasks = rows("existing-task-map.csv")
old_criteria = rows("existing-acceptance-map.csv")
by_id = {row["task_id"]: row for row in tasks}
expected_ids = {f"DWI-{number:02}" for number in range(1, 49)}
require(len(tasks) == 48 and set(by_id) == expected_ids, "48개 작업 ID 불일치")
require(len(new_criteria) == 40, "DBE 기준 수 불일치")
require(len(old_tasks) == 55, "기존 작업 수 불일치")
require(len(old_criteria) == 180, "기존 수용 기준 수 불일치")

for column in ("entry_dependencies", "completion_dependencies"):
    seen, visiting = set(), set()

    def visit(task_id):
        if task_id in visiting:
            errors.append(f"{column} 순환: {task_id}")
            return
        if task_id in seen:
            return
        if task_id not in by_id:
            errors.append(f"알 수 없는 작업: {task_id}")
            return
        visiting.add(task_id)
        for dependency in parts(by_id[task_id][column]):
            visit(dependency)
        visiting.remove(task_id)
        seen.add(task_id)

    for task_id in by_id:
        visit(task_id)

closure = set()


def collect(task_id):
    for dependency in parts(by_id[task_id]["completion_dependencies"]):
        if dependency in by_id and dependency not in closure:
            closure.add(dependency)
            collect(dependency)


collect("DWI-48")
require(closure == expected_ids - {"DWI-48"}, "최종 작업의 선행 연결 누락")

for column, expected in (
    ("requirements", {f"R{number:02}" for number in range(1, 17)}),
    ("screens", {"D01", "D02", "D03", "D04", "X01", "X02"}),
    ("graphs", {f"G{number:02}" for number in range(1, 11)}),
):
    actual = set().union(*(parts(row[column]) for row in tasks))
    require(actual == expected, f"{column} 연결 불일치: {actual ^ expected}")

require(len({r["criterion_id"] for r in new_criteria}) == 40, "DBE 중복 ID")
require(len({r["existing_task"] for r in old_tasks}) == 55, "기존 작업 중복 ID")
require(len({r["criterion_id"] for r in old_criteria}) == 180, "기존 기준 중복 ID")
for row in new_criteria:
    require(row["primary_task"] in by_id, f"주 책임 누락: {row['criterion_id']}")
    if row["primary_task"] in by_id:
        require(row["criterion_id"] in parts(by_id[row["primary_task"]]["primary_criteria"]),
                f"DBE 주 책임 상호 참조 불일치: {row['criterion_id']}")
    require(parts(row["supporting_tasks"]) <= expected_ids, "DBE 지원 작업 불일치")
for row in old_tasks:
    require(bool(parts(row["followup_tasks"])) and parts(row["followup_tasks"]) <= expected_ids,
            f"기존 작업 후속 연결 누락: {row['existing_task']}")
for row in old_criteria:
    require(row["reconciliation_owner"] in by_id, f"기존 기준 대사 책임 누락: {row['criterion_id']}")
    require(bool(parts(row["followup_candidates"])) and parts(row["followup_candidates"]) <= expected_ids,
            f"기존 기준 후속 후보 불일치: {row['criterion_id']}")

documents = [ROOT / "docs/plans/PLAN_enterprise-decision-workflow-implementation.md"]
documents.extend(sorted(PLAN.glob("*.md")))
card_text = "\n".join((PLAN / name).read_text(encoding="utf-8") for name in (
    "01-foundation-and-data.md", "02-public-data-and-calculation.md",
    "03-screens-and-workflow.md", "04-followup-and-delivery.md"))
cards = re.findall(r"^## (DWI-\d{2}) ", card_text, re.MULTILINE)
require(len(cards) == 48 and set(cards) == expected_ids, "작업 카드 ID 불일치")

checked_links = 0
for path in documents:
    content = path.read_text(encoding="utf-8")
    require(content.count("```") % 2 == 0, f"코드 블록 닫힘 누락: {path.name}")
    for target in re.findall(r"\[[^\]]+\]\(([^)]+)\)", content):
        if re.match(r"^(?:https?://|mailto:|#)", target):
            continue
        value = unquote(target.split("#", 1)[0].strip("<>"))
        resolved = Path(value) if re.match(r"^[A-Za-z]:[/\\]", value) else path.parent / value
        require(resolved.exists(), f"링크 없음: {path.relative_to(ROOT)} -> {target}")
        checked_links += 1

existing_files = set().union(*(parts(row["existing_files"]) for row in tasks))
for name in existing_files:
    require((ROOT / name).exists(), f"기존 파일 없음: {name}")
for row in tasks:
    require(bool(row["owner"] and row["completion_rule"]), f"책임/완료 기준 없음: {row['task_id']}")
    require((PLAN / row["work_card"]).exists(), f"작업 카드 없음: {row['task_id']}")

git = ["git", "-c", f"safe.directory={ROOT.as_posix()}"]
head = subprocess.check_output(git + ["rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
checks = subprocess.run(git + ["diff", "--check", "--", "docs/plans/PLAN_enterprise-decision-workflow-implementation.md",
                                    "docs/plans/enterprise-decision-workflow", "docs/HANDOVER.md"],
                        cwd=ROOT, text=True, capture_output=True)
require(checks.returncode == 0, "문서 diff 공백 검사 실패: " + checks.stdout + checks.stderr)
hash_files = documents + sorted(PLAN.glob("*.csv"))
status_counts = {}
for row in tasks:
    status_counts[row["status"]] = status_counts.get(row["status"], 0) + 1
report = {
    "scope": "documentation_only",
    "head": head,
    "passed": not errors,
    "counts": {"tasks": len(tasks), "newCriteria": len(new_criteria), "existingTasks": len(old_tasks),
               "existingCriteria": len(old_criteria), "documents": len(documents), "localLinks": checked_links,
               "existingFiles": len(existing_files), "taskCards": len(cards)},
    "taskStatusesObserved": status_counts,
    "dependencyCycles": False if not any("순환" in error for error in errors) else True,
    "finalDependencyClosure": sorted(closure),
    "files": {path.relative_to(ROOT).as_posix(): hashlib.sha256(path.read_bytes()).hexdigest() for path in hash_files},
    "errors": errors,
    "limitations": ["문서의 연결·형식 검사입니다. 제품 구현·DB·브라우저·전체 품질 명령을 실행하지 않았습니다.",
                    "의존 그래프 검사는 작업 ID 수준입니다. 산출물별 준비 상태는 부속 07과 실제 증거로 판단합니다.",
                    "새 API 이름·미생성 제안 파일의 구현 존재를 완료 조건으로 검사하지 않습니다.",
                    "Mermaid 렌더링과 Markdown anchor의 실제 이동은 검사하지 않았습니다."],
}
(HERE / "validation.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(json.dumps({key: value for key, value in report.items() if key not in ("files", "finalDependencyClosure")}, ensure_ascii=False, indent=2))
raise SystemExit(0 if not errors else 1)
