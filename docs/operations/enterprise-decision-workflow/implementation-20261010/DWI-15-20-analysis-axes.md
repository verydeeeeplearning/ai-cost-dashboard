# DWI-15/20 고정 축 분석 구현 기록

## 범위와 고정 계약

임금 배율·환율·GPU 처리 용량 이용률과 G03 가정 조합을 별도 고정 정책에 연결합니다. 정책 준비는 명시 POST이며 정상 E02 원천·권리·상태·원문 저장 명령을 사용합니다. GET은 저장하지 않습니다. 입력은 기존 고정 평가와 모델 hash이며 원천 JSON·가격·공수·처리량을 클라이언트에서 받지 않습니다.

서버 정책 `company/customer-support-analysis-axes/1`은 임금 배율 0.9/1/1.15, USD/KRW 범위 1200~1800, 이용률 0.2/0.65/0.9와 낮음·기준·높음의 명시 조합을 선언합니다. 이 값은 합성 회사의 가정이며 공개 통계의 신뢰구간이 아닙니다. 원래 평가·모델·선택·원장·TCA는 바꾸지 않습니다.

- 임금 축은 확인된 인건비 구성만 변경합니다. 다른 고정 환율을 다시 적용하지 않습니다.
- FX 축은 원래 USD인 공개 비용 구성만 변경합니다. KRW 임금을 전체 비용과 함께 환산하지 않습니다.
- GPU 용량은 별도 합성 선언 정책에 따릅니다. 정확한 native TCA 구성·대안·업무·기간을 고정하며 임대 가격·청구시간·GPU 수에서 처리량을 역산하지 않습니다.
- G03은 허용 조합 ID를 받습니다. 내부 순번을 실제 수요로 기록하지 않고 각 점에 수요·임금·환율·이용률·조합 ID를 별도로 보존합니다. 점 사이 연속 구간·교차점·추천은 만들지 않습니다.
- 원가가 미확인이면 전체 비용과 비교 판정은 미확인입니다. 확인된 USD 임대 부분합을 변경해도 전체 원가·현금 편익으로 승격하지 않습니다.

## 정상 저장과 현재 접근

새 job은 고정 정책 evidence ID/hash와 원래 model source manifest hash를 입력에 포함합니다. 같은 command ID의 다른 정책 pin은 충돌합니다. 현재 권리와 원문 보존 여부를 준비·실행·조회·재전송 때 다시 검사합니다. 정책 읽기 권리 회수는 403으로 반환하며 비공개 원문과 이전 금액을 반환하지 않습니다.

receipt 재현은 저장된 `componentScope`를 신뢰하지 않습니다. 고정 원장과 TCA를 다시 읽어 scope·기간·원문 hash·금액 구성과 대사한 뒤 같은 계산을 재실행합니다. Source helper는 애플리케이션 leaf이며 DB 패키지를 가져오지 않습니다.

신규 0078 migration은 기존 job/receipt 검증 함수에 새 엔진 분기를 추가합니다. 기존 0~77 SQL·snapshot과 기존 분석 artifact는 보존합니다. 새 원본 묶음 검사기는 공통 `check:static`과 `decision:analysis:artifact:check`에 연결했습니다.

## 확인한 결과

| 기록 | 실제 결과 |
| --- | --- |
| `dwi15-20-axis-source-unit-01` | 고정 조회·현재 접근·도메인 10건 PASS |
| `dwi15-20-axis-search-red-01` → `green-01` | 조합 독립점 반례 RED → 5건 PASS |
| `dwi15-20-axis-contact-red-01` → `green-01` | 경계 접점 누락 RED → 문서 왕복 포함 9건 PASS |
| `dwi15-20-axis-단일축보존-RED-01` → `GREEN-01` | 임금 기준점에서 GPU 비용 1000을 2200으로 재환산한 오류 RED → 10건 PASS |
| `dwi15-20-axis-sql-red-01` | E02 정상 준비 후 새 SQL 배열 append 오류. 원본 SQL·journal·snapshot·hash를 별도 native 폴더에 보존 |
| `dwi15-20-axis-sql-green-02` | 실제 첫 job/receipt 저장 PASS 이후 HTTP JSON과 Money 객체를 직접 비교한 assertion 오류 |
| `dwi15-20-axis-sql-green-03` | 임금·FX 정상 저장 PASS 이후 정확한 GPU TCA가 없는 fixture의 미준비 상태 확인 |
| `dwi15-20-axis-정상저장-GREEN-04` | 임금·FX·G03 정상 경로 PASS 이후 권리 회수 GET의 부적절한 422 확인 |
| `dwi15-20-axis-정상저장-GREEN-05` | 단일 test에 fixture 준비를 함께 넣어 30초 timeout. 기준 변경 없이 준비를 beforeAll로 분리 |
| `dwi15-20-axis-정상저장-GREEN-06` | 단일 실제 SQL fixture PASS, 52.75초, fixture 종료/DB0 |
| `dwi15-20-axis-범위최종-GREEN-02` | 도메인·정책·문서 codec·현재 접근 4개 파일 16건 PASS |
| `dwi15-20-axis-실제GPU-GREEN-01` | 정상 GPU 근거 이후 정책 준비 422. 시험 시각이 기존 planning 시각으로 남은 불일치를 확인했고 fixture를 닫음 |
| `dwi15-20-axis-원본검사-최종-01` | 새 엔진 원본 30개 파일 대사 PASS. artifact hash `26e483ad545bde266fd1681d8d289602f74b895d2cb2d90e49b815a75ec302d5` |
| `dwi15-20-axis-실제GPU-GREEN-02` | 준비 200·job 202 이후 receipt 저장 500. JSON 금액을 Money로 복원한 뒤 재검증하는 codec 경계를 확인 |
| `dwi15-20-axis-금액재검증-GREEN-01` → `GREEN-02` | 금액 복원 재검증 반례 실패 후 Money의 정확한 amount 문자열·currency만 대사하여 3건 PASS |
| `dwi15-20-axis-실제GPU-GREEN-03` | codec 경계 통과 후 단일 시험 30초 timeout. 기준을 유지하고 원천 준비를 beforeAll로 분리 |
| `dwi15-20-axis-실제GPU-GREEN-04` | 실제 GPU·FX 두 축 job/receipt/GET 단일 SQL fixture PASS. Vitest 57.16초, runner 65.37초, fixture 종료/DB0 |

GREEN06은 임금·FX·G03의 E02 준비→job→receipt→GET, 동일 재전송, 409 충돌, GPU 미준비 409·무쓰기, 원래 모델 불변과 정책 권리 회수 403·비공개·무쓰기를 확인했습니다. 모델1~3·과거 `none`/`monthly_demand`·archive의 전체 회귀와 브라우저·복원 검증은 root의 통합 기록으로 별도 판정합니다.

GPU GREEN04는 정상 공개 가격·고정 환율→회사 GPU 대안→provider 원장·TCA·안건→고정 분석 모델→별도 용량 E02→GPU·FX 분석 job→receipt→조회까지 확인했습니다. 용량은 명시 정책의 구성 한 벌·월 160시간·시간당 1000요청으로 고정하며, 가격 원천의 8GPU·청구 120시간에서 추론하지 않습니다. 전체 원가와 비교 가능성은 unknown으로 유지합니다. 확인된 USD 임대 부분합 8256에 선언 환율 1200·1800을 적용한 9907200·14860800 KRW를 독립 기대값으로 확인했습니다. GET 무쓰기, 원래 모델·원장·TCA hash 보존과 엄격 codec 왕복도 확인했습니다.

최종 대사 파일은 [원본 hash 목록](dwi15-20-axis-source-manifest-20261012.csv)입니다. 63개 경로에 신규 엔진·명령·codec·시험·0078과 재사용 helper를 포함합니다. 공통 journal·package와 다른 담당자의 helper는 실행 당시 참고 hash이며 그 담당자의 후속 변경 소유권을 바꾸지 않습니다. 기존 0~77과 과거 artifact는 수정하지 않았습니다. 0078과 신규 엔진 원본은 이 결과를 기준으로 고정합니다.

브라우저의 실제 Next 여정, 복원 후 0078 함수, 전체 품질 명령과 전체 카드 완료는 root 통합 기록으로 별도 판정합니다. 이 시험만으로 전체 완료를 표시하지 않습니다. 실제 고객 연결·구매·지급·실현 편익은 수행하지 않았습니다.
