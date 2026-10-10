# DWI-20 고정 수요·운영 모델과 G05 작업 연결

## 구현 결과

시스템에 저장한 합성 기업의 업무량·공수·운영 모델과 실제 공개 가격에서 서버가 수요 민감도 모델을 조립합니다. 기존 `enterprise_operating_records/revisions`, 측정 정의·원문 근거와 불변 개정을 재사용합니다. 0066의 `enterprise_analysis_models`는 안건·고정 평가·대안·운영 개정·공개 참조를 연결한 불변 문서만 추가합니다. 기존 운영 숫자를 별도의 입력 화면에서 다시 받지 않습니다.

서버가 받는 모델 고정 명령은 원천 개정 ID, 대안 연결, 계획 수요 범위, 기간 환산 계수와 `snapshot_reference` 적용 가정입니다. 기간·통화는 고정 안건에서 읽습니다. 클라이언트가 금액, 공개 URL, 임의 엔진을 넘기는 계약은 없습니다. 기존 analysis job schemaVersion 2의 `sourceManifestHash`가 모델을 고정하므로 job의 일반 입력 형식은 바꾸지 않았습니다.

G05는 고정 운영 가정에 따른 직접비 계획 곡선입니다. 실제 청구 추이, 전체 TCA, 품질·용량 충족이나 대안 추천으로 표시하지 않습니다. 최소 두 대안의 운영 원천이 있어야 고정합니다. 자료가 없는 GPU 대안은 전체 대안 ID 목록에 남고 `operating:null`, `fixedCash:null`, `capacity:unknown`을 유지합니다. 자료가 있는 기준안·API 후보의 곡선은 계산하며 GPU의 비용과 교차는 미확인으로 남깁니다.

## 가격·환율·근거 고정

공개 가격은 등록한 실제 Google Gemini 고정 snapshot을 읽고, 현재 공개 자료 권한과 출처 상태를 검사합니다. 가격의 계약 효력 기간은 미확인 상태이며, `temporalPolicy:snapshot_reference`를 명시해 계획 곡선에 적용합니다. 공개 원단가의 관측일·취득일·라이선스·귀속 표시와 제외 비용은 `publicSources` 및 공개 snapshot 지문에 보존합니다.

공개 USD 토큰 단가만 고정 ECB 환율로 KRW에 한 번 환산합니다. 국내 인건비와 추가 고정비는 저장된 KRW를 유지합니다. 모델의 계산 통화는 KRW이고 계산기의 FX는 1입니다. `publicConversion`에는 원단가·단위 수량·원통화·실제 고정 환율·환산 결과·적용 횟수와 Decimal 12자리 half-even 규칙을 기록합니다. FX 축을 바꾸는 분석은 이번 범위가 아닙니다.

추가 고정비는 기존 운영 pricing에서 고정 현금 유출로 옮깁니다. 운영 항목의 additionalCost에는 중복 계산을 막기 위한 0을 사용합니다. 미확인 추가 비용을 0으로 만든 것이 아닙니다. 고정 현금 근거가 없거나 원천의 기간·통화·대안이 맞지 않으면 저장을 거부합니다.

## 권한·불변성·실행

최초 모델 저장과 `enterprise.analysis_model_fixed` 감사는 같은 transaction에서 실행합니다. 같은 평가에 같은 선택을 요청하면 기존 모델을 반환하고, 다른 선택은 거부합니다. 멱등 재전송은 현재 쓰기·처리 권한을 다시 검사하며 저장이나 감사를 추가하지 않습니다.

모델 조회는 두 번의 새 read snapshot에서 고정 평가와 전체 운영·공개 원천의 현재 읽기 권한을 확인합니다. 새 계산은 시작 전과 반환 전에 처리 권한도 확인합니다. 공개 처리 권한만 회수한 경우 기존 결과 읽기를 유지하고 새 계산을 거부합니다. 공개 자료의 읽기 권한 회수·철회는 별도의 읽기 제한으로 유지합니다.

해시를 다시 계산한 문서도 원천과 대사합니다. 실제 저장된 운영 업무량·공수·인건비·고정비와 고정 공개 단가·환율로 모델의 조립값을 다시 확인합니다. 결과는 strict 중첩 codec과 보관 엔진 재현을 거치며, 결과의 source model과 policy가 job이 사용한 모델과 같아야 합니다. 원천을 정정해도 이전 고정 모델과 결과는 바뀌지 않습니다. GET은 저장하지 않습니다.

## 시험 근거

| 실행 | 결과 | 확인 내용 |
|---|---|---|
| dwi20-model-codec-red | 1건 실패 | 실제 G05 문서가 기존 job codec의 ENGINE_VERSION_UNAVAILABLE로 차단됐습니다. |
| dwi20-model-codec-green | 1건 통과 | 실제 G05 문서의 strict 결과 읽기를 열었습니다. |
| dwi20-model-codec-regression | 3파일 8건 통과 | G05 codec, 기존 비용 그래프의 변조 탐지, workflow v1 schema를 확인했습니다. |
| dwi20-model-jobs-regression | SQL 6건 통과 | 기존 비용 그래프 job의 lease·재시도·취소·rollback·권한 경계를 유지했습니다. |
| dwi20-model-sql-green03 | SQL 3건 통과 | 실제 원천·공개 snapshot·모델 POST·G05 job 결과 저장, 원천 정정 후 불변성, 처리 권한 회수를 확인했습니다. |
| dwi20-model-scoped-final | 3파일 6건 통과 | 최종 포맷 뒤 SQL 부정 경계와 codec·감사를 함께 확인했습니다. |
| dwi20-model-format / dwi20-model-lint | 통과 | 담당 파일의 포맷과 lint를 확인했습니다. |

최종 SQL 시험에서는 저장 인건비 400 KRW를 401로 바꾸고 모든 모델 해시를 다시 만든 문서, 안건과 다른 기간으로 바꾸고 정책·모델 해시를 다시 만든 문서를 거부했습니다. 두 문서는 strict codec과 자체 해시를 통과했지만 실제 원천·안건 대사에서 실패했습니다. customer/demo 범위 교차 조회도 거부했습니다. 모델 조회와 멱등 권한 재검사 전후의 저장·감사 행 수는 같았습니다.

초기 `dwi20-model-sql-red`는 fixture의 미래 시각과 원천 권리 validFrom이 맞지 않아 시험 준비 단계에서 실패했습니다. 이를 제품 G05 RED 성공 근거로 쓰지 않습니다. 실제 조립 과정에서는 scenario_range에 통계 구간 전용 method를 넣은 오류, SQL 관계 이름 오류와 manifest key/value 누락을 발견해 수정했습니다. SQL의 엄격한 검사와 순수 계산기는 완화하지 않았습니다. 진단 wrapper는 제거했습니다.

root의 `dwi20-http-green-06`은 실제 HTTP 통합 1건 통과 기록입니다. quality 담당의 `dwi19-quality-planning-green-11`은 실제 원문·측정 정의·운영 저장을 포함한 planning fixture 21건 통과 기록입니다. root의 브라우저 검증과 전체 품질 검사는 별도 통합 기록으로 관리합니다. 원본 로그와 result는 `native/`에 보존합니다.

## 남은 범위

직접비 계획 곡선과 고정 FX를 지원합니다. 전체 TCA 민감도, 다른 분석 축, 미확보 GPU의 운영·자원 모델, 실제 PostgreSQL의 다중 client 경쟁 검증과 자율 job consumer는 남아 있습니다. 실제 고객 연결과 운영 반영은 수행하지 않았습니다. DWI-15/20 전체 완료를 뜻하지 않습니다.
