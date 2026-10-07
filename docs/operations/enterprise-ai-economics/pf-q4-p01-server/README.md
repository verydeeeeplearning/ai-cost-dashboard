# PF-Q4 실제 저장 실행과 출력 화면 P01

이 문서의 **P01은 출력 화면 ID**다. 기존 TC 수용 기준 P01(공급자·지역·SKU별 후보 identity)과 다른 이름 공간이며 이 시험을 그 기준의 PASS로 사용하지 않는다. 관련 A4 기준 U05의 서버 범위를 보강하지만 브라우저·전체 기준 판정은 별도다.

A 400만원/3600분, C 300만원/1800분, S 300만원/2400분을 세 개의 독립 합성 업무·안건·평가로 정식 migrations의 PGlite에 저장했다. 서버가 ID·개정·hash·원천 사건을 생성하고 C의 S 의존을 고정한다. 조합의 현금 한도1000만원·공수 한도9600분·품질0.9 가정을 저장한 뒤 실제 portfolio HTTP preview/freeze를 호출했다. 선택·승인·예산 사건은 0건이며 고객 품질 관측이나 실현 성과를 추가하지 않았다.

실제 고정 조합은 **현금1000만원, 7800분/130시간, 직접비 참고, 품질/제약미확인**이다. A/C/S 원천 사건은3개이고 자기 조합+3안건의 engine ref/fingerprint가 같다. 현금 외의 기간 원가를 미확인으로 표시한다. 공개 가격은 이 PF-Q4 합성 비용의 출처라고 주장하지 않는다. 이 사례는 C 내부에 S를 한 번 더 넣는 중복 대조가 아니며, 동일 경제 사건의 중복 제거는 기존 독립 domain/저장 회귀 범위다.

실제 생산 읽기 UoW→고정 report→Chromium A4 PDF→Python PDF parser를 실행했다. 화면 P01에 품질·기술 실측미확인과 연결한 고정 입력 목록이 없던 제품 RED를 보존하고 표시를 추가했다. 현재 조합을 A+S로 정정해도 과거 report의 document/manifest/hash와 1000만원·130시간 출력은 그대로다. restricted report는 document=null이다. 기존 네 형식 실제 PDF·렌더링 뒤 권리회수403·GET무쓰기·고객 모드 demo복귀 거부도 재검증했다.

최종 2파일7시험 PASS(2026-10-07 21:25:57.280~21:26:35.542 UTC,37.38초), 전체타입/소유3파일lint0경고/arch/static/생산build를 실행했다. [quality.json](quality.json)은 각 명령·exit·native로그 hash를 제공한다. 최초 fixture의 UUID canonical 정렬, PDF parser newline, 자기 실행+3안건 ref 수 교정은 제품 표시 RED와 구분했다.

[artifact-manifest.json](artifact-manifest.json)에 최초 출력 및 별도 fixture의 head정정 후 출력 각6페이지 PDF·첫 페이지 PNG·native report/parser JSON8개의 raw SHA256/크기를 고정했다. 각 run은 독립 DB fixture이므로 서로 같은run이라고 비교하지 않는다. 같은 fixture 안에서 head정정 전후 report 전체가 일치하고 PDF 산술·fingerprint가 보존되는 것을 시험 assertion으로 확인했다. 최초 첫 페이지를 육안 확인했고 읽기 쉬운 한국어·현금/기간원가 구분·공수/실측미확인·고정 식별자와 A4 레이아웃을 확인했다.

S08/S09에서 이 fixture를 실제 클릭해 저장·재방문·P01 다운로드·뒤로가기하는 여정과 UI helper의 바이너리 전달은 후속이다. 영구 export receipt/로컬 공유·canonical 승인/예산 양성은 이 사례와 별도로 검증해야 한다. 이 P01은 계획대로 품질미확인·승인전이며 승인 양성 사례로 바꾸지 않는다. 180전체/실제고객/운영/배포 완료를 선언하지 않는다.
