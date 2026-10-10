# DWI-16 모델 비용 SQL 저장 경계

0068은 sourceDecisionModel v4 비용 행을 실제 TCA 저장소에서 허용합니다. 새 표나 컬럼을 추가하지 않고 cost line version CHECK를 1·2·3·4로 확장합니다. 모델 원천이 없는 기존 v1·v2·v3와 legacy는 이전 검사 함수로 위임합니다. 원래 0062 migration은 수정하지 않습니다.

DB는 실제 고정 모델과 원래 평가 E0, 안건·대안 개정의 조직·mode·기간·통화·본문 hash를 대조합니다. JSON의 정확 키와 원천 형식을 확인하고 기준 수요·재시도·공수·token·고정비를 계산합니다. 곱셈과 나눗셈마다 Decimal과 같은 12자리 half-even 규칙을 적용합니다. 기존 tca_service_decimal_text와 quotient/remainder 산술 패턴을 사용합니다. 계산 금액과 전체 대안 projection hash가 다르면 INSERT를 거부합니다.

분류한 고정비는 네 번째 행을 저장합니다. 분류가 없으면 원래 고정비를 unclassifiedFixedCost로, 전체 합계를 unknown/knownPartial로 보존한 projection hash를 재현하고 확인한 세 행만 저장합니다. GPU처럼 모델 원천이나 용량 근거가 없는 대안은 숫자 행으로 승격하지 않습니다. 현 서버가 조립하는 capacity=not_applicable 모델이 대상이며 별도 자원 용량 모델은 SQL에서 명시적으로 거부합니다.

원천의 분석 artifact는 현재 2bfe763cd658eba67f9ddcd9f7219275b230ec6fd57b9dbc1442b35415f3c2cd만 새 저장에 허용합니다. root가 이전 72a3 artifact를 보관했으며 해당 artifact의 native 저장 기록은 없습니다. 경제사건 ID는 model.sourceManifestHash, alternativeRevisionId, rowKind로 정합니다. 분류나 projection hash를 바꿔 같은 원천을 새 경제사건으로 위장할 수 없습니다.

전용 fixture는 실제 운영 원천·공개 가격/환율·고정 모델을 저장한 뒤 codec과 application reader를 우회하여 PGlite에 직접 INSERT합니다. payload hash뿐 아니라 금액과 projection hash까지 다시 만든 위조, 없는 모델/E0/안건/대안, GPU 미확인 승격, scope·mode·기간·통화, 미등록 JSON 키와 모델에 없는 분류 근거를 거부하는 시험을 포함합니다.

RED는 dwi16-v4sql-red에서 v4 저장 거부와 decimal SQL 함수 부재를 확인했습니다. GREEN04는 5개 SQL 시험을 통과했습니다. 최종 경제사건 ID 검사와 기존 버전 저장 회귀 결과는 result.json에 기록합니다. 실제 PostgreSQL·운영 DB·고객 연결·배포는 실행하지 않습니다. Native producer와 TCA→새 workflow 평가 및 화면 통합은 별도 담당자가 검증하며 이 문서는 DWI-16 전체 완료를 주장하지 않습니다.

추가 직접 SQL 회귀는 dwi16-v4sql-duplicate-green01에서 6개 시험을 통과했습니다. 분류 전후 같은 input_tokens 행은 projection hash와 sourceLineKey가 달라도 경제사건 ID가 같습니다. 각 비용 행의 실제 v4 저장 검증을 통과시킨 뒤 같은 원장의 두 번째 membership INSERT가 23505/ux_tca_member_event로 거부됐습니다. 전체 transaction 롤백 후 비용 행 수가 바뀌지 않는 것도 확인했습니다. 이 추가 작업은 시험과 전용 fixture만 보완했으며 0068·schema·producer runtime은 변경하지 않았습니다.
