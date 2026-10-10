# DWI-14 공개 임금 모델과 부분 원장의 SQL 검증

상태는 `in_progress`입니다. 새 `0069_decision_model_public_labor`는 기존 migration을 수정하지 않고 모델 v2와 공개 임금 부분 원가의 검증을 추가합니다. 모델 v1·source1의 계산은 유지합니다. UI·전체 품질·운영 적용 완료를 뜻하지 않습니다.

## 고정 모델과 출처

`analysis_model_validate`는 v1/v2 형식·manifest·payload hash, 고정 평가·case·대안·운영 개정의 기존 검사에 공개 임금 검사를 추가합니다. v2에서는 선택한 각 대안에 laborBasis가 정확히 하나 있어야 하며, 실제 운영 개정의 단일 역할과 case의 서비스·기간이 같아야 합니다. 원통화는 KRW입니다. sourceRevision은 실제 공개 등록 UUID이며 MOEL revision·정규화 hash의 sourceSchema marker, publisher와 명시 문서 ID가 일치해야 합니다.

reference와 source metadata는 보존한 공식 MOEL 스냅숏의 값·단위·모집단·관측 기간·출처·사용권·원문 hash와 정확히 대조합니다. basis pinHash는 기존 어댑터의 `decision-analysis-public-labor/1` 계약으로 검증합니다. 선택한 대안·역할·통계값·기간·source를 바꾼 뒤 basis·model manifest·payload를 모두 다시 해시해도 거부합니다. 현재 사용권 검사는 기존 애플리케이션의 같은 transaction 경로가 담당하며 현재 권리 개정을 불변 pin에 넣지 않습니다.

`analysis_job_validate_result`는 기존 결과 무결성 검사를 보존하고 고정 모델 policy v2를 허용합니다. sensitivity 결과는 같은 조직·모드·평가·모델 manifest와 modelPolicy·입력 모델·정책에 연결되어야 합니다.

## 임금 부분 원가

`validate_tca_decision_model_source`는 source1/model1과 source2/model2를 구분합니다. source2도 laborBasis가 없는 대안은 기존 금액 계산을 사용합니다. 공개 임금을 채택한 대안의 인건비는 원래 월 임금 **4,205,000원 × 재계산한 근로 분수 ÷ (153.8시간 × 60)**에서 마지막 한 번만 12자리 half-even으로 반올림합니다. 중간 시간·분 단가를 반올림하지 않습니다.

새 `tca_model_rational12`는 큰 금액도 정확히 축척합니다. 최종 quotient를 `1e12`로 다시 나누면 PostgreSQL numeric의 기본 정밀도가 큰 금액의 소수를 줄일 수 있어 `0.000000000001`의 정확한 곱을 사용합니다. **343,946,033.810143042913원** 사례와 양수 tie의 even/odd를 실제 SQL에서 검증했습니다. 기존 `0068`의 Decimal 함수는 변경하지 않습니다.

personnel 행은 `EMPLOYER_BURDEN_UNCONFIRMED`, missingFields `['employerBurden']`, 확인된 임금 knownPartial을 가진 unknown입니다. 다른 확인 행은 calculated입니다. oracle는 확인한 직접비와 고정비의 부분합을 유지합니다. 미분류 고정비가 있으면 total은 `INCOMPLETE_COMPONENTS`와 `['employerBurden','fixedCostClassification']`로 반환하며 부분합은 확인된 직접비입니다. 명시 분류가 있어도 사용자 부담은 미확인입니다. source2의 tag, 공개 임금 설명, projection hash와 원가 상태·금액을 TypeScript 결과와 정확히 대조합니다. 경제적 사건 ID 규칙은 유지합니다.

현재 analysis artifact `f999b2b86fae790ee6816cb1c06d5a212f4b433277effc0c01038d9c4a3d0d99`는 source1/2를 허용합니다. 보존한 `2bfe763cd658eba67f9ddcd9f7219275b230ec6fd57b9dbc1442b35415f3c2cd`는 source1만 허용하며 source2를 구 artifact로 바꾸는 시도를 거부합니다. archive 생성과 런타임 dispatcher 연결은 root가 수행했습니다.

## 실행 증거

- `dwi14-labor-sql-green-04`: 실제 공개 임금 모델·unknown 부분 원장·후속 E2와 현재 권리 회귀 2건을 통과했습니다.
- `dwi14-labor-sql-green-05`: 신규 SQL tamper 5건, 위 애플리케이션 2건, 기존 model cost SQL 6건의 **3개 파일·13건**을 통과했습니다.
- `dwi14-labor-sql-green-06`: 보존한 2bfe source1의 실제 저장과 source2 구 artifact 치환 거부를 추가한 전용 SQL **6건**을 통과했습니다.

원가의 payload·전체 projection hash와 모델 basis·manifest·payload hash를 다시 만든 위조도 직접 SQL trigger가 거부합니다. 초기 v1 SQL alias 충돌, 새 ratio의 정밀도 차이와 시험 코드의 숫자 타입·자동 세미콜론 오류는 원인과 실행 로그를 보존했습니다. 임시 SQL 진단 DETAIL은 최종 migration에서 제거했습니다.

meta 0069는 table schema 변경이 없어 0068 내용을 유지하고 새 UUID·prevId를 연결합니다. journal에는 69를 한 건 추가하며 when을 이전보다 크게 유지합니다. source·migration·기존 원문 hash와 실행 증거는 `DWI-14-labor-sql/result.json`에 기록합니다. 기존 migration·MOEL 원문·다른 작업자의 변경, 고객 연결 보류와 운영 환경을 보존했습니다. commit/push는 수행하지 않았습니다.
