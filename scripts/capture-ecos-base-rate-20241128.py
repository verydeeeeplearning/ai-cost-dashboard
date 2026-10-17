"""공식 공개 sample의 단일 통계 관측을 보존합니다. 계정·키 설정은 없습니다."""
import datetime
import hashlib
import json
from pathlib import Path
import urllib.request

url='https://ecos.bok.or.kr/api/StatisticSearch/sample/json/kr/1/10/722Y001/D/20241128/20241128/0101000'
with urllib.request.urlopen(url,timeout=20) as response:
    raw=response.read(1024*1024+1)
if len(raw)>1024*1024:
    raise RuntimeError('통계 응답 크기 한도를 초과했습니다.')
data=json.loads(raw)
rows=data['StatisticSearch']['row']
if len(rows)!=1 or rows[0]['STAT_CODE']!='722Y001' or rows[0]['ITEM_CODE1']!='0101000' or rows[0]['TIME']!='20241128' or rows[0]['UNIT_NAME']!='연%' or rows[0]['DATA_VALUE']!='3':
    raise RuntimeError('공식 공표와 고정 계열·단위·기간이 일치하지 않습니다.')
native=Path('docs/operations/enterprise-decision-workflow/implementation-20261010/native/ecos-base-rate-20261012')
native.mkdir(parents=True,exist_ok=True)
target=Path('src/infrastructure/reference-data/public-economic/raw/ecos-base-rate-20241128.json')
if target.exists() or (native/'response.json').exists():
    raise RuntimeError('기존 원문을 덮어쓰지 않습니다.')
target.write_bytes(raw)
(native/'response.json').write_bytes(raw)
metadata={'sourceLocation':url,'retrievedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds'),'rawBytesHash':hashlib.sha256(raw).hexdigest(),'rawByteLength':len(raw),'seriesCode':'722Y001','itemCode':'0101000','frequency':'daily','observationDate':'2024-11-28','publicationDate':'2024-11-28','reportedValue':'3','unit':'annual_percent','publisher':'한국은행','licenseEvidenceLocation':'https://ecos.bok.or.kr/#/CustomerSupport/Notice/0000003136','licensePolicy':'ECOS 통계정보이용지침, 한국은행 작성 통계 한정, 출처 명시, 값 왜곡 금지','publicationEvidenceLocation':'https://www.bok.or.kr/portal/bbs/P0000559/view.do?menuNo=500783&nttId=10088270','actualCustomerRateConfirmed':False,'companyWaccConfirmed':False}
(native/'capture.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'rawBytesHash':metadata['rawBytesHash'],'rawByteLength':len(raw),'retrievedAt':metadata['retrievedAt']}))
