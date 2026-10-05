"""설계 문서의 독립 계산 예시와 링크를 검증한다. 제품 코드는 실행하지 않는다."""
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
import csv
import hashlib
import json
import re

folder = Path(__file__).resolve().parent
repo = folder.parents[3]
checks = []


def check(name, actual, expected):
    assert actual == expected, (name, actual, expected)
    checks.append({"check": name, "result": str(actual)})


cash = sum(map(D, ["12", "4", "20", "3", "1", "2", "9", "1", "24", "6"]))
period = sum(map(D, ["12", "4", "20", "3", "1", "2", "9", "1", "2", "0.5"]))
check("TCA first-month cash in million KRW", cash, D("82"))
check("TCA monthly period cost in million KRW", period, D("54.5"))
check("Known subtotal without unknown education cost", period - D("0.5"), D("54"))
check("Allocation and unallocated conservation", D("1.2") + D("0.6") + D("0.2"), D("2"))

hours = D(64) * D(730)
check("Provider A cash", hours * D("2") + D(6000), D("99440"))
check("Provider B cash", hours * D("2.6") + D(3500), D("124972"))
check("Provider A reference-equivalent useful GPU-hours", hours * D(".65") * D(".9") * D(".8"), D("21864.960"))
check("Provider B reference-equivalent useful GPU-hours", hours * D(".65") * D(".98"), D("29760.640"))
check("Assumed cost per accepted outcome", D(10000000) / (D(10000) * D(".8")), D("1250"))
check("Alternative cost per accepted outcome rounded", (D(11000000) / (D(10000) * D(".95"))).quantize(D(".01"), rounding=ROUND_HALF_UP), D("1157.89"))
check("Joint acceptance lower bound", max(D(0), D(".9") + D(".95") - 1), D(".85"))
check("Joint acceptance upper bound", min(D(".9"), D(".95")), D(".9"))
check("Training loss without spare GPU-hours", D(2) * D(32) * (D(".1") + D(".5") + D(".2") + 4), D("307.2"))
check("Training loss with sufficient spare GPU-hours", D(2) * D(32) * (D(".1") + D(".5") + D(".2")), D("51.2"))
check("Cost variance decomposition", D(20) - D(12) + D("5.4") + D("1.6"), D(15))
check("Avoid duplicate review deduction", D(8) - D(5) + D(2), D(5))

documents = [repo / "docs/design/DESIGN_tca-clustermax.md", *folder.parent.glob("*.md")]
broken = []
for document in documents:
    content = document.read_text(encoding="utf-8")
    for destination in re.findall(r"\]\(([^)]+)\)", content):
        if destination.startswith(("http://", "https://", "#")):
            continue
        target = (document.parent / destination.split("#")[0].strip("<>")).resolve()
        if not target.exists():
            broken.append({"document": document.name, "link": destination})
check("Broken local document links", len(broken), 0)

acceptance = folder.parent / "06-contracts-and-verification.md"
ids = re.findall(r"^\| ((?:A|T|P|G|V|C|U)\d{2}) \|", acceptance.read_text(encoding="utf-8"), re.M)
check("Unique acceptance IDs", len(set(ids)), len(ids))
with (folder.parent / "acceptance-traceability.csv").open(encoding="utf-8-sig", newline="") as handle:
    trace = list(csv.DictReader(handle))
check("One-to-one acceptance traceability", sorted(row["criterion_id"] for row in trace), sorted(ids))
check("Traceability current-code paths exist", all((repo / row["existing_seam"]).exists() for row in trace), True)
receipts = json.loads((folder / "public-probes.json").read_text(encoding="utf-8"))
artifacts = [row["localArtifact"] for row in receipts if "localArtifact" in row]
check("Persisted research artifact hashes", all(hashlib.sha256((folder / row["file"]).read_bytes()).hexdigest() == row["fileSha256"] for row in artifacts), True)
selection = json.loads((folder / "benchmark-sample-selection.json").read_text(encoding="utf-8"))
raw = json.loads((folder / "benchmark-sample-observed.json").read_text(encoding="utf-8"))
filtered = [row for row in raw if row.get("model") == "dsv4" and row.get("benchmark_type") == "single_turn" and row.get("isl") == 8192 and row.get("osl") == 1024]
check("Observed sample exact-filter count", len(filtered), selection["selectedRows"])
check("Observed sample excluded count", len(raw) - len(filtered), selection["excludedRows"])

report = {
    "verifiedDateKST": "2026-10-06",
    "kind": "design_arithmetic_and_document_validation",
    "productTestsRun": False,
    "checksPassed": len(checks),
    "acceptanceCriteriaDefined": len(ids),
    "checks": checks,
    "documents": [{"path": str(p.relative_to(repo)).replace("\\", "/"), "sha256": hashlib.sha256(p.read_bytes()).hexdigest(), "lines": len(p.read_text(encoding="utf-8").splitlines())} for p in documents],
}
(folder / "design-validation.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({k: v for k, v in report.items() if k not in ["checks", "documents"]}))
