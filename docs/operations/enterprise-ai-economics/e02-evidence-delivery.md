# E02 근거 자료 흐름 인계

2026-10-07. E02 소유 leaf 구현과 로컬 검증 결과입니다. 전체 제품 수용 기준의 완료 선언과 실제 고객 검증을 구분합니다.

## 커밋과 기준선

- worktree: C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-evidence
- branch: codex/windows-enterprise-evidence
- 검증한 초기 baseline: 8fdb09c38ae216f3b85b9940222d51fd349cbd36
- 공통 선행 계약: a7034b605cbd4cc53585809260bd809c15d8bbb2 (이 worktree의 cherry-pick 사본 a0fb102)
- E02 leaf: 1f79eeebc5674c0527bd4eee22efd89b23ec0299
- 공개 시각 DTO 및 시험 범위 보완: 936738597961d2a7fb142889f5b087c6cd0ccf93
- 통합은 E02 두 커밋을 위 순서로 cherry-pick합니다. 최종 HEAD 9367385, 작업 트리 clean.
- 원본 Desktop 저장소, 환경 파일, 다른 프로세스/DB, 공식 원장/진행 기록을 수정하지 않았습니다. 공통 파일 직접 수정이나 새 migration이 없습니다. 서버를 시작하지 않았습니다.

## 구현

source revision의 서버 생성 ID·작성자·시각, CAS, correction/superseded, withdraw/access_restricted, 고정 binding과 현재 권리의 분리, 현재 접근 재확인, 감사·멱등과 같은 transaction의 쓰기를 구현했습니다. 원문 bytes 저장·해시·권리 만료는 실제 PGlite 저장소로 검증합니다.

필드별 manifest는 고정 ref/hash·조직·mode·현재 접근/권리를 검사하고 합성 의존을 전파합니다. derived_from은 감사 관계이며 내부 입력을 역참조하지 않습니다. 공개 ID의 대소문자를 보존합니다.

PF-Q4/B-CASH/OPS-MONTH/P-PRODUCT는 새 객체로 반환하는 합성 fixture입니다. 고객 전환 입력서는 새 ID와 빈 내부 값·미관측 상태·필요 자료/담당 역할을 반환하며 운영 실행은 CUSTOMER-01~03 보류입니다. missing/not_applicable/근거 있는 0, 제한/철회/미확인, 허용 분석/막힌 결론을 구분합니다.

공개 자료를 합성 자료로 대체하지 않았습니다. 기존 고정 GPU 가격·InferenceX·Frankfurter 환율, 저장된 공개 표본 154행과 minimum-versions 메타데이터를 읽습니다. 조회·측정·효력·발행 시각을 별도 필드로 반환하고 미기록 시각은 null입니다. 재직렬화 hash는 normalizedHash이고 rawBytesHash는 null입니다. 공개 원문 권리 미확인 상태를 유지하며 자동 발행하지 않습니다.

CSV는 실제 UTF-8 bytes·행/열·원문 및 정규화 hash·부분 범위·진단을 검증합니다. PDF/DOCX는 manual_review_required 계약이며 자동 추출 구현/검증으로 표시하지 않습니다. HTTP는 none/catalog 캡처만 허용합니다. 실제 고객 파일 업로드를 활성화하지 않았습니다.

## 검증

| 검사 | 결과 |
| --- | --- |
| 지정 기존 3시험 + 신규/lineage/source-rights | 15파일 89시험 PASS |
| 후속 변경의 public/HTTP/DB 시험 재검증 | 3파일 12시험 PASS |
| pnpm typecheck | PASS |
| E02 소유 파일 ESLint --max-warnings 0 | PASS, 오류/경고 0 |
| 후속 변경 scoped ESLint | PASS, 오류/경고 0 |
| pnpm lint:arch | PASS, 1257 modules / 6317 dependencies |
| git diff --check | PASS |

전체 시험 명령:

```powershell
pnpm exec vitest run test/unit/application/enterprise/evidence-review.test.ts test/unit/infrastructure/persistence/enterprise-evidence-schema.test.ts test/integration/db/enterprise/evidence-repository.test.ts test/unit/application/enterprise/evidence-lifecycle.test.ts test/unit/application/enterprise/evidence-fixed-view.test.ts test/unit/application/enterprise/evidence-manifest.test.ts test/unit/application/enterprise/evidence-fixtures.test.ts test/unit/infrastructure/enterprise/public-evidence.test.ts test/unit/infrastructure/enterprise/public-observations.test.ts test/unit/infrastructure/enterprise/document-extraction.test.ts test/integration/db/enterprise/evidence-lifecycle.test.ts test/integration/db/enterprise/evidence-recording.test.ts test/integration/http/enterprise/evidence-api.test.ts test/unit/domain/enterprise/lineage.test.ts test/unit/domain/enterprise/source-rights.test.ts
pnpm typecheck
pnpm lint:arch
```

actual 근거는 저장된 공개 고정 자료를 실제 parser/adapter로 읽은 결과와 실제 로컬 PGlite·HTTP factory 실행입니다. 고객 금액·권한 반례·CSV·관측은 mock/합성 fixture입니다. 실제 고객·실시간 공개 재조회·브라우저 E2E·배포 증거가 아닙니다.

공개 확인값: AWS H100 6.88 USD/gpu_hour, us-east-1, GPU 8대 단위; KRW 환율 1355.05/asOf 2026-09-25; InferenceX 요청 표본 154행에서 정확한 모델/시나리오/길이/strictV2 조건으로 64행 선택·90행 제외; reliability total=0은 unmeasured/successRate=null; 오래된 minimum-versions는 자동 발행 금지.

## 수용 기준별 결과

PASS는 현재 E02 leaf oracle 검증입니다. 다른 화면/도메인의 통합 증거가 필요한 기준은 관련 보호 경계가 통과해도 전체 기준을 UNRUN으로 두었습니다. FAIL 0, PASS 16, UNRUN 6.

| 기준 | 상태 | 근거 또는 남은 검증 |
| --- | --- | --- |
| A01 | UNRUN | fixed/current/unavailable/deferred DTO 경계 PASS; 네 가지 표시의 실제 화면 검증 필요 |
| A02 | UNRUN | 공개 단가는 manual_reference_only; 계획 수량 계산과 실제 청구 표시 통합 필요 |
| A04 | PASS | 실제 공개 자료의 조회/측정/효력/발행 필드 분리, 미기록 null |
| A06 | PASS | 실제 154행 재필터링, 선택64/제외90 |
| A07 | PASS | strictV2 valid/invalid/unconfirmed 반례 |
| A08 | PASS | 실제 total0 및 합성 total>0, null과 0% 구분 |
| A09 | PASS | 실제 minimum-versions generated/maxAgeDays, stale/과거 참조·자동 발행 금지 |
| A10 | PASS | 고정 ID 미발견·현재 출처 장애에서 기존 자료 보존 |
| P07 | PASS | 합성 감사 checks의 skipped를 pass로 바꾸지 않음 |
| P08 | PASS | 실제 benchmark 구성 발견과 공급자 재고/주문 가능성을 구분 |
| C05 | UNRUN | 실제 DB 고정 binding 불변 PASS; 저장 run/예산/평가의 실제 bytes 불변 통합 필요 |
| EE-FLOW-10 | PASS | 새 고객 전환 입력서의 빈 내부 값·미관측·필요 자료, 합성 fixture |
| EE-MODEL-04 | PASS | 다른 조직/mode 거부, 공개 고정 ref 허용, 로컬 DB/단위 반례 |
| EE-MODEL-12 | PASS | DB 고정 binding 불변, 권리 회수 후 원문 거부·필요 자료 private reference 차단 |
| EE-DATA-01 | PASS | mode/sourceKind/obtainedBy/syntheticDependency 별도 축, 합성 입력·실제 공개 자료 |
| EE-DATA-03 | UNRUN | raw/normalized hash·parser/mapping·manifest 경계 PASS; 평가/보고서까지 persisted field lineage 연결 필요 |
| EE-DATA-04 | PASS | 권리 미확인 자동 저장/발행 금지, 동일 HTTP 멱등 replay, 새 개정/CAS/rollback |
| EE-DATA-05 | PASS | 실제 CSV 부분 페이지·거부 행·열 변경·빈 행, 부분 benchmark의 완전/확정0 오인 방지 |
| EE-DATA-08 | PASS | missing/not_applicable/근거 있는0, 질문·분석·막힌 결론, 합성 단위 시험 |
| EE-DATA-11 | PASS | 새 ID/revision·audit-only derivedFrom, mode 혼합 거부·public 허용·합성 전파 |
| EE-DATA-12 | UNRUN | 정정/철회/권리 만료·원문 제한·fingerprint·감사 경계 PASS; 보고/승인 불변과 영향 실행 표시 통합 필요 |
| EE-SYS-12 | UNRUN | 출처 상태 장애에서도 fixed view PASS; 무관한 업무 입력 쓰기까지 통합 검증 필요 |

CUSTOMER-01~05 실제 고객 연동·원문 수입·운영 승인·실측 효과 입증·고객 E2E는 보류입니다.

## 통합 의존

1. 공통 EnterpriseReadPorts.evidence Pick과 readonly binding에 getSourceState(context,revisionId)를 연결합니다.
2. 공통 감사 efca0e126ddca63f905183dfbd84ee2c8d467c42의 6개 action을 같은 tx.audit callback으로 연결합니다.
3. createEnterpriseEvidenceRoutes의 composition/Next wrapper를 등록합니다. keys: evidenceRevise, evidenceChangeState, evidenceReviewRights, evidenceRecordApplicability, evidenceRecord, evidenceReadFixed, evidenceListRequired, evidencePublicReference, evidencePublicObservations.
4. factory deps는 공통 MutationRouteDependencies + evidenceUow/evidenceReadUow/currentAccess/clock/hasher/ids/evidenceWriterEnabled/publicEvidence/recordEvidenceAudit입니다. 공통 read/write UoW는 structural 계약을 충족하면 됩니다.
5. ResolveEnterpriseInputManifest의 EnterpriseEvidenceLineageReader에는 각 도메인 서버가 고정 node/hash를 제공해야 합니다. 클라이언트 전달 node를 신뢰하지 않습니다.
6. 화면 및 후속 평가·보고·승인 도메인 통합 뒤 위 UNRUN 6개를 검증합니다.

## 변경 파일 41개

```text
src/application/enterprise/dtos/evidence.ts
src/application/enterprise/evidence-access.ts
src/application/enterprise/evidence-command.ts
src/application/enterprise/evidence-demo-fixtures.ts
src/application/enterprise/ports/document-extraction.ts
src/application/enterprise/ports/evidence-audit.ts
src/application/enterprise/ports/evidence-lineage-reader.ts
src/application/enterprise/ports/evidence-read-unit-of-work.ts
src/application/enterprise/ports/evidence-repository.ts
src/application/enterprise/ports/public-evidence-observation-reader.ts
src/application/enterprise/ports/public-evidence-reader.ts
src/application/enterprise/resolve-input-manifest.ts
src/application/enterprise/use-cases/change-evidence-state.ts
src/application/enterprise/use-cases/create-customer-review.ts
src/application/enterprise/use-cases/list-required-evidence.ts
src/application/enterprise/use-cases/read-evidence-state.ts
src/application/enterprise/use-cases/record-applicability.ts
src/application/enterprise/use-cases/record-evidence.ts
src/application/enterprise/use-cases/review-document-extraction.ts
src/application/enterprise/use-cases/review-public-observations.ts
src/application/enterprise/use-cases/review-public-reference.ts
src/application/enterprise/use-cases/review-source-rights.ts
src/application/enterprise/use-cases/revise-evidence.ts
src/domain/enterprise/lineage.ts
src/domain/enterprise/public-evidence-observation.ts
src/infrastructure/db/repositories/enterprise-evidence-repository.ts
src/infrastructure/enterprise/bundled-public-evidence-reader.ts
src/infrastructure/enterprise/document-extraction.ts
src/infrastructure/enterprise/fixed-public-observation-reader.ts
src/infrastructure/http/routes/enterprise-evidence-api.ts
test/integration/db/enterprise/evidence-lifecycle.test.ts
test/integration/db/enterprise/evidence-recording.test.ts
test/integration/http/enterprise/evidence-api.test.ts
test/support/enterprise-evidence-flow.ts
test/unit/application/enterprise/evidence-fixed-view.test.ts
test/unit/application/enterprise/evidence-fixtures.test.ts
test/unit/application/enterprise/evidence-lifecycle.test.ts
test/unit/application/enterprise/evidence-manifest.test.ts
test/unit/infrastructure/enterprise/document-extraction.test.ts
test/unit/infrastructure/enterprise/public-evidence.test.ts
test/unit/infrastructure/enterprise/public-observations.test.ts
```

정확한 변경 목록은 전용 worktree에서 `git diff --name-only a0fb102 9367385`로 확인할 수 있습니다. 이 인계 파일은 별도 task-2 산출물이며 공식 원장이나 E02 커밋에 포함하지 않았습니다.

