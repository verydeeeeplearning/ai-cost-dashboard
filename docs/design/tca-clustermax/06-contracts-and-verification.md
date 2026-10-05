# 통합 데이터와 API 및 검증 계약

이 문서는 4개 설계의 결합 지점을 정의한다. 기능별 화면이 다른 비용이나 근거를 사용하지 않도록 저장·읽기·계산·승인·내보내기를 같은 계약으로 연결한다. 기존 과거 결과를 보존하고 새 의미를 가진 입력에만 새 버전을 적용한다. 아래 경로·테이블·수치 제한은 구현을 위한 설계 제안이며 현재 구현됐다는 의미가 아니다.

## 1 계층별 책임

| 계층 | 재사용 | 추가 책임 |
| --- | --- | --- |
| domain | Decimal, Money, CostValue, 비용·용량·자격·비교 정책 | 비용 행·인식·배분, 공급 조건 적용, Goodput·결과 단위, 가치 중복·비교 정책 |
| application | 시나리오 준비, 계산 실행, 발행·실적 유스케이스와 포트 | TCA 준비·평가, 운영 근거 선택, 측정 자료 검증, 가치 평가·조정 |
| infrastructure | 수집·DB·원문 보관·해시·인증·HTTP | 신규 자료군 저장소, 첨부 추출, 벤치마크 확장 어댑터 |
| presentation | 기존 6개 메뉴, 공통 문맥, 보고·표·차트 | TCA 명세·공급 비교·운영 실험·성과 상태·측정 계획 |

도메인은 외부 패키지와 DB를 가져오지 않는다. 애플리케이션은 포트에 의존하고, DB 구현은 기존 `src/infrastructure/db` 아래에 둔다. 공개 API를 브라우저가 직접 조회해 최신 값으로 계산하지 않으며, 서버가 검증·발행한 버전을 사용한다.

## 2 집계 단위와 관계

| 엔터티 | 레코드 단위 | 핵심 참조 |
| --- | --- | --- |
| CostBoundaryRevision | 프로젝트·업무 범위의 비용 정의 개정 | 조직·기간·통화·인식·분류·배분 |
| TcaLedgerRevision | 경계 하나의 고정 비용 입력 집합 | 경계·원장 행·가격·환율 |
| CostLineRevision | 경제적 비용 사건의 특정 표현 | 원문 행·포함 관계·비용 계정 |
| AllocationRevision | 공유 풀과 대상의 배분 정책·가중치 | 비용 행·업무·단위·잔여 정책 |
| ProviderOfferingRevision | 구체 공급 상품·기간 조건 | 공급업체·SKU·지역·가격·구성 |
| OperationalAssessmentRevision | 평가기관의 특정 버전·대상 평가 | 원문·대상 범위·관찰 항목 |
| ApplicabilityRevision | 특정 근거를 특정 후보에 적용한 판단 | 후보 개정·근거 개정·차이·검토자 |
| BenchmarkObservationRevision | 원시 측정 행과 고정 해석 | 소스·실행·구성·지표·단위 |
| OutcomeDefinitionRevision | 업무 결과와 통과 조건의 정의 | 업무·단위·rubric·SLO·중복 정책 |
| MeasurementDatasetRevision | 결과·공수·장애 중 한 자료군의 확정 배치 | 원문·기간·범위·개정·매핑 |
| ValueClaimRevision | 독립된 가치 주장 개정 | 기준선·관측·환산·중복 그룹·증빙 |
| EconomicEvaluationRun | 예산·실제 비용·성과·가치의 고정 평가 | 모든 입력 자료 개정·정책·결과 해시 |

조직별 자료는 모든 FK에 organizationId를 포함한다. 공개 기준정보의 참조와 조직 데이터의 참조는 자료형으로 구분한다. 문서 ID 하나에 가변 최신 행을 넣지 않고 개정별 ID를 계산 입력에 고정한다.

## 3 데이터베이스 구조 제안

| 테이블군 | 주요 열 | 제약 |
| --- | --- | --- |
| cost_boundaries, cost_boundary_revisions | id, org_id, project_id, revision_no, payload, hash | 개정 불변, 조직 복합 FK |
| tca_ledgers, tca_ledger_revisions | boundary_revision_id, recognition_basis, source_refs, hash | 범위·통화 일치 |
| tca_cost_lines | ledger_revision_id, line_id, economic_event_id, payload, amount | 행 자연키 중복, 포함 관계 순환 검사 |
| tca_allocations | ledger_revision_id, pool_id, workload_id, rule_version, amount | 풀별 배분+미배분=총액 |
| provider_offerings, provider_offering_revisions | provider_id, canonical_key, validity, payload, hash | 식별 키와 개정 유일성 |
| operational_assessments | source_id, version, subject_scope, evidence_id, payload | 원문·적용 범위 필수 |
| evidence_applicabilities | evidence_revision_id, offering_revision_id, status, differences | 판단 개정, 이전값 보존 |
| benchmark_observations | source_result_id, raw_evidence_id, parser_version, metrics | 원시 ID+해석 버전, 단위·경계 |
| outcome_definitions | workload_id, revision_no, payload, hash | 정의 변경은 새 개정 |
| measurement_imports, measurement_records | kind, source, period, raw_hash, payload | 비용과 별도 자료군, 확정 후 불변 |
| measurement_dataset_heads | org_id, kind, dataset_key, revision_id, generation | 기대 generation의 원자 변경 |
| value_claims, value_claim_revisions | workload_id, baseline_id, state, payload, hash | 검토 이력과 경제적 효과 중복 그룹 |
| value_reviews | claim_revision_id, action, actor, evidence_ids, time | 검토 이력 추가만 허용 |
| economic_evaluation_runs | pinned_inputs, engine_version, fingerprint, result, result_hash | 같은 입력·엔진의 결정적 결과 |
| evidence_attachments | org/public scope, mime, bytes, hash, extraction_version | 첨부 원문과 추출물 분리 |

기존 billing·source evidence·계산 실행 테이블을 중복 구현하지 않는다. 표의 엔터티 중 기존 테이블로 의미를 정확히 표현할 수 있는 부분은 저장소 구현에서 재사용하되, 타입과 FK의 경계를 유지한다. 큰 자유 JSON에 모든 자료를 넣어 검증을 우회하지 않고 식별·권한·상태·해시 열은 명시적으로 둔다.

SQL CHECK는 금액·기간·상태 등 행 내 조건을 검증한다. 포함 관계의 순환, 배분 총합, 같은 조직 참조, 자료 버전 충돌 등 여러 행의 불변식은 트랜잭션 유스케이스에서 검증하고 DB 제약으로 가능한 부분을 함께 보호한다. 기존 적용 migration 파일은 수정하지 않는다.

## 4 공통 API 형태

조회·편집 API는 기존 route composition과 권한 검사를 재사용한다. 쓰기에는 `Idempotency-Key`와 `expectedRevisionId` 또는 `expectedGeneration`을 요구하고, 계산 요청에는 구체 입력 개정을 전달한다. 최신 포인터를 서버가 해석한 경우 그 결과 ID를 응답과 저장 입력에 고정한다.

```json
{
  "schemaVersion": 1,
  "projectId": "UUID",
  "boundaryRevisionId": "UUID",
  "ledgerRevisionId": "UUID",
  "offeringRevisionIds": ["UUID"],
  "applicabilityRevisionIds": ["UUID"],
  "outcomeDefinitionRevisionIds": ["UUID"],
  "operationalAssumptionRevisionId": "UUID-or-null",
  "expectedReferenceGeneration": 12
}
```

위 JSON은 필드 설명 예시이며 문자열 `UUID`를 실제 ID로 허용하는 스키마가 아니다. 실제 입력은 UUID 자료형을 검사하고, nullable 필드는 JSON null을 사용한다. 정의하지 않은 추가 필드는 거부한다.

| 제안 경로 | 메서드 | 동작 | 권한·결과 |
| --- | --- | --- | --- |
| `/api/projects/{id}/cost-boundaries` | GET, POST | 경계 목록·새 개정 | project.read, scenario.write |
| `/api/projects/{id}/tca-ledgers` | GET, POST | 원장 목록·초안 | 입력 성격에 따라 scenario.write 또는 billing.manage |
| `/api/tca-ledgers/{id}/revisions` | POST | 고정 명세 개정 저장 | 행·범위·포함·배분 검증 |
| `/api/tca-ledger-revisions/{id}/evaluate` | POST | 예상 TCA 계산 | 계산 가능 상태와 근거, 저장 선택 |
| `/api/provider-offerings` | GET | 공개 공급 상품·조건 | public 조회, org 조건은 인증 |
| `/api/operational-assessments` | GET | 공개 평가 근거 | 원문 이용 범위에 맞는 필드 |
| `/api/catalog/operational-assessments` | POST | 평가 후보 등록 | catalog.edit, 자동 발행 금지 |
| `/api/catalog/operational-assessments/{id}/publish` | POST | 검토한 공개 근거 발행 | catalog.publish·기대 generation |
| `/api/projects/{id}/provider-comparisons` | POST | 같은 문맥 후보 비교 | scenario.write, 비교 가능성 포함 |
| `/api/projects/{id}/outcome-definitions` | GET, POST | 결과 정의·개정 | project.read, scenario.write |
| `/api/projects/{id}/goodput-evaluations` | POST | 기술·업무·학습 시나리오 | 단위·표현·중복 손실 검증 |
| `/api/organizations/{id}/measurement-imports` | POST | 결과·공수·장애 자료 미리보기 | measurement.manage |
| `/api/measurement-imports/{id}/confirm` | POST | 검증 배치 확정·명시적 대체 | measurement.manage와 조직·자연키·generation 검사 |
| `/api/projects/{id}/value-claims` | GET, POST | 주장 조회·초안 작성 | 요약 project.read, 상세 value.read/write |
| `/api/value-claims/{id}/revisions` | POST | 주장 내용의 새 개정 저장 | value.write, 작성 가능 projection 검사, 검토 상태 변경 불가 |
| `/api/value-claim-revisions/{id}/reviews` | POST | 검토·재무 확인·반려 | value.review, 실제 증빙 필요 |
| `/api/projects/{id}/economic-evaluations` | POST | 고정 예산·자료 결합 평가 | billing.read·measurement.read·value.read의 필요한 조합 |
| `/api/economic-evaluations/{id}` | GET | 저장 평가 조회 | 결과 범위의 권한 검사 |
| `/api/economic-evaluations/{id}/export` | GET | CSV·JSON·보고서 | expectedFingerprint, 다운로드 시 권한 재검사 |

기존 `/api/calculations`와 승인 예산 경로는 유지한다. 새 시나리오 입력의 TCA 명세를 계산 실행에 포함할 때 새 엔진이 생성한 고정 결과를 같은 승인 경로로 전달한다. 실적·가치 평가 실행은 과거 예산을 바꾸는 동작이 아니다.

## 5 오류와 충돌

| 코드 | 발생 조건 | 복구 |
| --- | --- | --- |
| BOUNDARY_MISMATCH | 기간·범위·비용 기준 불일치 | 새 경계·공통 범위 명시 선택 |
| INCLUDED_COST_DUPLICATION | 같은 비용의 포함·별도 합산 중복 | 포함 관계 수정 |
| ALLOCATION_NOT_BALANCED | 배분+미배분과 풀 금액 불일치 | 잔여 배분·미배분 수정 |
| LOSS_ALREADY_APPLIED | 이미 반영한 손실 재적용 | 적용 차원 검토 |
| MEASUREMENT_NOT_APPLICABLE | 구성·단위·분모 불일치 | 다른 근거 선택 또는 참고로 유지 |
| JOINT_RATE_UNAVAILABLE | 동시 통과율 근거 없음 | 요청별 자료·명시적 가정·경계값 선택 |
| OUTCOME_COHORT_OPEN | 최종 결과·후속 비용 미완결 | 기간 운영 비율 또는 이후 평가 |
| VALUE_DOUBLE_COUNT | 같은 경제적 효과 중복 | 대표 주장·관계·조정 선택 |
| NETTED_COST_UNMAPPED | 편익에서 차감한 비용 대응 없음 | 같은 비용 행 근거 연결 |
| STALE_REFERENCE_GENERATION | 동시 발행으로 현재 자료 변경 | 새 현재 자료 확인, 재요청 |
| FINGERPRINT_CHANGED | 화면과 내보내기의 자료가 다름 | 원래 저장 실행 또는 새 평가 선택 |
| SOURCE_STALE | 원문 효력·연령 정책 위반 | 새 자료 확인 또는 역사적 평가 선택 |
| UNSUPPORTED_SCHEMA_VERSION | 새 입력을 구형 클라이언트가 읽음 | 지원 클라이언트 사용, 필드 삭제 금지 |

권한 없음과 타 조직 자원 조회는 기존 프로젝트의 비노출 정책을 따른다. 잘못된 입력은 422, 버전 충돌은 409, 인증·권한 오류는 기존 401/403/404 정책을 따른다. 원문·비밀 값·SQL 오류를 사용자 오류 응답에 포함하지 않는다.

## 6 버전과 불변성

현재 ScenarioInput의 schemaVersion 3·4·5·6과 구형 해시를 보존한다. TCA·운영·결과 정의를 실제 채택한 새 입력에만 ScenarioInput schemaVersion 7을 부여하는 안을 제안한다. 기존 입력에 빈 배열·기본 가정을 삽입하지 않는다. 계획 계산의 신규 결과는 `ai-cost-dashboard/result`의 ResultDocument version 3이며, 구형 ResultDocument version 1·2의 재생성 결과와 해시는 유지한다. 실제 비용·성과·가치의 결합 결과는 별도 형식 `ai-cost-dashboard/economic-evaluation`, EconomicEvaluationResult version 1이다.

### 6.1 버전별 연결 계약

| 계약 | 새 버전의 대상 | 변경·검증 지점 | 구형 호환 |
| --- | --- | --- | --- |
| ScenarioInput schemaVersion 7 | TCA 계획과 채택한 공급·운영·결과 정의 | [DTO](../../../src/application/dtos/scenario-input.ts#L41), [입력 스키마](../../../src/infrastructure/persistence/scenario-schema.ts), [정규화](../../../src/application/scenario/normalize-scenario-input.ts), 시나리오 준비·개정 해시·계산 키 | 새 의미를 쓰지 않는 입력은3~6 유지 |
| ResultDocument version 3 | 계획 TCA·현금 예산·근거·조건 결과 | [결과 DTO](../../../src/application/dtos/result-document.ts#L19), [결과 스키마](../../../src/infrastructure/persistence/result-document-schema.ts), [결과 매퍼](../../../src/application/mappers/result-document.ts), 결과 해시·보고·CSV | 기존 version1·2 매퍼의 출력 바이트·해시 유지 |
| EconomicEvaluationResult version 1 | 승인 예산과 실제 자료·가치의 결합 | 신규 평가 DTO·스키마·저장소·내보내기·dataFingerprint | 계획 ResultDocument와 다른 형식 식별자 |
| 공유 URL | 공개 계획 입력에 한정 | [URL codec](../../../src/infrastructure/persistence/url-share-state-codec.ts#L149)의 지원 시나리오 목록, 공유 입력 스키마, 크기 제한·범위 검사 | outer SHARE_STATE_VERSION은 봉투 구조가 같으면 유지, 내부 ScenarioInput7만 확장 |
| 내부 고정 보고·승인 | ResultDocument3의 지정 예산 투영 | 저장 실행 읽기·승인 스냅숏·completeness 검사 | 기존 승인 금액을 재생성하거나 다시 해석하지 않음 |
| DB 버전 열 | input_schema_version7·result_schema_version3 | [현재 projects 스키마](../../../src/infrastructure/db/schema/projects.ts#L117)와 writer의 허용 목록·완료 상태 검사 | 현재 입력 버전 CHECK는1 이상, 숫자 추가만으로 기존 역할·입력열 제약을 바꿀 필요 없음 |

ScenarioInput7의 지원을 URL codec 한 곳에만 추가하지 않는다. JSON import, 저장 개정 읽기, API body 검증, 백업 복원, 저장 실행·결과 읽기와 내보내기의 지원 버전도 함께 갱신한다. 신규 입력에서 사용한 조직 내부 참조를 s URL로 직렬화하지 않으며 기존 공유 크기 한도를 자동 확대하지 않는다. 크기를 넘으면 내부 저장 실행 링크를 제공한다.

### 6.2 비용 승인과 성과 검증의 독립성

계획 예산 승인에는 선언한 비용 경계의 모든 필수 금액이 산정되고, 같은 실행의 금액·조건이 고정돼 있어야 한다. 금액 근거가 가정이면 예상 예산으로 표시하며, 기존 조건부 승인 사유를 보존한다. 포함한 비용 항목이 미확인인 경우 전체 TCA 승인은 보류한다.

사용자는 비교 범위를 명시적으로 축소한 별도 예산을 만들 수 있지만 그 예산을 전체 TCA 승인으로 표시하지 않는다. 실제 결과·가치 자료의 부재는 비용 예산 자체의 승인 실패 사유가 아니며, 승인 화면에 성과 미확인 상태를 유지한다. ResultDocument3의 승인 스냅숏은 `approvedRecognitionBasis`, `approvedBoundaryRevisionId`, `approvedAmountPath`를 고정해 현금과 기간 원가 중 무엇을 승인했는지 명시한다. 기존 승인 스냅숏에는 새 필드를 소급 삽입하지 않는다.

새 계산 엔진 식별은 `tca-1`처럼 기존 의미와 구분하고, 단위·인식·배분·Goodput·품질 정책 버전을 manifest에 기록한다. 같은 기능의 브라우저와 서버는 같은 순수 계산 코드를 사용한다. 현재 자료 포인터·화면 정렬·조회 시각은 계산 중 임의로 참조하지 않는다.

| 해시·참조 | 추가할 의미 |
| --- | --- |
| selectionHash | 구체 공급 상품·모델·구성 선택 |
| priceHash | 가격 개정·환율·단가 범위 |
| assumptionHash | 운영 손실·공수·품질 가정·배분·인식 정책 |
| demandHash | 원래 업무량, 선택 변경과 분리 |
| costScopeHash | 비용 경계·인식·세금·포함·제외 |
| outcomeDefinitionHash | 결과 단위·판정·SLO·중복·기한 |
| evidenceSetHash | 실제 채택한 근거 개정·원문·적용 판단 |
| actualsFingerprint | 고정 실제 자료·매핑·정책·환율 |
| valueSetHash | 주장·기준선·환산·중복 조정·검토 개정 |

단순히 보고서에 보여줄 참고 링크를 추가하는 것과 계산에 근거를 채택하는 것은 다르다. 계산에 영향이 없는 참고 설명은 annotation 개정으로 분리할 수 있다. 반면 채택한 가격·측정·공수·품질 근거의 변경은 동일 숫자여도 새 근거 세트로 기록한다.

## 7 권한

기존 조직 역할 viewer·editor·budget_approver·admin과 플랫폼 역할 price_publisher·platform_admin을 유지한다. 새로운 사람이 반드시 필요한 것처럼 역할을 늘리지 않고, 새 데이터 유형에 필요한 권한을 명시한다. 플랫폼 관리자는 조직의 내부 비용·성과 자료를 자동 조회하지 않는다. [현재 권한](../../../src/domain/platform/access/permissions.ts)

| 작업 | viewer | editor | budget_approver | admin | price_publisher |
| --- | --- | --- | --- | --- | --- |
| 공개 근거·공개 상품 조회 | 가능 | 가능 | 가능 | 가능 | 가능 |
| 프로젝트의 허용된 요약 조회 | 가능 | 가능 | 가능 | 가능 | 조직 권한 별도 |
| 계획 TCA·결과 정의 편집 | 불가 | 가능 | 기존 편집 권한 별도 | 가능 | 불가 |
| 실제 청구 원문·금액 조회 | 불가 | 불가 | billing.read | billing.read | 불가 |
| 측정 원문 조회 | 불가 | 불가 | measurement.read | measurement.read | 불가 |
| 실제 비용·측정 자료 확정 | 불가 | 불가 | 불가 | billing.manage·measurement.manage | 불가 |
| 가치 주장 초안 작성 | 불가 | value.write의 비민감 가정 범위 | value.write | value.write | 불가 |
| 가치 증빙 상세 조회 | 불가 | 기본 불가 | value.read | value.read | 불가 |
| 재무 근거 검토 | 불가 | 불가 | value.review | value.review | 불가 |
| 예산 승인 | 불가 | 불가 | budget.approve | budget.approve | 불가 |
| 공개 평가 근거 발행 | 불가 | 불가 | 불가 | 플랫폼 권한 별도 | catalog.publish |

새 `measurement.read/manage`, `value.read/write/review`의 역할 매핑은 위 표를 기본 제안으로 한다. editor가 작성한 편익 가정과 재무 확인된 민감 증빙은 서로 다른 응답 projection으로 제공한다. 승인자의 재무상 책임·검토 자격은 조직 설정에 기록하고, 역할 이름만으로 실제 장부 증빙을 확인했다고 자동 판단하지 않는다.

### 7.1 실제 권한 열거형과 동작 매핑

새 이름은 화면 표시용 문자열이 아니라 현재 `Permission` 타입의 실제 확장이다. [permissions.ts](../../../src/domain/platform/access/permissions.ts#L3)의 `PERMISSIONS`에 `measurement.read`, `measurement.manage`, `value.read`, `value.write`, `value.review`를 추가하고, `ROLE_PERMISSIONS`를 아래와 같이 확장하는 계약이다. 기본 역할 이름은 유지하므로 [현재 멤버·초대 역할 제약](../../../src/infrastructure/db/schema/identity.ts#L87)의 허용 역할 목록은 변경하지 않는다. 사용자별 직접 권한 DB를 이번 설계에서 새로 만들지 않는다.

| 새 권한 | 기본 역할 매핑 | 자료 접근 제한 |
| --- | --- | --- |
| measurement.read | budget_approver, admin | 같은 조직 측정 원문·상세 |
| measurement.manage | admin | 측정 미리보기·검증·확정·대체 |
| value.read | budget_approver, admin | 내부 증빙·환산·검토 상세 |
| value.write | editor, budget_approver, admin | editor는 비민감 가정 초안 필드만 쓰기 가능 |
| value.review | budget_approver, admin | 검토·재무 확인 사건, 증빙·조직 정책 검사 |

현재 [required-permission.ts](../../../src/domain/platform/access/required-permission.ts#L20)의 `REQUIREMENTS`와 `PlatformAction`에 아래 동작을 명시한다. 프로젝트 유스케이스는 [requireProject](../../../src/application/platform/use-cases/projects/project-context.ts#L32)에 동작을 전달하고, 조직 배치 유스케이스는 같은 action을 `requireOrganization`으로 검증한다. 공개 근거의 GET은 기존 public catalog 범위를 사용한다.

| PlatformAction 제안 | 필요 Permission | 추가 정책 |
| --- | --- | --- |
| tca.read_summary, outcome_definition.read | project.read | 실제·민감 파생값은 별도 detail 권한 없으면 제외 |
| tca.revise_plan, outcome_definition.revise, goodput.evaluate | scenario.write | 공개·가정 계획 입력에 한정 |
| tca.revise_actual | billing.manage | 실제 비용 자료를 계획 입력으로 우회 등록 금지 |
| measurement.read | measurement.read | 조직·프로젝트 소유 확인 |
| measurement.import, measurement.confirm, measurement.replace | measurement.manage | 입력 종류·예상 generation 확인 |
| value.read_summary | project.read | 민감 근거·금액 제외한 상태 요약 |
| value.read_detail | value.read | 원문·민감 금액·파생값 조회 |
| value.create, value.revise | value.write | 허용 필드 목록 검사, 검토 상태 변경 금지 |
| value.review | value.review | 확인 증빙과 자기 검토 정책 |
| economic_evaluation.run, economic_evaluation.read, economic_evaluation.export | project.read와 참조 자료군별 권한의 교집합 | 비용은billing.read, 측정은measurement.read, 가치는value.read를 각각 추가 검사 |

역할은 Permission 집합을 결정하고, 자료 성격·조직 범위·필드 projection은 별도 정책이 검사한다. editor에게 value.write가 있다는 이유로 내부 증빙 ID·확정 금액·finance_confirmed 상태를 입력하게 해서는 안 된다. 기존 자료에 새 permission 문자열을 마이그레이션해 저장하지 않으며, 역할 매핑의 변경은 신규 엔드포인트 권한 시험으로 확인한다.

자기 작성 주장에 대한 자기 확인은 감사 기록에 표시한다. 조직이 2인 확인 정책을 선택하면 작성자와 검토자가 다를 때만 finance_confirmed로 전환한다. 2인 정책을 제품의 모든 조직에 강제하지 않으며, 실제 적용한 정책 ID를 결과에 고정한다.

## 8 내부 자료와 공개 공유

계약 가격·실제 청구·공수 단가·업무 결과·내부 평가·가치 증빙과 그 파생 결과는 조직 범위를 상속한다. 공개 입력으로만 구성된 계획 시나리오는 기존 공개 공유 계약을 따를 수 있다. 원문을 제거하는 것만으로 파생 금액이나 내부 성과를 공개로 바꾸지 않는다.

서버 공유 발급·조회·파일 내보내기와 브라우저 s URL 복원 경로 모두 범위를 검사한다. 공개가 불가능한 입력을 조용히 삭제해 다른 결과를 만들지 않는다. 공개 예시를 만들려면 별도의 명시적 예시 입력과 새 계산 실행을 생성한다.

## 9 입력 파일 계약

| 파일 유형 | 최소 필드 | 추가 검사 |
| --- | --- | --- |
| TCA 비용 | source_record_id, period_start/end, category, amount_state, amount, currency, recognition_basis, economic_event_id | 분류·포함·기간·부호·통화 |
| 결과 | outcome_id, workload_id, definition_revision, started_at, completed_at, final_state, quality_pass, slo_pass | 고유 결과·평가 정의·상호 모순 |
| 공수 | source_record_id, workload_id, period, role, hours, rate_source_id 또는 amount | 개인 이름 없이 역할 단위, 중복 시간 |
| 장애 | incident_id, affected_scope, start/end, detected_at, recovered_at, impacted_gpu_count | 시간 순서·공유 사건·영향 구간 |
| 가치 | claim_id, workload_id, baseline_id, metric, unit, period, value, evidence_id, overlap_group | 단위·순효과·환산·증거 |

기존 billing CSV의 필드·2MiB·5,000행 계약은 유지한다. 새로운 집계형 비용·결과·공수 CSV에도 초기 기본 제한 2MiB·5,000행을 적용하고, 더 큰 원시 요청 로그는 브라우저 파일 하나로 받지 않는 집계 어댑터를 설계한다. 서버는 총 바이트·해제 바이트·행·열·중첩 깊이를 제한하고 수식 주입을 막는 CSV 출력 규칙을 재사용한다.

새 DOCX/PDF 근거는 20MiB 원문 상한, DOCX 해제 100MiB 상한, PDF 200페이지를 제안한다. 처리 시간·압축 폭탄·외부 링크·매크로를 검사하고 문서의 코드를 실행하지 않는다. 분할·추출 실패는 원문이 없는 성공 요약으로 대체하지 않는다.

## 10 화면 간 상태 계약

| 공통 상태 | 제품 동작 |
| --- | --- |
| empty | 필요한 정의와 입력 행동을 제시하고 수치를 표시하지 않음 |
| loading | 고정 요청의 로딩, 이전 결과와 현재 편집값 구분 |
| calculated_assumed | 가정 기반 숫자·범위·출처를 표시 |
| partial | 확인된 부분합·빠진 자료, 완전 합계와 단가 생성 제한 |
| observed | 검증한 관측 범위·기간·표본과 함께 표시 |
| stale | 기존값과 기준일 유지, 새 근거 검토 행동 제공 |
| invalid | 필드 옆 오류·복구 방법, 잘못된 결과 저장 방지 |
| conflict | 다른 개정·자료를 읽은 충돌, 원본·새 버전 선택 |
| unauthorized | 민감 원문·파생 값을 노출하지 않는 안내 |
| withdrawn | 과거 결과는 읽되 신규 근거 채택 제한 |

기존 비교·보고서·예산 화면이 같은 runId를 사용하도록 한다. 사용자에게 현재 편집값과 저장한 실행을 같은 숫자처럼 보여주지 않는다. 새 자료가 왔다는 알림은 자동 채택을 뜻하지 않는다.

## 11 사용자 여정

| 여정 | 입력 상태 | 완료 조건 |
| --- | --- | --- |
| J1 공개 자료만으로 전체 검토 | 현재 사용자 상태 | 4개 화면을 사용하고 예상·미확인·필요 증빙을 가진 고정 실행 저장 |
| J2 같은 GPU의 공급업체 비교 | 공개 가격·평가, 공급 환경 미측정 | 구성 차이를 유지한 조건부 비교, 등급→가용률 변환 없음 |
| J3 운영 가정 변경 | 기존 유효 처리량 | 중복 손실 차단, 새 안의 용량·TCA·결과 단가 일치 |
| J4 향후 청구 CSV 입수 | 실제 비용 일부 | 공통 범위만 비교하고 전체 TCA 절감으로 표시하지 않음 |
| J5 향후 결과·공수 입수 | 평가 기준·기간·자료 확보 | 고유 결과·검수비를 연결한 새 결과 단가 |
| J6 가치 검토와 정정 | 관측·환산·재무 근거 | 중복 제거·비용 조정·확인 이력, 과거 보고서 보존 |
| J7 신규 자료 발행 | 같은 프로젝트를 2명이 편집 | 기대 개정 충돌을 확인하고 결과 자동 변경 없음 |
| J8 자료 제공 불가 | 내부 자료 계속 미확보 | 측정 계획·임계값만 유지하고 기능 오류나 가짜 실적으로 처리하지 않음 |

## 12 검증 가능한 수용 기준

각 기준은 설계의 구현 완료를 판단할 시험이다. 이번 문서 작성이 제품 시험을 통과했다는 뜻이 아니다. 구형 계산·권한·기준정보 시험은 해당 구현 변경 시 기존 품질 명령과 함께 실행한다.

| ID | 조건과 기대 결과 |
| --- | --- |
| A01 | 로컬 번들, 과거 운영 확인, 이번 공개 응답, 미연결 구현의 상태가 서로 다르게 표시된다 |
| A02 | 공개 단가×계획 사용량은 실제 청구로 표시되지 않는다 |
| A03 | 공개 점수·등급으로 합격률·가동률을 자동 생성하는 경로가 없다 |
| A04 | 조회일·측정일·효력일·발행일을 개별 보존한다 |
| A05 | 누락 수치를 0으로 바꾸지 않고 실제 0과 구분한다 |
| A06 | API 필터가 무시된 응답은 로컬 필터로 교정되고 제외 90·선택 64의 표본 기록이 재현된다 |
| A07 | strictV2 전력 근거와 미유효·미확인 근거가 분리된다 |
| A08 | benchmark reliability의 total=0은 성공률 0%가 아닌 미측정이다 |
| A09 | 오래된 minimum-versions 응답은 최신 보안 기준으로 자동 발행되지 않는다 |
| A10 | 신규 공개 후보가 없거나 수집이 실패해도 이전 발행 자료를 삭제하지 않는다 |
| T01 | 기존 5개 비용 요소의 구형 합계와 해시가 동일하다 |
| T02 | API 포함 전력·GPU와 별도 원장 행의 중복을 거부한다 |
| T03 | 현금 82와 기간 원가 54.5의 예시가 독립 재계산과 일치한다 |
| T04 | 미확인 교육비를 0으로 넣지 않고 부분합 54와 미산정 합계를 반환한다 |
| T05 | 배분 60%·30%의 2백만 원은 1.2·0.6·미배분0.2다 |
| T06 | 신규 0가중치는 명시적 선택 없이 균등 배분되지 않고 구형 정책은 유지된다 |
| T07 | 포함 관계의 순환과 존재하지 않는 부모 행을 거부한다 |
| T08 | 통화·단위 분모·GB/GiB가 불일치하면 금액 계산을 제한한다 |
| T09 | 지원료 적용 대상과 자기 참조·구간 정책을 검증한다 |
| T10 | 같은 원문 재입력은 멱등이고 다른 청구·추정 표현은 중복 합산하지 않는다 |
| T11 | 환불로 순비용이 음수여도 자동 최저 원가 권고를 만들지 않는다 |
| T12 | 미배분 금액이 원본 합계에서 사라지지 않는다 |
| P01 | 같은 GPU라도 공급업체·지역·SKU가 다르면 별도 후보다 |
| P02 | 공개 평가와 기술 측정의 적용 상태를 독립 저장한다 |
| P03 | 평가가 없는 공급업체가 0점이나 최하 등급이 되지 않는다 |
| P04 | 지원 포함 범위가 다른 견적은 공통 범위 확인 전 동일 총액 순위가 없다 |
| P05 | 공개 계산기 기본 금액은 실제 공급업체 견적으로 등록되지 않는다 |
| P06 | 공급업체 평가 갱신이 기존 계산·승인 금액을 바꾸지 않는다 |
| P07 | 감사 파일의 skipped가 pass로 변환되지 않는다 |
| P08 | 공개 벤치마크 availability를 GPU 재고로 표시하지 않는다 |
| G01 | 이미 가동률 반영한 월 처리량에 같은 가동률을 다시 곱하면 오류다 |
| G02 | 실제 유효 처리량에 포함된 outage를 추가 차감하면 오류다 |
| G03 | GPU 사용률과 작업 배정률이 별도 필드·단위 설명을 갖는다 |
| G04 | p99 TTFT·ITL 조건은 원시 측정 행으로 확인하고 평균값으로 대체하지 않는다 |
| G05 | p99 집계 조건을 통과한 행이 실제 업무 동시 통과율 99%를 생성하지 않는다 |
| G06 | 같은 모집단 pQ0.9·pS0.95는 결합 범위0.85~0.9이고 기본0.855를 생성하지 않는다 |
| G07 | 서로 다른 모집단 비율은 결합 범위도 생성하지 않는다 |
| G08 | 요청10,000·통과80%·TCA10백만이면 예상 결과8,000·단가1,250이다 |
| G09 | 분모0·미확인·미완결 코호트가 각각 다른 상태를 반환한다 |
| G10 | 3회 시도한 같은 업무 결과는 최대1개로 집계되고 비용은3회 모두 포함된다 |
| G11 | 학습 예시의 손실307.2와51.2, 주요64·청구72가 재현된다 |
| G12 | 겹치는 장애 시간·노드 사건이 중복 손실로 합산되지 않는다 |
| G13 | GPU energy와 시설 energy가 분리되고 PUE는 한 번만 적용된다 |
| G14 | prefill/decode 물리 칩이 겹치는 통합 실행의 GPU 수를 이중 합산하지 않는다 |
| G15 | 최소 임대 단위의 불연속 비용을 연속식의 단일 손익분기로 확정하지 않는다 |
| G16 | 비용이 통과율에 의존하면 고정C의 단순 임계값식을 사용하지 않는다 |
| V01 | TCA예산100·API실적20을 전체80절감으로 표시하지 않는다 |
| V02 | 대응 API예산25·완전API실적20의 차이−5는 제한 범위에서만 표시된다 |
| V03 | reported·invoiced·usage_estimate를 한 실적 합계로 더하지 않는다 |
| V04 | 비용 차이 요인20−12+5.4+잔차1.6은 전체차이15와 같다 |
| V05 | 중간 반사실 입력이 유효하지 않으면 원인값을 임의 생성하지 않는다 |
| V06 | 시간절약×공개임금은 실현 현금 절감이 아닌 추정이다 |
| V07 | 편익8·TCA5·이미차감검수2의 순편익은5다 |
| V08 | already_netted 조정은 동일 비용 행에 대응해야 하고 행 금액을 초과하지 않는다 |
| V09 | 같은 효과의 두 주장10·10은 합계10 또는 검토대기이며 자동20이 아니다 |
| V10 | 자본확보·매출·기여이익·잠재인력가치를 무조건 합산하지 않는다 |
| V11 | 편익 자료가 없을 때 실현ROI 카드에0%나 가정값을 표시하지 않는다 |
| V12 | 투자 분모0 이하이면 ROI 비율 대신 금액과 사유를 표시한다 |
| V13 | 예산 승인만으로 가치 상태가 finance_confirmed가 되지 않는다 |
| V14 | 가치 반려·청구 정정이 기존 예산·과거 평가를 변경하지 않는다 |
| C01 | ScenarioInput7이 parser·normalizer·hash·engine에 연결되고 ResultDocument3·EconomicEvaluationResult1이 각 schema·hash·export에서 구분된다 |
| C02 | 형식3~6 입력의 정규화와 기존 결과 해시 회귀가 동일하다 |
| C03 | 같은 입력과 정책의 브라우저·서버 결과가 동일하다 |
| C04 | 다른 조직 자료를 참조하는 FK·API 요청이 거부된다 |
| C05 | 최신 포인터 변경으로 저장된 run·예산·평가 내용이 바뀌지 않는다 |
| C06 | 내보내기의 expectedFingerprint 불일치는409이며 다른 CSV를 만들지 않는다 |
| C07 | 공개 공유·s URL·다운로드에서 내부 원문과 파생 값이 노출되지 않는다 |
| C08 | 저장 동시 충돌·중복 제출·네트워크 재시도의 결과가 멱등이다 |
| C09 | 파일 한도·압축 한도·수식 주입·문서 내 지시문을 검증한다 |
| C10 | 현재 내부 자료가 없어도 J1·J8 여정을 완료할 수 있다 |
| U01 | 390·1440·1920px에서 본문 가로 넘침 없이 핵심 상태를 읽을 수 있다 |
| U02 | 색 없이 미산정·추정·실측·부분·철회 상태를 구분한다 |
| U03 | 키보드로 표 상세·모달·탭·오류 필드에 접근하고 포커스를 복원한다 |
| U04 | 200% 확대와 긴 한국어 항목에서 필수 금액·단위·근거 상태가 잘리지 않는다 |
| U05 | A4 보고서에 비용 기준·기간·통화·출처·가정·runId가 표시된다 |
| U06 | 같은 저장 실행의 화면·보고서·CSV 금액과 상태가 일치한다 |

## 13 성능과 운영 기준 제안

사용자 입력 계산은 1,000개 비용 행·50개 업무·20개 공급 후보에서 브라우저 p95 300ms 이내를 목표로 한다. 큰 원문 정규화·첨부 추출은 서버 작업으로 분리하고 상태를 조회한다. 표본수·측정 기기·브라우저·콜드/웜 조건을 검증 기록에 남기며, 이 목표가 현재 달성됐다고 표시하지 않는다.

저장 평가 조회는 외부 API를 호출하지 않고 DB와 고정 근거에서 반환한다. 외부 수집 실패율·원문 구조 실패·미대응률·사용 가능한 필드 비율·발행 지연을 소스별로 관측한다. 부족한 자료를 채우기 위해 유료 서비스로 자동 전환하지 않는다.

## 14 호환 도입과 되돌리기

의존 관계는 근거 계약 → 비용·후보·결과 정의 → 평가 실행 → 승인·실적·내보내기다. 이는 출시 범위를 줄이는 단계안이 아니라 데이터가 필요한 순서다. 4개 기능 모두의 저장·권한·상태를 설계에 포함한다.

호환 도입은 새 필드를 읽을 수 있는 파서·DB 구조를 먼저 준비하고, 신규 입력 생성은 별도 기능 상태로 제어한다. 구형 클라이언트는 새 형식을 조용히 삭제해서 계산하지 않고 지원하지 않는 형식으로 처리한다. 되돌릴 때는 새 입력 생성·발행을 중지하고, 저장된 신규 결과를 읽을 수 있는 경로를 유지한다.

기존 DB를 강제로 다운 마이그레이션하거나 과거 근거 파일을 삭제하지 않는다. 활성 포인터의 되돌림도 새 사건으로 기록하고 기대 generation을 검사한다. 과거 보고서는 원래 참조를 유지한다.

## 15 주요 대안과 선택 이유

| 결정 | 검토한 대안 | 선택 이유·부담 |
| --- | --- | --- |
| 기존 계산에 상세 원장 연결 | 기존 엔진 전면 교체 | 기존 승인·해시·현금 의미를 보존, 명시적 projection 필요 |
| 독립 근거와 적용 판단 | 공급업체 종합점수 | 자료 부족을 숨기지 않음, 비교표가 더 상세해짐 |
| 기술 운영점과 업무 결과 분리 | 공개 성능→내부 성공률 환산 | 근거 없는 확률 생성 방지, 실제 결과 자료가 필요 |
| 순서 고정 차이 분해 | 전 조합 Shapley 자동 분해 | 현재 데이터 부족과 비용 함수의 불연속을 설명하기 쉬움, 순서 의존 표시 필요 |
| 원래 단위 가치와 재무 확인 분리 | 시간×임금 자동 ROI | 잠재 역량과 현금 효과의 혼동 방지, 검토 상태가 추가됨 |
| 수동 큐레이션도 정식 입력 | 모든 자료 자동 스크래핑 | 공개 평가의 서술·범위와 불확실한 API에 대응, 사람 검토 필요 |

## 16 남은 사실 확인과 기본 동작

미확인 사항은 데이터 계약의 빈칸으로 남기지 않고 필요한 확인과 그 전 동작을 지정한다. 현재 사용자에게 구현 범위나 유료 데이터 구매 결정을 요구하지 않는다. 추가 사실이 들어오면 근거 개정으로 반영하고 계산·권한 계약의 변경 여부를 검토한다.

| 확인 대상 | 현재 상태 | 확인 전 동작 |
| --- | --- | --- |
| 조직 실청구 연결 | 기능만 확인 | 자료 미입수·CSV 계약 제공 |
| 자사 품질·공수·성과 | 미확보 | 가정·측정 계획·필요 임계값 |
| ClusterMAX 결과 API·내보내기 | 미확인 | 수동 근거 큐레이션 |
| 평가 자료의 재사용 범위 | 자료별 조건 확인 필요 | 내부 검토와 출처 링크, 대량 재배포 보류 |
| 공개 벤치마크의 공급 환경 | 필요한 키 부족 | 구성 기반 참고값 표시 |
| 상세 전기요금·PUE | 해당 조직 조건 없음 | 단순 경계 가정 또는 미산정 |
| ROI 투자 분모 | 업무별 재무 목적에 따라 다름 | 명시적 정의 전 순편익만, 편익도 없으면 필요 편익 |

이 기본 동작으로 데이터가 부족한 현재 상태에서도 4개 설계의 사용자 흐름과 결과 조건이 정의된다. 실제 구현 검증과 사용자 수용은 별도 실행에서 수행한다.

## 17 수용 기준의 추적 관계

76개 기준 각각의 설계 절·자료 계약·구현 연결 지점·시험 유형을 [수용 기준 추적표](acceptance-traceability.csv)에 한 행씩 정의한다. 이 CSV의 시험 대상 이름은 구현 시 추가할 책임 단위이며 이미 존재하는 시험 파일로 표시하지 않는다. 현재 존재하는 연결 지점은 별도의 `existing_seam` 열로 구분한다.

| 기준군 | 설계 원본 | 주요 계약 | 검증 유형 |
| --- | --- | --- | --- |
| A01~A10 | 확보 데이터1~9절 | source evidence·availability·freshness·field coverage | 수집·원문·스냅숏 fixture |
| T01~T12 | TCA2~10절 | CostBoundary·CostLine·recognition·allocation | 순수 산술·불변식·DB 통합 |
| P01~P08 | 공급업체1~8절 | Offering·Assessment·Applicability | 대응 fixture·비교 정책·UI |
| G01~G16 | Goodput1~10절 | throughputBasis·손실·결과·SLO·에너지 | 수식·요청/사건 fixture·속성 시험 |
| V01~V14 | 실적·가치2~13절 | actuals scope·variance·claim·netted costs | 원장 조정·평가·검토 이력 |
| C01~C10 | 통합4~10·14절 | schema·codec·hash·권한·fingerprint | 구형 golden·API·조직격리·E2E |
| U01~U06 | 통합10~13절과 각 화면 | 편집·저장·반응형·표시 상태 | 브라우저·접근성·보고서 비교 |
