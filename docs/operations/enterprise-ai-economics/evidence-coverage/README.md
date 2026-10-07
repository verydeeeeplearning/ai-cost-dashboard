# E02·고정 TC 권리 경계 coverage 검증

Windows 전용 worktree `enterprise-evidence-coverage`, branch `codex/windows-enterprise-evidence-coverage`에서 신규 시험 132개를 추가했다. 제품 소스·공통 계약·coverage 설정·공식 진행 기록은 이 worker의 변경에 포함하지 않는다. 기존 `enterprise-evidence-cross` worktree는 clean 상태로 보존했다.

최초 clean baseline은 `0f52c30720a098eda584eca8d0d5b0bd3dc47d28`이다. 통합 coverage summary 원문의 SHA-256 `cbd14b615c17a2474167ec46a0e64de512525f533f8c069063e6655e196ac117`를 확인했고, 당시 미실행 위치·원본 소스는 [baseline-uncovered.json](baseline-uncovered.json)에 보존했다.

## 결과

| 검증 | 상태 | 관측 결과 |
| --- | --- | --- |
| 기존 owning 회귀·coverage 비교 전 | PASS(시험), FAIL(coverage gate) | 15파일·151시험 PASS, 71.09초, coverage 기준 미달로 exit 1 |
| 동일 회귀 + 신규 시험·coverage 비교 후 | PASS | 20파일·283시험 PASS, 149.83초, 영역별 기존 기준 통과, exit 0 |
| 엔진 보관 수리 후 동일 owning 회귀 | PASS | 20파일·285시험 PASS, 139.03초, exit 0 |
| 최종 `pnpm typecheck` | PASS | 수리 의존성 반영 후 exit 0 |
| 신규 6개 TS 파일 ESLint | PASS | exit 0 |
| 최종 `pnpm lint:arch` | PASS | 1470 modules·7334 dependencies, 위반 0 |
| 통합 전체 `pnpm test:coverage` | UNRUN | 다른 worker의 시험과 함께 통합 세션에서 재실행 필요 |
| 실제 고객 자료 수입·운영 DB·브라우저·외부 모델 | UNRUN | 이번 로컬 coverage 범위 밖 |

통합 담당의 엔진 보관 수리 `dee41cd6f2b8f0cebbf7abd286f64260b6c6fcf5`를 의존성으로 cherry-pick했다(로컬 `780eec1`). 이 커밋의 제품 변경은 통합 담당 소유이며, worker의 신규 시험 커밋만 통합하면 된다. 수리 후 기존 회귀가 2개 늘어 최종 합계가 285개다. 최종 JSON 원문은 [latest-regression.json.raw](latest-regression.json.raw)에 있다.

## 실제 추가된 branch

[branch-delta.json](branch-delta.json)은 비교 전·후 V8의 branch map 전체(종류·위치·outcome 위치)가 같음을 먼저 확인하고, 각각의 hit가 0에서 양수로 바뀐 outcome을 기록한다. 기존 양수 hit가 0으로 바뀐 outcome은 0개다. 비교 대상은 고정된 18개 소스이며, 전체 저장소 coverage로 해석하지 않는다.

| 영역 | 비교 전 | 비교 후 | 새로 실행된 outcome |
| --- | --- | --- | --- |
| domain | 202/246 (82.11%) | 245/246 (99.59%) | 43 |
| application | 298/403 (73.94%) | 377/403 (93.54%) | 79 |
| infrastructure | 396/523 (75.71%) | 427/523 (81.64%) | 31 |
| 합계 | 896/1172 (76.45%) | 1049/1172 (89.50%) | 153 |

`source-rights`·`lineage`·`read-evidence-state`·`record-evidence`·`review-source-rights`·`revise-evidence`·TC `evidence-access`·`fixed-evidence`·DB 접근 reader는 비교 후 branch 100%다. 원천·저장소의 나머지 미실행 경계도 raw JSON에 남겼다. overall 89.50%는 설정된 하나의 overall 기준이 아니다. 변경하지 않은 영역별 기준(domain/application 90%, infrastructure 80%)은 해당 측정 집합에서 통과했다.

원문 [before/coverage-final.json.raw](before/coverage-final.json.raw), [after/coverage-final.json.raw](after/coverage-final.json.raw), 두 json-summary를 원래 바이트로 보존했다. [before.log](before.log)·[after.log](after.log)는 터미널 출력을 보존하며 줄끝 공백·개행만 정규화했다. SHA-256은 branch-delta에 있다. `node docs/operations/enterprise-ai-economics/evidence-coverage/branch-delta.mjs`로 동일 대사를 재현한다. source hash는 당시 `git show 0f52c30:file`의 소스에 대응한다. coverage 비교 후 추가된 엔진 보관 수리는 별도 회귀로 검증했다.

전체 baseline에서는 domain 35개·application 330개·infrastructure 52개의 추가 covered branch가 필요했다. 이번 153개는 동일한 owning 회귀 집합에 대한 실제 증가분이다. 전체 baseline의 일부 분기는 다른 시험에서 이미 실행됐을 수 있어 이 숫자를 전체 부족분에서 그대로 빼지 않는다.

## 신규 시험과 actual/mock 경계

| 파일 | 시험 | 확인한 경계 | 실행 방식 |
| --- | --- | --- | --- |
| `test/unit/domain/enterprise/evidence-rights-boundaries.test.ts` | 22 PASS | 알 수 없는 source/use, 권리 표현 한도, org/mode·공개 범위, 원문 URL, 측정·적용·계약·계보 반례 | 실제 domain 함수, 합성 입력 |
| `test/unit/application/enterprise/evidence-rights-guards.test.ts` | 39 PASS | 미확정·만료·미래 효력, read/process/internal_report 분리, 고정 binding/FX·타깃·조직 대사, fresh 접근 재확인, 장애 전파 | 실제 use-case·guard, 명시적 typed port double |
| `test/unit/application/enterprise/evidence-command-conflicts.test.ts` | 29 PASS | 끊긴 source/control/state/rights 사슬, CAS 경쟁, 정정·철회 상태 전이, 쓰기 시작 전 거부 | 실제 명령, typed repository double |
| `test/unit/infrastructure/persistence/evidence-retention-boundaries.test.ts` | 7 PASS | head generation·시각 모순, 원문 보존 주장, replacement·permissions 위조 | 실제 strict schema |
| `test/integration/db/enterprise/evidence-rights-coverage.test.ts` | 35 PASS | 현재 권리/원문/CSV·TC, 복원 후 동일 멱등 키, rollback·고정 행 불변성, source·capture·rights·evidence·applicability·비용행 사슬 위조 | 실제 디스크 PGlite·migration·Drizzle 공통 UoW·저장소·감사·멱등 store |

DB는 시험별 `.data/evidence-coverage/<UUID>`에 복원한다. 공유 fixture는 정상 migration·seed를 한 번 수행한 dump에서 복원하며, SQL 불변 제약을 해제하지 않는다. 현재 DB 역할이 없는 stale actor의 공개 쓰기, 익명·미등록·삭제 사용자도 실제 접근 reader로 거부한다.

고정 TC의 비용은 독립적인 합성 5,000,000 KRW다. 권리 회수·만료·부정확한 캡처 주장을 거부한 뒤 capture/evidence/TC document·hash·fingerprint·blob 행을 비교한다. 세 자체 일관 manifest 위조는 변경된 inputHash·fingerprint를 재계산하고 strict parser가 성공함을 확인한 뒤 실제 서버 저장소 사슬 대사에서 `INTEGRITY_VIOLATION`으로 거부되는지 검사한다. 동일 멱등 키는 현재 권리 회수 때 캐시를 노출하지 않고, 권리 복원 뒤 원래 run·응답·고정 권리를 반환하며 TC·감사는 각 한 건만 남는다.

`customer` mode·계약·텔레메트리 데이터는 전부 로컬 합성 fixture다. 실제 고객 연결·수입의 완료 증거로 주장하지 않는다. 공개 권한 시험의 새 입력도 명시적 합성 권한 fixture다. 기존 공개 고정자료 연결 회귀는 실제 저장된 catalog 원문·정규화 개정을 사용하며, 제품의 공개 고정자료를 가상 자료로 교체하지 않았다.

## 재현과 통합 의존성

정확한 명령·15개 기존 시험·5개 신규 시험·18개 source include는 [commands.json](commands.json)에 있다. before·after 실행 모두 동일한 저장소 설정을 사용하고 측정 source include만 CLI로 지정했다. threshold·exclude·전체 설정을 낮추거나 바꾸지 않았다.

통합에서 이 신규 시험 커밋을 cherry-pick한 뒤 다른 worker의 결과와 전체 coverage gate를 다시 실행해야 한다. 통합 작업 중인 원장 editor 변경은 읽거나 반영하지 않았다. 이 worker의 최종 호환성 기준은 엔진 보관 수리까지의 clean commit이다. 현재 스레드에서 직접 thread 메시지 도구를 제공하지 않아 최신 baseline 요청은 비동기 질문으로 남겼으며, read-only git 확인으로 위 수리 커밋을 확인했다.

원문 JSON은 .json.raw 파일에 원래 바이트로 보존한다. 이 확장자는 자동 포맷의 재작성을 방지하며 JSON.parse로 읽을 수 있다. 실행 명령은 Vitest가 생성하는 기본 JSON 이름을 사용하므로, 재실행 후 같은 파일에 .raw를 붙이면 대사를 재현할 수 있다.
