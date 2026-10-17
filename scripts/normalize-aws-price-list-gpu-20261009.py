"""별도 공식 PriceList snapshot을 작성하며 기존 웹 자료는 보존합니다."""
import datetime
import json
from pathlib import Path

base = Path('src/infrastructure/reference-data/public-economic')
out = base / 'aws-ec2-price-list-tokyo-20261009203134.json'
if out.exists():
    raise RuntimeError('기존 snapshot을 덮어쓰지 않습니다.')
native = Path('docs/operations/enterprise-decision-workflow/implementation-20261010/native/aws-price-list-20261012')
source = json.loads((native/'gpu-rows.json').read_text(encoding='utf-8'))
doc = json.loads((base/'aws-ec2-tokyo-gpu-2026-10-11.json').read_text(encoding='utf-8'))
at = datetime.datetime.fromtimestamp((native/'amazon-ec2-20261009203134-tokyo.csv.gz').stat().st_mtime,datetime.timezone.utc).isoformat(timespec='milliseconds')
doc.update(revisionId='aws-ec2-price-list-tokyo-20261009203134', sourceLocation=source['sourceLocation'], rawBytesHash=source['rawBytesHash'],rawByteLength=source['rawBytes'],observedAt=at,retrievedAt=at,parserVersion='aws-price-list-gpu-csv/1')
for row in doc['configurations']:
    matches = [r for r in source['rows'] if r['Instance Type']==row['instanceType'] and r['CapacityStatus']=='Used' and r['MarketOption']=='OnDemand' and r['operation']=='RunInstances' and r['StartingRange']=='0' and r['EndingRange']=='Inf']
    if len(matches)!=1:
        raise RuntimeError('명시된 정상 가격행이 유일하지 않습니다.')
    r=matches[0]
    if str(row['gpusPerUnit'])!=r['GPU'] or str(row['vcpus'])!=r['vCPU']:
        raise RuntimeError('기존 공식 P5 구성과 원문 GPU/vCPU 수가 일치하지 않습니다.')
    row.update(rawRate=r['PricePerUnit'],rateCode=r['RateCode'],rawLocation='SKU:'+r['SKU'],sku=r['SKU'],capacityStatus=r['CapacityStatus'],marketOption=r['MarketOption'],operation=r['operation'],effectiveDate=r['EffectiveDate'])
doc['reuseAssessment']={'policyVersion':'aws-price-list-purpose-review/1','basis':'documented_price_list_internal_use','evidenceLocation':'https://docs.aws.amazon.com/aws-cost-management/latest/APIReference/Welcome.html','permissions':{'read':'allowed','store':'allowed','process':'allowed','internal_report':'allowed','external_report':'unconfirmed','redistribute':'unconfirmed'},'attribution':'Amazon Web Services official Price List Bulk API, immutable Tokyo EC2 version 20261009203134; P5 configuration is referenced separately from the official P5 page. Internal scenario estimates only.','restrictions':['Informational public prices are not a customer quote or capacity commitment.','No public redistribution or external report permission is asserted.','Electricity has no separately priced component; adding a separate facility power estimate to the same rented instance is prohibited.','EffectiveDate identifies the captured price row; no future expiry or actual customer application period is asserted.']}
out.write_text(json.dumps(doc,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(out)
