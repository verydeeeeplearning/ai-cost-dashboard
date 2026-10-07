# 고정 공개 가격의 계획 원장 연결

기존 원장 생성·정정 POST에 선택 `publicRates`를 받는다. 각 항목은 `evidence/quantity/servicePeriod/cashDate/recognitionPolicy/ownerRole/scope/taxRecoverable`만 받으며 `lines`에는 기존 수동 행을 둔다. 서버는 저장된 공개 가격 원문·근거·업무 적용 개정에서 고정 `referenceRevisionId`를 해석하고 단가·분모·원통화·원천 키를 만든다. 클라이언트의 단가·계산 금액·관측 라벨은 거부한다. 같은 가격 식별자를 중복 채택할 수 없다. 지원 항목은 토큰·요청·GPU시간/월·좌석월이며 구매/자본 계획은 별도 계약이다.

계획 수량은 합성 가정이므로 `public_rate_estimate/mixed/official_price/syntheticDependency:true`다. 효력일·가격 조건·기간 적용이 미확인이면 단가 곱을 `unknown.knownPartial`로 보존한다. 원통화가 보고 통화와 다르면 경계에 고정한 환율을 서버가 적용한다. 현재 가격 포인터는 읽지 않는다. 저장소는 고정 원문·해시와 수량/단가/분모/금액/분류를 다시 대사한다. 신규 저장과 성공 replay는 현재 read/process/internal_report 권리를 확인하고 과거 조회는 read만 소급 확인한다. 조회·저장·감사·멱등 포트는 기존 production transaction에 연결한다.

실제 catalog+고정 근거+production UoW+HTTP+disk PGlite에서 합성 단가6.88USD×720GPU시간=4953.6USD 저장,9000USD 위조 거부,process 회수 후 replay403/과거 read200을 검증했다. TC preview→freeze→strict 복원과 source/price ID manifest도 확인했다. 입력 자료는 합성 fixture이며 고객 청구와 외부 권리 인수가 아니다. 공개 단가 모듈의 missing-module RED를 먼저 확인했으며 연결 뒤 권리403/기존freeze id 응답을 잘못 기대한 시험 oracle를 교정했다. 제품의 권한 검사를 완화하지 않았다.

18시험 전체(원장HTTP12+공개 가격단위6) PASS 후 TC 고정 경로를 보강해 해당1시험을 다시 검증했다. E02 신규132와 E06 신규105도 현재 통합에서 재검증했다. [실행 및 원본 bytes 증거](verification.json)는 source 변경·국소 시험·전체 gate·원본 native coverage SHA를 구분한다. 전체55/180,공개 가격 선택 UI,엔진/billing 자동 투영,공유 배부,조직FX,실고객을 이 결과로 완료 처리하지 않는다. source95fe와 보관a57 엔진은 바뀌지 않았으며 SQL 이행도 추가하지 않았다.
