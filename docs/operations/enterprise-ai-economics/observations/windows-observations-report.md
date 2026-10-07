# Windows observations E06 인계

- 작업: E06-1~E06-6, branch `codex/windows-enterprise-observations`.
- 전용 checkout: `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-observations`.
- 검증 기준선: `8fdb09c38ae216f3b85b9940222d51fd349cbd36`. 최종 로컬 commit SHA는 인계 답변과 `git log -1`에서 확인한다. 구현·시험 파일의 정확한 입력 hash는 `changed-files.csv`에 기록한다.
- 실행 환경: Windows, Node v22.20.0, pnpm 10.29.2, PGlite 0.5.8. 단일 DB connection의 repeatable-read/write transaction을 사용했다.
- 고객 자료는 모두 합성 fixture다. 공개 자료를 새로 수집하거나 변경하는 작업은 이 번들에 없다.

## 구현과 저장 계약

기존 outcome/measurement/dataset 저장 계약을 재사용하고 관측 parser, 가치 주장·검토, 재검토 조건·신호, 고객군·상품 가정, 독립 매출 수입, Economic1 결과를 추가했다. 기존 구현의 변경은 `enterprise-measurement-repository.ts`의 독립 JSON/CSV 원문 대사 연결이다. 그 외 코드는 신규 leaf다.

| 작업 | 제공한 동작 | 실제 local 증거 |
| --- | --- | --- |
| E06-1 | 엄격한 measurement JSON/CSV, billing UTC·부호 보존 adapter, 별도 revenue parser, 원문 hash·매핑·행 오류·미리보기 | parser/billing 단위 시험, measurement 회귀, CSV160000/154800 실제 PGlite 저장 |
| E06-2 | preview→validated→confirmed/rejected, dataset 새 개정·supersedes, CAS, 현재 권한/권리 재검사, closed cohort·부분범위 unknown | workflows·기존 measurement-repository 시험 |
| E06-3 | 공통 범위의 계획-실적 차이, 요인 잔차, 잠재 공수 환산, 가치 상태·중복 대표·원장 add-back, Economic1 고정 | economics 도메인·economic-evaluation DB·strict reader 시험 |
| E06-4 | 수동·기한·근거 사건·지표 조건, 3가지 판단, 중복 cause 억제, 상태 전이, 다른 고정 평가를 통한 해결 | 조건 도메인·workflow GET 무변경·가치 반려 후 과거 평가 보존 시험 |
| E06-5 | 개인정보 없는 고객군, 상품 단위·수요·품질·가격·구간·포함량·한도·지원·할인·환불 가정 | commercial-tiers·commercial/revenue DB 시험 |
| E06-6 | 예상 매출·범위 차액·단위 원가, credit의 명시 대응, 별도 확정 매출 dataset, 기간/정의/단위 대사 | 30000×600=18000000, 비용9000000/30000=300, 차액9000000, 합성 매출1500 시험 |

`EnterpriseObservationUnitOfWork`는 기존 `run`과 `readSnapshot`/`writeSnapshot`을 유지하며 write ports에 `observations`, `observationRights.current`, `observationReferences.require`를 추가한다. read ports는 getRevision/current/findSignal/getRevenueImport와 현재 권리·참조 reader를 제공한다. 공통 UoW는 수정하지 않았다.

`ObservationReferenceReader.reviewData`는 선택적인 읽기 projection이다. 현재 접근·조직/mode·업무·대상 개정을 검증한 typed manual/event/metric 자료를 반환해야 한다. 미연결 또는 자료 부족은 `{}`이며 판단은 `undetermined`다. 지표 조건과 자료에 metric·period·unit이 있으며 다른 지표나 기간/단위는 미확인이다. 판단 조회는 신호를 저장하지 않는다.

`DrizzleEnterpriseObservationRepository(db, inWriteTransaction)`은 불변 개정 저장과 head CAS를 제공한다. repo의 `getRevision(scope,'economic_evaluation',revisionId)`와 `current`는 strict 문서, typed 행, 실제 ledger/boundary/dataset/definition/value hash와 고정 junction을 대사한다. 새 경제성 평가는 현재 관측 원천 이용권과 가치 증빙 접근을 다시 검사한다. 가치의 최신 head가 반려됐으면 과거 개정을 지정해도 새 결과의 편익·ROI는 미확인(VALUE_REJECTED)이다. 과거 고정 결과는 바꾸지 않는다. 관측·매출 원문 기반 조회도 현재 원천 읽기 권리를 확인한다.

## Economic1과 HTTP

- DTO: `src/domain/enterprise/economic-evaluation.ts`, application re-export `dtos/economic-evaluation.ts`.
- 생성: `EvaluateEconomicValue.execute(context,input,optionalTransaction)`.
- strict parser: `parseEconomicEvaluationResult1(raw)`.
- format `ai-cost-dashboard/economic-evaluation`, version `1`, engineVersion `enterprise-economic-1.0.0`, policyVersion `scope-value-1`.
- 비용·경계·dataset·정의·value의 ID/hash manifest, inputHash/resultHash, status/unknown/knownPartial, syntheticDependency를 보존한다. ROI의 basis는 `investment_assumption`이며 적용 불가·미확인 비율은 null이다.
- API factory: `createEnterpriseObservationRoutes(deps)`. 등록할 method는 measurementPreview/Validate/Reject/Confirm/Read, datasetRead, observationRevise/Read, commercialPreview, revenuePreview/Read/Validate/Reject/Confirm, economicEvaluate/Read다.
- mutation은 기존 Same-Origin·인증·멱등 helper를 소비한다. replay에서도 현재 DB 권한·원천 권리를 재검사한다. 비민감 가치 초안은 editor가 실적 조회 권한 없이 저장·반복할 수 있다. 조회는 private/no-store다.
- `commercialPreview` query는 dataMode와 선택적인 revenueRevisionId/recognitionPolicy다. 가정 매출과 실제 관측 매출은 서로 다른 필드다. credit 대응은 deliveredUnits/unitCost와 effectiveCompletionUnits/costPerEffectiveCompletion을 분리한다.

현재 원문 상한은 보존된 measurement 계약과 같은 5MiB, 10000행이며 CSV 셀은 10000자다. 압축은 해제하지 않고 거부한다. JSON 배열 길이를 strict schema 처리 전에 검사한다. HTTP body는 6MiB다. TC의 제안 2MiB/5000행 성능 프로필과 warm p95 측정은 통합 단계에서 별도로 확인해야 한다.

## 감사와 SQL 제안

`recordObservationAudit(tx,context,event)`는 업무와 동일 transaction의 등록된 감사 포트에 연결해야 한다. callback 실패는 INTEGRITY_VIOLATION(500)로 변환해 mutation helper의 4xx 응답 저장 경로를 통해 업무가 커밋되는 것을 막는다. enum은 measurement.previewed/validated/rejected/confirmed/replaced, observation.revised/evaluated다. 매출 이벤트의 recordKind는 revenue_dataset이다. 감사 payload는 target/revision/previousRevision/generation/kind/sourceHash이며 원문과 금액을 담지 않는다.

`observations-schema.sql`은 통합용 미번호 제안이며 fixture에서는 실제 적용했다. observation_entities/revisions/revenue_imports/economic_value_revisions, 조직/mode/업무 FK, 개정 불변 trigger, 원문 불변 trigger, 현재 head 검증, typed 참조 kind 검증, 고정 원가·성과·정의·value 참조를 포함한다. leaf Drizzle schema도 제공했다. numbered migration/journal, schema index와 공통 composition은 통합 담당이 연결해야 한다.

## 검증 증거의 의미

첫 최종 검사에서 75개 통과/1개 실패를 기록했다. process 권리만 회수한 fixture에서 읽기까지 403으로 기대한 시험이었다. 권리 축을 분리해 process 회수 시 재평가/replay 거부·허용된 읽기 200, read 회수 시 읽기 403을 각각 검증했다. 최초 결과는 quality-attempt-1.json, owning-tests-attempt-1.log, test-results-attempt-1.json에 보존했다.

최종 명령·시작/종료 UTC·종료코드는 `quality.json`과 각 `.log`, 개별 시험 이름/상태는 `test-results.json`에 있다. 수용 ID별 기대/실제·범위·미실행은 `acceptance-evidence.csv`를 기준으로 한다. 전체 기준의 통합 판정은 이 국소 결과와 분리했다.

| 항목 | 실제 사용한 것 | mock 또는 미실행 |
| --- | --- | --- |
| 저장·transaction | 격리 in-memory PGlite, production leaf 저장소, revision/FK/trigger/CAS/rollback | 운영 DB, 전용 PostgreSQL 독립 세션 경합은 unrun |
| 권한·멱등 | 실제 memberships 재조회와 DrizzleIdempotencyStore, HTTP Request/helper | currentActor는 fixture user, 실제 Clerk/customer 인증은 unrun |
| 원천 권리·참조 | read/process/internal_report·회수 분기와 scope 계약 | source rights/target/evidence reader는 합성 fixture adapter |
| 감사 | 같은 PGlite tx의 test sink 저장과 강제 실패 rollback | 플랫폼 audit registry 변환·공통 action 등록은 integration unrun |
| 재검토 판단 | 도메인 조건 및 읽기 projection, GET 무변경 | reviewData의 manual 자료는 mock; 실제 대상 metric/evidence event reader는 integration unrun |
| 화면 | backend factory/도메인·DB 동작 | 11화면·S10/S11 실제 브라우저 여정은 UI/통합 담당의 unrun |
| RED 이력 | V14 최신 가치 반려 반례의 1 fail RED와 4 pass GREEN 로그 보존 | 그 외 구현 전 criterion별 RED 로그는 unrun. 최종 GREEN·회귀 제공 |

고객 데이터를 읽거나 실제 모델을 호출하지 않았다. 서비스 listener를 띄우지 않았으며 다른 서비스·프로세스·DB를 바꾸거나 종료하지 않았다. 패키지는 기존 lock을 사용한 offline frozen install이며 새 의존성은 없다. 공통 또는 공식 계획/수용 원장은 수정하지 않았다.

V14 최신 head 반려 반례는 `value-rejection-red.log`에서 3 pass/1 fail, 보강 후 `value-rejection-green.log`에서 4 pass를 확인했다. 과거 고정 결과는 동일하며 새 편익과 ROI만 미확인이다.

## 남은 통합 연결

1. 같은 DB transaction을 공유하는 observation UoW·repository·현재 권리/참조 reader·등록 감사 callback.
2. schema index, numbered SQL/journal·snapshot, backup/reader dispatcher 및 Next thin API wrappers.
3. Economic1 dispatcher strict reader와 저장 원장/관측/가치 manifest의 공통 연결. 구형 Input/Result fallback 없이 version/engine을 검사해야 한다.
4. billing scope mapping 및 유효한 반사실 요인 결과를 domain comparison/decomposition에 공급하는 공통 facade. 잔차를 운영 손실로 자동 귀속하지 않는다.
5. target revision·가치 증빙·새 evaluation run의 실제 소유권/접근 확인과 reviewData projection.
6. 기존 결정·예산 승인과 가치 검토의 사건 분리, 계약 지급 중복 제한 및 UI 저장/재방문/정정/반복/취소/뒤로가기/모바일 연결.
7. PostgreSQL 독립 세션 경합·전체 공통 품질·180개 통합 수용 기준의 실제 증거 확인. 실제 고객 연결·운영 변경은 현재 범위에서 보류다.