# AI Cost Dashboard 인수인계 — 2026-10-09 구현 중단 시점

**2026-10-11 검토 요청·투자 조합 구현 재개:** 사용자의 재개 지시로 DWI-28의 고정 검토 요청과 DWI-36의 저장 투자 조합 조회·화면·API·페이지를 연결했습니다. 25개 파일·106건 회귀와 타입·계층·정적 검사, 합성 SQL/HTTP·React 브라우저에서 저장·충돌·권리 회수·링크 복원을 확인했습니다. [최신 통합 기록](../operations/enterprise-decision-workflow/implementation-20261010/review-portfolio-20261011/README.md)을 먼저 읽습니다. 48 DWI는 verified_local 7개/implemented_local 2개/in_progress 23개/planned 16개입니다. 기존 55개 작업/180개 기준, 8GiB 상한과 고객 연결 보류를 유지합니다. 전체 빌드·실제 Next/Clerk·운영 검증은 남았으며 push·배포는 하지 않았습니다. 아래 중단 기록은 재개 전 상태입니다.

**2026-10-11 최신 중단 인계:** 사용자의 중단 지시에 따라 구현과 병렬 세션을 멈췄습니다. [2026-10-11 인수인계](20261011-pause/README.md)에 마지막 검증 완료 커밋 `e859ab53`, 미커밋 소스·시험 25개, 타입 오류 2건과 미완 연결·검증을 기록했습니다. 이 문서의 이전 경로·HEAD·저장 상한·상태는 각 기록 당시의 값입니다. 현재 재개 경계와 파일·시험 해시는 최신 인수인계를 따릅니다. 문서 작성은 구현 재개 승인이 아닙니다.

**2026-10-11 담당 작업·검토 홈·투자 원가 연결:** 담당·기한·보류·상태 관리와 고정 안건의 비용 추이를 검토 홈에 연결했습니다. portfolio v1을 보관하고 v2에 workflow/TCA 원가와 현재 권리 검사를 연결했습니다. [통합 기록](../operations/enterprise-decision-workflow/implementation-20261010/work-home-20261011/README.md)의 최종 증거와 남은 항목을 따릅니다. 전체 현황·자동 변화 소비자·G08/G09·전체 승인 여정과 최종 검증은 남았습니다. 48 DWI는 verified_local 7개/implemented_local 1개/in_progress 22개/planned 18개이며 기존 55/180 범위는 유지합니다. 실제 고객·운영 DB·push·배포는 하지 않습니다. 앞으로도 병렬 작업은 GPT-6.1 Sol을 사용합니다.

**2026-10-10 재개:** 사용자가 구현 재개와 시험 저장 상한 8GiB를 승인했습니다. 아래 중단 기록은 당시 상태로 보존합니다. 최신 구현·검증과 남은 작업은 [재개 기록](../operations/enterprise-ai-economics/resume-20261010/README.md)을 먼저 확인합니다. 공급 가격·상품 조건·승인 한도·TC 복원 수정, 실제 브라우저 5개 여정과 격리 webpack 빌드를 확인했습니다. 전체 시험은 8,245 PASS/실패 0/보류 48이지만 분기 커버리지 기준 미달이며 P06 공급 입력→승인 연결·전체 11화면/180개 기준 검증이 남아 있습니다. 실제 고객 연결·운영 반영은 계속 보류합니다.

사용자가 “리포지토리에 다른 Agent가 뒤이어 받아서 작업할 수 있게 인수인계 문서 작성”을 요청해 구현을 중단했습니다. **이 문서는 전체 구현 완료 보고가 아닙니다.** 중단 이후 새 구현·시험·build를 시작하지 않았습니다. 직전에 실행 중이던 두 파일의 Prettier 명령은 2026-10-09T13:23:16Z에 exit 0으로 끝났습니다. 후속 Agent는 재개 지시를 받은 뒤 아래 순서로 진행합니다.

원본 폴더에서 시작하는 Claude/후속 Agent를 위한 제품 목적·설계·디렉터리 역할 종합 안내는 [원본 HANDOFF.md](C:/Users/aquap/Desktop/AI%20Cost%20Dashboard/HANDOFF.md)에 있습니다. 두 문서는 서로 연결됩니다.

## 1. 처음 열 위치와 보존할 상태

실제 통합 저장소는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`입니다. 사용자 원본 `C:/Users/aquap/Desktop/AI Cost Dashboard`와 혼동하지 마세요. 통합 제품 코드가 원본에 전부 반영된 상태가 아닙니다.

| 항목 | 중단 시점 실측 |
| --- | --- |
| 통합 제품 HEAD | `475d4ee75034c1320e8971988f967b8437a6c340` |
| 통합 branch | `codex/windows-enterprise-integration` |
| 통합 Git root | `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration` |
| 사용자 원본 HEAD | `0e69175216f334994b85529536b16b333a681824` |
| 사용자 원본 branch | `codex/phase2c-data-integration` |
| UI worker HEAD | `218e0dbde0e98da7823083b5657e44837ea4e2a0`, branch `codex/windows-enterprise-ui-v6v7` |
| 사용자 3193 고정 candidate | `80dafb4c633ba9629683a60201a7242b5c5ee475`, 제품 baseline `96ea1c00` |
| 공급 소비 UI 별도 candidate | worktree 목록에서 `provider-consumer-475d/candidate`, 당시 HEAD `a0895daa3b38af99d9dbabcaf110b662e1f83b60`; 통합 475d와 동일하다고 가정하지 않음 |

이 문서를 커밋하면 문서 커밋 HEAD가 제품 HEAD 위에 추가됩니다. 제품 검증의 기준은 계속 `475d4ee7`이고, 문서 commit 자체를 새 제품 검증으로 취급하지 않습니다. [실측 상태 JSON](handoff-state-20261009.json)에는 원본과 통합의 전체 dirty 목록, 코드 SHA256, 계획 SHA256, 마지막 guard receipt가 있습니다. [worktree 전체 목록](worktrees-20261009.txt)은 각 leaf의 정확한 경로·branch·HEAD를 담습니다.

**통합의 미커밋 변경은 다음과 같습니다. 코드 두 파일과 raw 증거는 문서 전용 commit에 섞지 않습니다.**

- `test/support/enterprise-canonical-bridge-seed.ts`: 새 격리 canonical run에만 쓰는 합성 서비스·근거 seed helper.
- `test/integration/http/enterprise/canonical-bridge-mapping-seed.test.ts`: 실제 production UoW/HTTP 매핑 반례와 정상 저장·재조회 시험. 기대값 교정 후 재시험은 미실행.
- `docs/operations/enterprise-ai-economics/canonical-bridge-seed/native/`: 마지막 타입·native FAIL·format 로그와 guard receipt 12개. 미커밋 상태 그대로 보존.
- `output/`: 이전부터 있던 사용자/작업 산출물. 삭제·복원·일괄 stage 금지.

두 코드 파일은 위 통합 경로에 실제로 남아 있고, 길이와 SHA256을 상태 JSON에 기록했습니다. 사용자 원본에는 기존 추적 변경·삭제 표시·미추적 파일이 다수 있습니다. 원본의 전체 목록은 상태 JSON의 `originalStatusBeforePointer`를 확인하세요. 원본의 `reviewed-sources.json` 삭제 표시와 `sources/reviewed-sources.json` 추가도 기존 상태이며 이 인수인계에서 바꾸지 않았습니다. 사용자 파일을 `reset --hard`, `clean`, 일괄 restore, 다른 OS의 과거 구현으로 덮어쓰지 마세요.

## 2. 구현과 판정의 원본 — 55개 작업, 180개 기준, 11개 화면

먼저 [AGENTS.md](../../AGENTS.md)를 읽고 관련 로컬 규칙과 `.agents/skills`, 필요한 Codex memory를 확인합니다. 코드 탐색은 AGENTS의 Graft 지침을 따릅니다. Next.js 관련 코드를 바꾸려면 설치된 `node_modules/next/dist/docs/`의 해당 가이드를 먼저 읽습니다.

다음 문서와 CSV가 현재 계획의 원본입니다.

1. [상위 구현 계획](../plans/PLAN_enterprise-ai-economics-implementation.md), [실행 자료 README](../plans/enterprise-ai-economics/README.md)
2. [01 통합 계약](../plans/enterprise-ai-economics/01-integration-contracts.md)
3. [02 작업 명세](../plans/enterprise-ai-economics/02-work-packages.md)
4. [03 화면 구현](../plans/enterprise-ai-economics/03-screen-implementation.md) — S01~S11
5. [04 검증·이행](../plans/enterprise-ai-economics/04-verification-and-delivery.md)
6. [05 현재 구현 범위](../plans/enterprise-ai-economics/05-current-delivery-scope.md) — 실제 고객 연결 보류와 mock 대체
7. [55개 실행 원장](../plans/enterprise-ai-economics/execution-ledger.csv), [180개 기준 연결표](../plans/enterprise-ai-economics/acceptance-task-map.csv)
8. [기존 TC52 연결표](../plans/enterprise-ai-economics/tc-work-package-map.csv), [원래 TC 수용 조건](../plans/tca-clustermax/acceptance-implementation.csv)
9. [공식 통합 진행 기록](../operations/enterprise-ai-economics/implementation-progress.md)

중단 시점 CSV 실측은 작업 55행/고유 ID 55개, 수용 기준 180행/고유 ID 180개입니다. 상위 계획·01~05 문서와 180 기준 원문은 사용자 원본과 통합의 SHA256이 같습니다. 실행 원장은 두 저장소의 SHA256이 다릅니다. 이는 별도 진행 기록의 차이이며 어느 쪽을 자동 덮어쓰지 않습니다. 정확한 해시는 상태 JSON에 있습니다.

실행 원장의 `planned 45 / implemented 6 / contract_ready 3 / verified 1`과 기준 연결표의 `planned 180`은 오래된 기록 상태가 섞인 값입니다. **미구현 45개 또는 완료 1개로 환산하지 마세요.** 실제 코드와 각 checkpoint 증거를 대사해야 합니다. 역사적 `96 PASS / 84 PARTIAL_PASS`도 당시 판정이며 현재 전체 완료 수가 아닙니다. 아래 최신 결과와 원래 oracle을 조합해 다시 판정합니다. 단위·mock 시험 수를 기능 완료율로 바꾸지 않습니다.

Mac의 과거 PLAN52 통합본 `02725f3`은 원격 main에 반영되지 않은 별도 작업이었습니다. Windows의 최신 계획과 현재 통합을 그 코드로 대체하지 않습니다.

## 3. 이미 연결된 제품 코드와 최신 checkpoint

로컬 통합에는 공통 권한·트랜잭션·멱등·불변 개정·strict reader/backup, 고정 근거와 현재 사용권, 서비스/안건/원장/측정/경제성/투자/운영/보고·공유, 청구 반사실·공유자원 native TC, 11개 화면의 합성 저장과 서버 연결 코드가 있습니다. 각 기능이 구현되어 있다는 사실과 전체 사용자 여정이 검증되었다는 판정은 구분합니다.

| checkpoint | 연결 내용 | 관련 증거 |
| --- | --- | --- |
| `dfd5d442` | 공급상품 typed 저장, 정식 0052/6 tables, 같은 tx UoW·감사 5개·권리·가격 history·Next routes | [provider common](../operations/enterprise-ai-economics/provider-offerings-common/README.md) |
| `bed2d451` | S07 계약 전환 패널, TC 고정 결과 drawer·현재 권한·CSV 조립, 이전 금액 중복 표시 제거 | [canonical UI 증거 폴더](../operations/enterprise-ai-economics/canonical-ui-assembly/) |
| `38fd955e` | 실제 기존 계산 project → 고정 workload mapping/split policy → service ledger → TC, 정식 0053, 과거 run 보존 | [legacy bridge](../operations/enterprise-ai-economics/legacy-service-bridge/README.md) |
| `96ea1c00` | UI canonical 수신·고정 계약 인식 정책 증거 보존 | 진행 기록과 UI receipt; 3193 제품 기준선 |
| `475d4ee7` | 공급 frozen UUID/hash/priceBasis → 원장·TC·상품조건 새 원가 개정, 명시 FX·현재 권리·SQL 보호·strict backup | [provider consumer](../operations/enterprise-ai-economics/provider-input-consumers/README.md) |

`475d4ee7`은 정식 migration `0000~0054`, schema 169 tables 상태입니다. 실제 운영 DB에 적용한 상태가 아닙니다. 원래 `Input7/Result3`, kernel, 기존 저장 run/artifact는 보존합니다. 고객 API·Clerk 실제 인증·운영 실행·지급을 활성화하지 않았습니다.

필수 공통 계약은 다음과 같습니다. 작업 root의 파일도 같이 보존합니다.

- [공급 소비 API/body/result/capability 계약](../../../integration-provider-consumer-contract-475d4ee7-20261009.json)
- [475d runtime exact blob 계약](../../../integration-canonical-runtime-contract-475d4ee7-20261009.json): static committed closure 871 files / 36,895,642 bytes / unresolved 0. 실제 브라우저 통합 통과를 뜻하지 않습니다.
- [고정 legacy 서비스 bridge 계약](../../../integration-legacy-service-bridge-contract-20261009.json)
- [공급 소비 checkpoint 인계](../../../integration-provider-consumer-frozen-handoff-20261009.md): 여기의 “source clean/output만 존재”는 당시 상태이며 현재 미커밋 두 파일은 1절을 따릅니다.
- [현재 기준 대사 JSON](../../../integration-remaining-criteria-20261009.json): 역사적 결과와 최신 5개 기준 재검토를 구분합니다.
- [180 원문 대사 보고](../operations/enterprise-ai-economics/latest-readiness-reconciliation-20261009/README.md), [최종 검증 순서](../operations/enterprise-ai-economics/final-readiness-review-20261009/final-gates.md)

공급 소비 POST는 `/api/organizations/{organizationId}/enterprise/provider-input-consumers/preview`, `/ledgers`, `/commercial-plans/{entityId}/revisions`입니다. 실제 body는 계약 JSON과 `src/infrastructure/http/routes/provider-input-consumers-api.ts`를 기준으로 사용합니다. 서버가 고정 수량×단가를 계산하며 client 금액을 신뢰하지 않습니다. 상품조건은 동일 기간·통화만 채택하고 판매가격·수요를 보존합니다. 비용 부분합을 전체 TCA 또는 실현 ROI로 표시하지 않습니다. 미확인 public/technical 점수·등급은 null이고 임의 0/최저등급을 만들지 않습니다. 기능 flag 기본 false와 현재 `read/process/internal_report`, 고정 processing-rights head, 멱등 replay 검사를 보존합니다.

## 4. 최신 검증과 과거 검증을 구분할 것

### 제품 checkpoint `475d4ee7`에 연결된 국소 검증

[provider-input-consumers/quality.json](../operations/enterprise-ai-economics/provider-input-consumers/quality.json)과 [proof manifest](../operations/enterprise-ai-economics/provider-input-consumers/proof-manifest.json), native 원본을 확인합니다.

- `native-10`: 실제 로컬 PGlite 정식 migration/UoW/HTTP/SQL/암호화 backup 14/14 PASS, 약 50.35초.
- `regression-2`: producer 10 + disk lineage 13 + schema unit 1 = 3 files / 24 PASS, 약 69.85초.
- typecheck PASS, scoped ESLint warning 0, Prettier PASS, architecture 1804 modules/9622 dependencies PASS, db:check 169 tables/no drift PASS, static artifacts PASS.
- 위 테스트의 업무 금액·자료는 합성 demo/hypothesis입니다. 공개 범위 FX fixture를 썼다는 결과를 실제 공개 환율 수집·고객 정산 검증으로 확대하지 않습니다.
- 공급 평가/가격/입력/원장/TC/상품조건 과거 개정 불변, 현재 권리 회수·철회·만료 차단, 지원료 간접 source 권리, SQL 자기일치 위조 거부, audit rollback을 검증했습니다. **양의 승인 금액 불변 oracle과 consumer canonical browser는 아직 남았습니다.**

### 마지막 미커밋 seed 작업의 실제 결과

[canonical-bridge-seed/native](../operations/enterprise-ai-economics/canonical-bridge-seed/native/)는 미커밋 원본입니다.

| 명령 | UTC 종료 | 결과와 범위 |
| --- | --- | --- |
| `type-2` | 13:17:52Z | FAIL: quantity unit 타입, 실제 목록 메서드 이름, identity archivedAt 누락. 교정 전 기록 보존 |
| `type-3` | 13:19:53Z | PASS exit 0, 13.29초. 두 새 파일을 포함한 타입 검사 |
| `native-1` | 13:22:07Z | FAIL exit 1, 21.33초. 기간/단위/모집단 불일치 422 세 반례와 정상 HTTP 201까지 도달 후 allocation 기대값에서 org/mode 두 필드를 빠뜨려 실패 |
| `format-1` | 13:23:16Z | PASS exit 0. allocation 기대값 교정 뒤 두 파일 서식 검사/정리. 중단 시 이미 실행 중이던 명령 |

정상 allocation 응답에는 `organizationId`와 `dataMode`가 들어가며 이는 기존 typed 계약입니다. 미커밋 시험은 현재 두 필드를 기대값에 포함하도록 교정되어 있습니다. **교정 뒤 native 재실행·멱등 replay·최종 list assertion 확인은 미실행**이며 새 PASS로 기록하지 않습니다. 이 helper를 사용자 3193 source나 DB에 반영하지 않았습니다.

### 과거 전체 검증

최초 whole frozen `4702d275`의 804 files / 8,116 tests는 8,061 PASS / 7 FAIL / 48 SKIP, exit 1이었습니다. 실패 때문에 coverage 비율 보고서는 없었습니다. 공통 기대값 6개와 CSS 13px 교정의 국소 후속 증거는 있으나 최신 475d 전체 coverage/build/전체 browser가 다시 통과한 것은 아닙니다. raw 전체 결과는 작업 root `final-gates/a33848bb-50f7-4f93-b2e6-5d59c074afba`와 공식 진행 기록을 확인합니다. 과거 gate나 worker leaf PASS를 최신 통합 HEAD 전체 PASS로 복사하지 마세요.

UI worker의 canonical S07/TC+CSV 2개 browser PASS와 사용자 진입 4개 페이지 검증은 별도 고정 96ea/80daf 계열 증거입니다. 최신 공급 소비 475d의 browser PASS로 확대하지 않습니다. UI의 새 candidate a0895d 후속 결과는 해당 worker 인계와 원본 로그를 추가 대사해야 합니다.

## 5. 현재 가장 구체적인 실패 — canonical bridge setup 422

실제 Chromium 실행은 다음 위치에 보존되어 있습니다.

`C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-ui-v6v7/output/enterprise-ui-v6v7/canonical-browser/b24a9579-8a81-48b7-8503-399a173d0516/`

`browser-bridge-r1/command.log`, `browser-results.json`, `browser/<시험 디렉터리>/trace.zip`, `workload-source-preflight.json`을 확인합니다. 실패는 화면 채택 전에 첫 workload-binding을 만드는 setup POST입니다. `canonical-service-bridge.spec.ts`의 기대 status 201에 실제 422가 반환되었습니다.

```text
POST /api/organizations/00000000-0000-4000-8000-000000000201/enterprise/workload-bindings
HTTP 422
code: VALIDATION_FAILED
message: 입력 항목을 확인한다.
retryable: false
requestId: c0c513e2-e343-4c43-81de-f2d1813a26da
```

trace에서 세션·근거 payload를 제외해 확인한 요청 업무 필드는 다음과 같습니다. 근거 refs가 포함된 전체 요청 원본은 위 trace에 남아 있습니다.

```json
{
  "dataMode": "demo",
  "fields": {
    "projectId": "ee90103e-555b-4a5e-ab33-f9e3a2135a5f",
    "projectWorkloadId": "aa2dbc8f-d6a3-4029-a311-e123069e8d1a",
    "scenarioRevisionId": "b78d46af-2344-4c56-8ce4-e6d1749f4661",
    "allocations": [{
      "serviceId": "00000000-0000-4000-8000-000000001001",
      "serviceRevisionId": "5661d7d9-4228-4929-ad38-272dff85807b",
      "quantity": "100",
      "share": "1"
    }],
    "unallocatedQuantity": "0",
    "unallocatedShare": "0",
    "splitPolicyRevisionId": null
  }
}
```

등록 source는 `seedUiLegacy`의 `mappingSource.quantity`: 2026-10-01~2026-11-01, timeZone `Asia/Seoul`, unit `request`, population `declared-cohort`입니다. 기존 `createUiV6V7Fixture` service는 timeZone `UTC`입니다. `WorkloadMappings.references`의 L274~280은 기간 포함과 timeZone 일치를 요구하므로 이 요청을 올바르게 거부합니다. 기존 telemetry는 원단위·모집단·적용 target 서비스 개정도 맞아야 합니다.

진행하던 해결책은 **새 독립 합성 서비스+source/capture/rights/state/evidence/applicability를 같은 tx에서 저장**하는 미커밋 `seedCanonicalBridgeMapping`입니다. 입력은 `{unitOfWork, context, scope, quantity: registered.quantity}`, 결과에 `{serviceId, serviceRevisionId, evidence, syntheticDependency:true}`가 있습니다. 원문은 명시적 합성 fixture, `obtainedBy=estimated`이며 실측으로 표시하지 않습니다. 등록량 기간·단위·모집단과 새 target을 고정합니다. 기존 서비스 개정/기록을 변경하거나 strict checks를 약화하지 않습니다. 현재 native 기대값 교정 후 재검증과 UI 연결이 남아 있습니다. [진단 인계](../../../integration-canonical-bridge-422-diagnosis-20261009.md)도 확인하세요.

자동 승인 검토가 trace 전체 snapshot·근거 payload 및 journal 전체 출력은 거부했습니다. 쿠키·인증·세션·근거 원문 노출 위험 때문입니다. 이후 path/status, 선택한 UUID·수량·오류 코드만 출력하는 whitelist 읽기가 허용되어 진단을 진행했습니다. 우회해서 전체 trace나 헤더·토큰을 출력하지 마세요. 민감 출력 제한 때문에 제품 기능을 UNRUN으로 숨긴 것은 아닙니다.

## 6. 남은 구현·검증과 다음 5단계

중단 지시가 현재 우선입니다. 다음 단계는 후속 재개 지시가 있을 때 실행합니다.

1. **상태와 증거 고정 확인.** 이 문서·AGENTS·55/180 원문·공식 진행 기록을 읽고 integration/UI candidate/original HEAD와 dirty를 다시 확인합니다. worktree별 통합 receipt와 정확 blob 계약을 대사합니다. 사용자 3192/3193 세션은 그대로 둡니다.
2. **bridge setup 수리 검증.** 미커밋 seed/test의 SHA256을 상태 JSON과 대사하고, 기대값 교정 후 단일 native를 먼저 재실행합니다. 신규 합성 seed를 새 isolated canonical source/DB에만 공급하고 실제 브라우저에서 preview 취소→채택→중복 클릭/재조회→TC 고정→현재 권한/CSV를 검증합니다. 초기 실제 422와 skip 결과를 보존합니다.
3. **공급 소비와 양의 승인 금액.** 475d producer→consumer의 actual Next API/DB/UI 여정을 연결합니다. P06은 고정 TCA·typed requirement/boundary를 갖춘 정상 승인/승인 금액을 실제 저장한 뒤 공급 평가를 수정해 계산·승인 금액/해시 불변을 검증해야 합니다. `test/support/enterprise-acceptance/authorization-fixture.ts`와 `enterprise-evidence-mutation-full-oracle.ts`의 정상 승인 경로를 참고합니다. 조회용/순수 fixture를 실제 승인으로 가장하거나 unknown/부분 TCA를 full approval로 만들지 않습니다. 이 흐름은 아직 새 구현하지 않았습니다.
4. **하나의 frozen source에서 최종 gate.** UI와 순서를 맞춰 bounded type/lint/format/arch/db/static → 전체 coverage → 격리 webpack build → 11화면/J01~J10 실제 Chromium·반응형·중단/재시도·뒤로가기·빈상태·권한·철회 → 필요한 local PG 독립 연결/복원·성능을 실행합니다. 새로운 migration/schema/source를 사용 중 사용자 runtime에 교체하지 않습니다. storage cap 안에 들어오는 예약만 사용합니다.
5. **원래 180 oracle 최종 판정.** 주담당·보조담당 증거를 모두 연결해 55개 작업의 완료 의존성과 각 criterion의 전체 oracle을 대사합니다. P02/P03/P06/T10/EE-CALC-02는 현재 전체 PARTIAL입니다. 나머지 역사적 84개도 최신 전체 판정이 아니며 `integration-remaining-criteria-20261009.json`과 기준 원문을 직접 확인합니다. 계약 준비/국소 PASS/통합 PASS/customer 보류를 구분하고 완료를 과장하지 않습니다.

## 7. 실행 중 서버와 읽기 전용 확인 명령

2026-10-09 인계 시점에 두 포트는 LISTEN 상태였습니다. PID는 재시작되면 달라지므로 다시 확인합니다.

| 포트 | PID | 용도 |
| --- | --- | --- |
| 3193 | 70116 | 사용자 최신 고정 canonical UI, `http://localhost:3193/enterprise/synthetic-server/screens/actuals`, 96ea baseline/80daf receipt |
| 3192 | 14192 | 기존 사용자 preview, source 8654ceb 계열/0049 journal |

어느 세션도 종료·대체·HMR 수정하지 않았습니다. 다른 작업자의 process/DB를 종료하지 마세요. 새 검증은 고유 port/DB/run UUID/source 작업폴더를 사용합니다. 기존 preview에 최신 0054를 적용하면 안 됩니다.

PowerShell에서 읽기 전용 상태 확인:

```powershell
$repoPath = 'C:\Users\aquap\Documents\Codex\2026-10-07\task\enterprise-integration'
Set-Location -LiteralPath $repoPath
git -c "safe.directory=$repoPath" status --short
git -c "safe.directory=$repoPath" log -1 --format='%H %D %s'
git -c "safe.directory=$repoPath" worktree list --porcelain
Get-NetTCPConnection -State Listen -LocalPort 3192,3193 | Select-Object LocalAddress,LocalPort,OwningProcess
```

전역 `git config --global safe.directory`를 바꾸지 않습니다. 실행 계정 차이는 위처럼 명령별 지정으로 처리합니다. Node/Python/환경 파일에서 credentials·DB URL을 출력하거나 커밋하지 않습니다.

후속 재개 이후 **guard 검토가 선행된 경우에만** 단일 bridge 시험을 재현하는 기존 명령:

```powershell
Set-Location -LiteralPath 'C:\Users\aquap\Documents\Codex\2026-10-07\task\enterprise-integration'
python -X utf8 ..\run-canonical-bridge-seed.py native-2
```

이 명령은 중단 이후 실행하지 않았습니다. root 실행기는 Git에 추적되지 않으므로 원 파일을 보존하거나 읽고 재작성해야 합니다. 소스 타입/Graft 조회는 설치된 pnpm의 다음 경로를 사용했습니다.

```powershell
node C:/Users/aquap/AppData/Roaming/npm/node_modules/pnpm/bin/pnpm.cjs graft skeleton src/application/enterprise/use-cases/workload-mappings.ts
```

전체 품질 명령 정의는 `package.json`과 AGENTS가 원본입니다. 최신 dirty 상태를 모르고 `pnpm build`/coverage를 직접 시작하지 마세요.

## 8. 4GiB guard의 정확한 위치와 경계

한도는 aggregate **4,294,967,296 bytes**, 최소 free **17,179,869,184 bytes(16GiB)**입니다. 자동 삭제·외부 distDir·junction·cap 변경·root 누락으로 우회하지 않습니다. reservation은 산술 검사이며 OS quota나 독립 process 전역 예약이 아닙니다. 여러 heavy run을 동시에 예약하지 않습니다.

- 정식 크기 측정/링크 거부 모듈: `enterprise-integration/test/support/enterprise-test-storage-budget.mjs`
- fixture 저장 계약: `enterprise-integration/test/support/enterprise-test-storage.ts`
- UI 원래 aggregate guard: `enterprise-integration/docs/operations/enterprise-ai-economics/ui-worker-tca-lineage/native/aggregate-guard.mjs` (UI worktree에도 동일 경로 존재)
- 기본 root와 사용자 preview 추가 root: 작업 root `integration-preview-guard-verdict-20261009.json`의 `normativeRootsForNextPreview` 7개. 상위 output/docs 전체를 무조건 중복 합산한 값과 구분합니다.
- 실제 최신 scoped runner: 작업 root `run-canonical-bridge-seed.py`. 위 7개 + integration의 `canonical-ui-assembly/native`, `provider-offerings-common/native`, `legacy-service-bridge/native`, `provider-input-consumers/native`, `canonical-bridge-seed/native` = 12 roots.
- 실행/검사 공통 구현: 작업 root `run-integration-final-gates.py`의 `guard/execute`. **기본 runner는 과거 3 roots 설정이므로 그대로 latest whole에 쓰지 마세요.** scoped runner의 전체 root union과 새 output path를 반영해야 합니다.
- 공급 소비 마지막 frozen runner: 작업 root `run-provider-input-consumers.py` (11 roots/320MiB reservation).
- 최신 실측 receipt: `canonical-bridge-seed/native/format-1-result.json`의 postflight. 2026-10-09T13:23:18Z, total **3,410,748,113 bytes**, free **231,516,217,344 bytes**, 삭제 0. 현재 여유라고 재사용하지 말고 새 실행 직전에 다시 측정합니다.

단일 native는 335,544,320 bytes(320MiB) 산술 예약으로 실행했습니다. 과거 whole build runner의 1GiB 예약은 위 latest total에 더하면 4GiB를 넘습니다. build용 실측 한도와 실행 순서를 검토하지 않고 바로 시작하지 마세요. 기존 `.data`, output, caches, closed DB, 원본 RED/native 증거를 삭제해 공간을 확보하는 작업은 승인되지 않았습니다.

## 9. 승인·운영·고객 연결과 공통 파일 소유권

- **현재 사용자 지시는 구현 중단/문서 인계입니다.** 이 인수인계를 재개 승인으로 해석하지 않습니다.
- main 관련 과거 조건부 승인 문구와 충족 조건은 원 대화/운영 반영 검토에서 확인해야 합니다. “전체 권한 부여”를 조건 없는 main push/merge/배포 승인으로 확대하지 않습니다. 이 작업에서는 push/merge/deploy를 하지 않았습니다.
- 운영 DB 백업/복원·migration 변경 승인 hold는 별도입니다. 로컬 PGlite/합성 fixture 결과로 운영 승인 조건을 대체하지 않습니다.
- 실제 고객 연동 CUSTOMER-01~05, 실제 인증/지속 접근, 고객 파일 수입·외부 발송·유료 모델 호출·실제 지급은 보류입니다. 공개 자료와 합성 mock에 기반한 로컬 제품 구현 범위는 05 문서를 따릅니다.
- 기존 공통 계약/UoW/composition/schema/index/journal/numbered migrations/audit registry/공식 진행 대장은 통합 owner의 범위였습니다. leaf worker는 독립 파일과 제안 DDL을 제공했습니다. 새 Agent는 공통 소유권과 선행 계약을 먼저 고정한 뒤 작업을 나눕니다. 부모가 별도 세션을 생성했으므로 기존 세션과 중복 worker를 임의 생성하지 않습니다.
- 사용자 원본·다른 worktree·3192/3193·기존 output/·native/log/trace·closed DB·검토/복원 자료를 보존합니다. Windows 파일 삭제·move는 이번 인계 범위에 없습니다.

## 10. 원래 55개 ID와 의존성 빠른 색인

아래는 중단 시점 통합 실행 원장의 `entry_dependencies`와 `completion_dependencies`를 그대로 옮긴 색인입니다. 완료 판정 표가 아닙니다. 제목·oracle·산출물·담당·준비 gate는 원본 CSV/02 명세를 확인합니다. 설명을 새로운 강제 선행으로 확장하지 않습니다.

| 작업 ID | 착수 의존 | 완료 의존 |
| --- | --- | --- |
| E01-1 | — | — |
| E01-2 | E01-1 | — |
| E01-3 | E01-2 | — |
| E01-4 | E01-2 | — |
| E01-5 | E01-3;E01-4 | — |
| E01-6 | E01-5 | — |
| E02-1 | E01-2 | — |
| E02-2 | E01-5 | — |
| E02-3 | E01-4;E02-2 | — |
| E02-4 | E02-3 | — |
| E02-5 | E02-1;E02-2 | — |
| E02-6 | E02-3 | — |
| E03-1 | E01-2;E02-3 | — |
| E03-2 | E03-1;E01-5 | — |
| E03-3 | E02-2;E03-2 | — |
| E03-4 | E03-3 | — |
| E03-5 | E03-1;E03-3 | — |
| E03-6 | E03-5 | — |
| E03-7 | E03-4;E03-6;E01-5 | — |
| E04-1 | E01-5;E02-3 | — |
| E04-2 | E04-1;E03-2 | — |
| E04-3 | E04-2;E03-4 | — |
| E04-4 | E01-4;E02-2 | — |
| E04-5 | E04-4;E03-3 | — |
| E04-6 | E04-3;E04-5;E04-7;E04-8 | — |
| E04-7 | E04-4;E03-3 | — |
| E04-8 | E04-4;E03-4 | — |
| E05-1 | E03-2;E01-5 | — |
| E05-2 | E04-2;E05-1 | — |
| E05-3 | E03-7;E04-6;E05-2 | — |
| E05-4 | E05-3 | — |
| E05-5 | E05-4;E01-4 | — |
| E05-6 | E05-3;E05-5 | — |
| E05-7 | E04-5;E04-8;E03-4 | — |
| E06-1 | E02-3;E03-1 | — |
| E06-2 | E06-1;E01-5 | — |
| E06-3 | E06-2;E05-4 | — |
| E06-4 | E06-3;E03-7 | — |
| E06-5 | E03-4;E04-4 | — |
| E06-6 | E06-5;E06-2 | — |
| E07-1 | E01-2;E01-4 | — |
| E07-2 | E03-1;E05-6 | — |
| E07-3 | E03-7 | — |
| E07-4 | E04-6 | — |
| E07-5 | E05-6 | — |
| E07-6 | E06-4;E06-6 | — |
| E07-7 | E07-1 | — |
| E07-8 | E07-2;E07-3;E07-4;E07-5;E07-6;E07-7 | — |
| E08-1 | E01-2 | — |
| E08-2 | E01-3;E01-5 | — |
| E08-3 | E01-4;E05-5 | — |
| E08-4 | E07-8 | — |
| E08-5 | E08-2 | — |
| E08-6 | E01-6;E08-2 | — |
| E08-7 | E08-3;E08-4;E08-5;E08-6 | E08-1;E08-2;E08-3;E08-4;E08-5;E08-6 |

## UI 담당 종료 인계 추가 — 2026-10-09

UI 문서 전용 커밋은 `ae0b87de12c372d1aa309b37a6252f952a4e1d66`입니다. 제품 parent는 `218e0dbde0e98da7823083b5657e44837ea4e2a0`이며 두 SHA의 의미를 구분합니다. [UI_HANDOFF.md](C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-ui-v6v7/docs/handoff/UI_HANDOFF.md)를 읽고 소유권·receiving-only SHA·정확한 raw 증거를 확인합니다. UI도 구현·시험·build를 중단했고 3192/3193을 보존했습니다. 이번 인계에서 UI 제품 코드나 commit을 cherry-pick하지 않았습니다.

475d UI candidate의 실제 위치는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-ui-v6v7/output/enterprise-ui-v6v7/tca-lineage/provider-consumer-475d/candidate`입니다. 이 안에 다음 **미커밋 5파일**이 있으며 신규 코드에 format/typecheck/lint/owning test/browser/build를 실행하지 않았습니다. 단순 초안이고 현재 사용자 3193 source에 들어 있지 않습니다.

| 파일 | 미완 초안의 역할 |
| --- | --- |
| `src/app/enterprise/server/server-ledger-tca-panel.tsx` | 공급 패널·새 가격 부분합 원장의 TC 입력 callback |
| `src/app/enterprise/server/server-product-panel.tsx` | 상품 원통화·복원·공급 원가 개정 callback |
| `src/app/enterprise/server/server-investment-workflows-panel.tsx` | 승인 비용 기준·통화·평가액·한도 표시와 미산정 저장 제한 |
| `src/app/enterprise/server/server-provider-input-panel.tsx` | 공급 상품/가격/독립 채널/고정 입력/preview·cancel·save 초안 |
| `src/infrastructure/api-client/enterprise-provider-input-api-client.ts` | 기존 typed provider 요청/반환을 사용하는 client |

각 파일의 실제 길이/SHA256은 통합 `docs/handoff/handoff-state-20261009.json`의 `uiHandoff`와 UI 문서에 기록했습니다. 공급 panel·adapter·승인 금액 흐름을 검증된 제품으로 취급하지 않습니다. `ProviderOfferingApprovalTarget`은 고정 참조이며 실제 투자 승인 API 소비 계약이 별도로 필요합니다. 새 endpoint를 추측하거나 unknown/direct_only를 full_tca 승인으로 승격하지 않습니다.

candidate는 `--no-checkout` 후 명시 runtime 경로를 받은 checkout입니다. materialize되지 않은 unrelated tracked asset/report가 `D`처럼 보여도 제품 삭제로 간주하지 않습니다. `git add -A`나 일괄 restore를 하지 않습니다. runtime-generated tsconfig/next-env도 사용자 세션에서 되돌리지 않습니다. 475d 수신 meta는 closure871이라고 기록되어 있지만 UI의 새 전체 blob 검증은 아직 미실행입니다.

UI의 확정 96ea 보고는 `enterprise-ui-v6v7/docs/operations/enterprise-ai-economics/ui-worker-canonical-browser-96ea1c00/README.md`와 manifest/verification/acceptance CSV를 확인합니다. 실제 canonical S07/TC·CSV 2 unique cases/104 Next 요청, owning58파일/221 unique tests, ordinary Chromium4페이지는 그 기준선의 PASS입니다. 신규 475d5파일/P02/P03/P06/browser/정상 승인 금액/서비스 bridge 본여정은 UNRUN입니다. 수신 전용 `96ea1c00`, `475d4ee7` 및 fcf/17f/80d의 복제 b2df/44e/a089를 신규 UI 제품 SHA로 중복 반영하지 않습니다.

bridge422의 export된 정확한 업무 요청·응답은 UI 보고의 `bridge422-handoff/request-body-original.json`, `response-body-original.json`, `strict-fields-parse.json`, README에 있습니다. 원래 request는 strict schema parse PASS이고 실제 HTTP422입니다. 서비스 effectivePeriod GET이 trace에 없고 응답은 generic422이므로, **최초 기간/시간대 불일치는 코드·fixture로 지지되는 추론**입니다. 서버 제품 defect가 확인되었다고 단정하지 않습니다. unit/population/현재권리/target 후속 검증도 유지합니다. trace의 세션 필드는 복사·출력하지 않습니다.

두 사용자 세션은 memory DB(dataDirectory:null)여서 restart하면 사용자의 현재 기록이 사라집니다. 3193 server70116/supervisor78596/guard72028, 3192 server14192/supervisor42868/guard40748입니다. 3193 output은 UI root의 `output/enterprise-ui-v6v7/user-preview/canonical-ready-2c6a19d2-3b4a-49b3-b811-38687dfaf7d2`이고 `launch-plan.json`/guard jsonl이 **현재 LIVE 16 roots**를 담습니다.

UI 마지막 guard receipt 2026-10-09T13:31:34.328Z는 total3,467,109,734bytes +320MiB=3,802,654,054bytes, free231,277,932,544bytes입니다. 이 16-root guard에는 integration의 `provider-input-consumers/native`가 빠져 있습니다. integration의 이전 12-root receipt와 root 집합이 다르므로, 재개할 때 **현재 LIVE16 + 모든 신규 native/cache/output의 정확한 union과 조상 중복 제거**를 확인해야 합니다. 기존 LIVE guard를 hotpatch하거나 누락한 root로 한도를 우회하지 않습니다. 새 guard·free port·cold cache·fresh0054 DB 계획을 먼저 조율합니다. cold-cache 최소치는 아직 미측정입니다.
