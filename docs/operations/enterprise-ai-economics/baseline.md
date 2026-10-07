# 전사 기능 구현 전 기존 동작 기준선

2026-10-07 E01-1/TC1-1에서 수집한 로컬 보존 기준선입니다. 착수 HEAD는 `d5dd3a367e982192b7d1c8d0b0b9912881ae10fc`, 브랜치는 `codex/phase2c-data-integration`입니다. 계획의 조사 HEAD `1a2d908`와 구분합니다. 운영 DB·환경 파일·실제 고객 자료를 조회하지 않았습니다.

## 1. 착수 상태와 변경 범위

착수 시 다음 경로에 기존 미커밋 변경이 있었습니다. 경로 이름만 기록하며 원문은 이번 fixture에 복제하지 않았습니다.

```text
 M .prettierignore
 M .vercelignore
 M AGENTS.md
 M AI-Cost-Module-Design.ko.md
 M AI-Cost-Web-Plan.ko.md
 M eslint.config.mjs
 D reviewed-sources.json
 M vercel.json
?? .design-autopilot/project/reviews/
?? .impeccable/critique/
?? README.md
?? docs/README.md
?? docs/maintenance/
?? sources/reviewed-sources.json
```

이번 작업은 다음 세 파일만 작성합니다. 제품 코드와 기존 SQL은 수정하지 않습니다.

- `test/support/enterprise/legacy-baselines.ts`: 입력·정규 형태·개정 해시·엔진·결과/문서 해시·승인 금액의 고정 선언입니다.
- `test/integration/infrastructure/enterprise-legacy-baseline.test.ts`: 기존 reader·정규화·개정 writer·계산·예산 승인/조회·공유 주소 왕복을 직접 호출합니다.
- `docs/operations/enterprise-ai-economics/baseline.md`: 수집 근거와 검증 한계를 기록합니다.

## 2. 고정 입력과 해시

기존 `syntheticScenario`, `hardwareScenario`, `concrete-api` 합성 fixture를 사용합니다. 기대 정규 입력은 제품 정규화 함수를 호출하지 않는 별도 선언입니다. 개정 해시는 착수 코드에서 한 번 수집한 값을 문자열로 고정합니다. 시험 실행 시 같은 구현을 다시 호출해 기대값을 만들거나 자동 갱신하지 않습니다. Node `crypto`의 SHA-256으로 고정 정규 JSON과 해시를 교차 확인합니다.

| 원본 입력 | 읽은 정규 형식 | 엔진 | 고정 개정 해시 |
| --- | --- | --- | --- |
| 1 | 3, 업무 묶음 enterprise | 1.3.0 | `2e7c26661bf48098d57b76c85c88916b6a01644a18b1620945df94d25cada2b1` |
| 2 | 3, enterprise, 예산 USD 100000 | 1.3.0 | `20041ee8b1253d0f8c6a146a2bd1de7e5588b1d6cc2f61b075374c64f636a14d` |
| 3 | 3 | 1.3.0 | `88dcacaa6f16dd7ef0832652f6d125b51704fd1d6a4b219f1e33b51ba3094b9a` |
| 4 | 4, B200 하드웨어 대안 | 1.3.0 | `0362b0aabd010fe524f4018cd12a50841e2993c7b79a1a658de8fe259d9a5d3a` |
| 5 | 5, 공개 가격 참조 | 1.3.0 | `48362d1bcc3693aa4a45c1d59edf5b73e64c3f82facd655b8b95523aecdbef88` |
| 6 | 6, 구체 API·공급업체 가격 선택 | 2.0.0 | `c2b9bd064fde3a12ca215d3ddd52eb37f16823a147f251bd5beef06559690887` |

빈 하드웨어 입력 4는 입력 3으로 읽고 입력 3의 해시를 유지합니다. 입력 1·2의 `enterprise`는 기존 업무 묶음 ID이며 신규 전사 업무 ID를 주입한 결과가 아닙니다. 정규 JSON 전체와 해시 입력의 `null` 자리도 고정 선언과 대조합니다.

## 3. 기존 결과와 승인 금액

`createProjectFakes`의 합성 저장 포트 위에서 실제 `RevisionWriter` → 계산 → `ApproveBudgetBaseline` → `ListBudgetBaselines`를 실행합니다. 금액은 독립 문자열로 고정하며 새 결과의 금액을 승인 기대값으로 다시 사용하지 않습니다.

| 입력 | 결과 형식 | Y1 USD | Y2 USD | 누계 USD | 기준안 누계 USD |
| --- | --- | ---: | ---: | ---: | ---: |
| 3 | 1 | 14760 | 20760 | 35520 | 20160 |
| 6 | 2 | 3420 | 6840 | 10260 | 20160 |

- 입력 3의 계산 해시는 `256ad9eee55c21fdf1b1d352853591239a866f44a3be395830619c54716766c9`이며, 계산 키는 `run-256ad9eee55c21fd`입니다.
- 입력 6의 계산 해시는 `1bb7759aea1f8f32ae5583eec5f633fdf552f78da5703f4eaa9fbfcc48f9a39b`이며, 계산 키는 `run-1bb7759aea1f8f32`입니다.
- 결과 1의 저장 결과 해시는 `2c30474a0ab0d6cfd66221f3346df390ce5b9fc3df87efcd76dcbfcc2ba4a3c9`, 전체 문서 해시는 `65bac7ea9d926612306315fabcbd3626e97343532c01d08c7c240820b66c6fcd`입니다.
- 결과 2의 저장 결과 해시는 `979162af5422065fdd747e895aaddbf3b2a8666f4ef82200039111720ba9e98a`, 전체 문서 해시는 `c97048ac1f9d0ddf24ea7eef277a088346df1f042f48dc6e9f9493aa6c523911`입니다.

기존 `resultHashOf`는 `scenario`를 제외합니다. 전체 결과 JSON은 별도 해시로 보호하며, JSON 직렬화 왕복 뒤 `parseResultDocument`가 원문 객체를 그대로 반환하는지 검사합니다. 결과 1 reader는 과거 엔진 문자열을 그대로 허용합니다. 결과 2 reader는 엔진 2.0.0 대응을 검사합니다. 새 registry 정책을 이번 보존 시험에서 기존 reader에 강제하지 않습니다.

기존 `budget-domain`의 합성 스냅숏도 사용해 원금 USD 100과 표시 금액 KRW 140000, 환율 1400, 선택일 2026-09-28, 사용자 입력 표시와 계산 키·결과 해시를 함께 보존합니다.

## 4. 실제 연결점과 DB 기준

| 책임 | 기존 연결점 | 이번 증거 수준 |
| --- | --- | --- |
| 입력 읽기·개정 정규화 | `ScenarioInputParserAdapter`, `normalizeStoredScenarioInput`, `normalizeRevisionInput`, `revisionInputHash` | 입력 1·2 이관과 정규 입력 3~6의 국소 통합 시험 |
| 결과 읽기·저장 | `RevisionWriter`, `parseResultDocument`, `resultHashOf` | 합성 저장 포트와 실제 유스케이스·계산·reader |
| 공유 | `UrlShareStateCodec`, 프로젝트 `public-links` 유스케이스 | 입력 1~6 변환 후 공개 주소 codec 왕복. DB 공개 링크 권한은 후속 회귀 범위 |
| 예산 | `ApproveBudgetBaseline`, `ListBudgetBaselines`, `createBaselineSnapshot` | 합성 저장 포트의 승인·현재/이력 조회와 금액·식별자 고정 |
| 백업·복원 | `src/infrastructure/db/backup.ts`, `scripts/db-restore-check.ts` | 연결점을 식별했습니다. JSON 왕복은 국소 증거이며 실제 DB 백업·복원 완료를 뜻하지 않습니다. |

`drizzle/meta/_journal.json`의 마지막 기록은 idx 20, tag `0020_performance_model_mappings`입니다. SQL은 `catalog_sources`와 `ingestion_runs`의 `model_mapping_alias_ids`, 성능 대응 범위 검사 함수와 trigger를 추가합니다. 원본 SQL SHA-256은 `9b6dd0b4a03ed107a4e904226030f2cee758d7777fd3d24462b3f269d0a398ac`입니다. 이 근거는 저장소의 migration 기준이며 운영 DB에 0020이 적용됐다는 판정은 아닙니다.

## 5. 실행 증거와 한계

보존 시험은 GREEN 기준선으로 작성하며 기존 코드를 억지로 깨뜨려 RED를 만들지 않았습니다. 일회 수집 단계 후 시험 작성에서 발견한 결과 해시 범위·목록 DTO·과거 엔진 허용 차이는 시험을 기존 계약에 맞게 교정했습니다. 이 과정의 시험 실패는 신규 제품 결함이나 RED 수용 증거로 사용하지 않습니다.

```powershell
pnpm test test/integration/infrastructure/enterprise-legacy-baseline.test.ts test/integration/infrastructure/decision-scenario-contract.test.ts test/integration/infrastructure/result-document-schema.test.ts
```

2026-10-07 14:15:48 KST 실행에서 **3개 파일·37개 시험 통과**, Vitest duration **2.63초**입니다. 신규 기준선은 10개 시험입니다. 착수 전 기존 6개 회귀 111개 시험·14.22초 통과는 상위 작업자가 전달한 선행 실행 증거이며 이 작업의 신규 실행 결과와 구분합니다.

아래 전체 회귀를 2026-10-07 14:17:03 KST에 다시 실행해 **7개 파일·121개 시험 통과**, Vitest duration **12.30초**를 확인했습니다.

```powershell
pnpm test test/integration/infrastructure/enterprise-legacy-baseline.test.ts test/integration/infrastructure/decision-scenario-contract.test.ts test/integration/infrastructure/result-document-schema.test.ts test/integration/db/project-unit-of-work.test.ts test/integration/http/mutation-replay-permissions.test.ts test/unit/domain/value-objects/decimal.test.ts test/unit/application/platform/idempotency.test.ts
pnpm typecheck
pnpm exec eslint test/support/enterprise/legacy-baselines.ts test/integration/infrastructure/enterprise-legacy-baseline.test.ts
pnpm exec prettier --check test/support/enterprise/legacy-baselines.ts test/integration/infrastructure/enterprise-legacy-baseline.test.ts docs/operations/enterprise-ai-economics/baseline.md
git diff --check -- test/support/enterprise/legacy-baselines.ts test/integration/infrastructure/enterprise-legacy-baseline.test.ts docs/operations/enterprise-ai-economics/baseline.md
```

타입 검사·지정 TS 파일 ESLint·매칭 파일 Prettier·diff 공백 검사는 모두 exit 0입니다. `pnpm graft:map`으로 구조를 조회하고 Graft의 심볼 검색으로 실제 연결점을 확인했습니다. 공유 저장소에서 다른 E01 작업이 진행 중인 시점의 `pnpm graft:check`는 새 전사 코드와 수정된 시험 때문에 STALE을 반환했습니다. 그래프 판정은 제품 타입 검사·시험 결과와 구분하며 최종 합친 코드에서 다시 확인합니다.

이번 증거는 기존 동작의 국소 보존입니다. 실제 DB 공개 링크, DB 백업·복원, 브라우저, 운영 DB 상태, 신규 전사 형식, 전체 수용 기준 180개, Quality Gate 전체의 완료를 대신하지 않습니다. 후속 구현에서 같은 고정 fixture를 다시 실행하고 비교합니다.
