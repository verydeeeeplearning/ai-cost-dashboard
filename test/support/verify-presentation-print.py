from pathlib import Path
import json,sys,re,hashlib,uuid
import fitz
root=Path.cwd();manifest=Path(sys.argv[1]).resolve();assert manifest.is_relative_to(root/'output/pdf')
x=json.loads(manifest.read_text(encoding='utf-8'));rows=[];errors=[]
normalize=lambda text:re.sub(r'[\s,]','',text)
for r in x['rows']:
 path=Path(r['path']);document=fitz.open(path);text='\n'.join(p.get_text() for p in document)
 pdf=normalize(text);screen=normalize(r['screenText']);printing=normalize(r['printText'])
 for value in r['expected']:
  ok=normalize(value) in pdf and normalize(value) in screen and normalize(value) in printing
  if not ok:errors.append(dict(case=r['key'],value=value,inPdf=normalize(value) in pdf,inScreen=normalize(value) in screen,inPrintDom=normalize(value) in printing))
 pages=[]
 for i,p in enumerate(document):
  if i==0 or any(normalize(value) in normalize(p.get_text()) for value in r['expected']):
   png=path.parent/(r['key']+'-page-'+str(i+1)+'.png');p.get_pixmap(matrix=fitz.Matrix(1.35,1.35)).save(png);pages.append(str(png))
 rows.append(dict(case=r['key'],pdf=str(path),pages=len(document),rendered=pages,sha256=hashlib.sha256(path.read_bytes()).hexdigest(),expected=r['expected'],eventsAfterButton=r['eventsAfterButton']))
out=root/'docs/operations/customer-presentation-scenarios/verification-20261016'/('print-verification-'+str(uuid.uuid4())+'.json')
out.write_text(json.dumps(dict(manifest=str(manifest),manifestSha256=hashlib.sha256(manifest.read_bytes()).hexdigest(),rows=rows,errors=errors,note='자동 확인은 PDF 텍스트·실제 인쇄CSS DOM·화면 값 대사입니다. 함께 렌더링한PNG의 육안 검토 결과도 최종 보고서에 별도로 기록합니다.'),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(dict(output=str(out),cases=len(rows),errors=errors,rendered=[p for r in rows for p in r['rendered']]),ensure_ascii=False));sys.exit(1 if errors else 0)
