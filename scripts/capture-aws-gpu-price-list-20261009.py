"""공식 고정 버전 원문을 보존하고 명시된 GPU 가격 행을 추출합니다."""
import csv
import gzip
import hashlib
import json
from pathlib import Path
import urllib.request

URL = "https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/20261009203134/ap-northeast-1/index.csv"
OUT = Path("docs/operations/enterprise-decision-workflow/implementation-20261010/native/aws-price-list-20261012")
OUT.mkdir(parents=True, exist_ok=True)
raw = OUT / "amazon-ec2-20261009203134-tokyo.csv.gz"
if raw.exists():
    raise RuntimeError("기존 원문을 덮어쓰지 않습니다.")
h = hashlib.sha256()
size = 0
with urllib.request.urlopen(URL, timeout=60) as response, gzip.open(raw, "xb") as archive:
    while chunk := response.read(1024 * 1024):
        size += len(chunk)
        if size > 330 * 1024 * 1024:
            raise RuntimeError("고정 수집 크기 한도를 초과했습니다.")
        h.update(chunk)
        archive.write(chunk)
rows = []
with gzip.open(raw, "rt", encoding="utf-8", newline="") as f:
    metadata = [next(csv.reader(f)) for _ in range(5)]
    for row in csv.DictReader(f):
        if (row["TermType"] == "OnDemand" and row["Operating System"] == "Linux"
            and row["Tenancy"] == "Shared" and row["Pre Installed S/W"] == "NA"
            and row["Product Family"] == "Compute Instance" and row["Unit"] == "Hrs"
            and row["Region Code"] == "ap-northeast-1" and row["GPU"] not in ("", "NA", "0")):
            rows.append(row)
result = {"sourceLocation": URL, "rawBytesHash": h.hexdigest(), "rawBytes": size,
          "archiveEncoding": "gzip", "metadata": metadata, "rows": rows,
          "parserVersion": "aws-price-list-gpu-csv/1"}
(OUT / "gpu-rows.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({"rawBytesHash": h.hexdigest(), "rawBytes": size, "gpuRows": len(rows),
                  "compressedBytes": raw.stat().st_size}))
