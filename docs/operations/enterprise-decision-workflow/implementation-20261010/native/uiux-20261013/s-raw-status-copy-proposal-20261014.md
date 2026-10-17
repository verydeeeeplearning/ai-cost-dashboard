# S 화면의 상태·사유 문구 수리 제안

2026-10-14 읽기 전용 검토입니다. 현재 S 화면의 원문 상태 코드와 승인 안내를 쉬운 한국어로 표시하는 최소 수리를 제안합니다. 제품·시험·원장·runner는 수정하지 않았으며, 테스트·서버·브라우저·formatter·빌드·DA는 실행하지 않았습니다. 이 문서는 구현 승인이나 GREEN 증거가 아닙니다.

## 1. 관찰과 실제 렌더 위치

입력으로 사용한 화면 관찰은 `design-assessment-a-current-fresh.md:74~81`의 S 상태·승인 사유 부분입니다. 디자인 점수나 다른 화면의 판단은 사용하지 않았습니다. 이 검토에서는 브라우저를 새로 관찰하지 않고 해당 관찰을 현재 소스와 대조했습니다.

| 현재 위치 | 실제 표시와 연결 | 최소 변경 경계 |
| --- | --- | --- |
| `src/presentation/enterprise/portfolio-result-detail.tsx:23~25` | `result.status`, `costScope`, `syntheticDependency`를 본문에 직접 표시합니다. | 상태와 비용 범위를 서로 다른 한국어 label로 표시합니다. 원문 값은 기본으로 접힌 영역에 남깁니다. |
| 같은 파일 `37~38` | 비용 기준 enum을 표에 표시합니다. `formatTcaCost`는 미산정 사유 코드도 문자열에 붙입니다. | 비용 기준 label을 재사용하고, S의 사유 설명과 원문을 나눕니다. 금액·통화·부분 금액의 기존 형식은 보존합니다. |
| 같은 파일 `50~60` | 고정 제약 표의 각 행에 UUID, 상태 enum, `reasonCode`를 표시합니다. | 행과 순서를 유지하고 상태·사유를 설명합니다. 원래 식별자와 코드는 접힌 영역에서 확인하게 합니다. |
| `src/app/enterprise/server/server-investment-panel.tsx:686~701` | 미리보기와 저장 평가 모두 같은 `PortfolioResultDetail`을 호출합니다. | 표시 수리는 두 상태에 공통으로 적용합니다. 이 호출자와 저장·복구 로직을 바꿀 필요는 없습니다. |
| 같은 파일 `703~707` | 별도 `portfolio-fingerprint`에 고정 평가 ID와 지문을 표시합니다. | 지문·ID·testID와 실제 값은 유지합니다. |
| `src/app/enterprise/server/server-investment-workflows-panel.tsx:559~565,590,595~598,612~618` | 금액 안내에 비용 기준·범위를, 승인 안내에 `feasible/full_tca/head/unknown/direct_only`를 표시합니다. | 안내 문구와 label만 바꿉니다. 버튼의 허용·거부 조건과 승인 요청은 유지합니다. |

`portfolio-choice-selector.tsx:13~18`은 평가 형식을 이미 한국어로 표시합니다. 선택값과 고정 참조가 별도로 연결되어 있으므로, 이번 상태 문구 수리를 위해 selector를 바꿀 이유는 확인하지 못했습니다. `58~67`의 안건 변경 시 후보 초기화와 원문 참조 확인 영역도 보존해야 합니다.

## 2. 원뜻과 제안 문구

| 원문 | 실제 뜻과 근거 | 업무 본문에 쓸 문구 |
| --- | --- | --- |
| 조합·제약의 `unknown` | 제약 중 미확인 항목이 남아 있습니다. 조합 판정은 위반을 먼저, 그다음 미확인을 반영합니다. `portfolio-evaluation.ts:590~594` | 상태 **미확인**. “확인할 조건이 남아 있습니다.” |
| `feasible` | 고정 조합의 제약 판정에서 위반·미확인 항목이 없습니다. 승인·예산 배정·지급·실현 ROI를 뜻하지 않습니다. 같은 파일 `590~594` 및 승인 use case의 별도 검사 | **조건 충족**. “고정 조합의 조건이 충족되었습니다. 선택과 승인·예산은 별도입니다.” |
| `violated` | 하나 이상의 제약을 위반했습니다. 미확인이나 품질 미달과 임의로 합칠 수 없습니다. 같은 파일 `590~594` | **조건 위반** |
| 비용 범위의 `unknown` | 비용에 포함한 범위를 확인하지 못했습니다. 금액 0이라는 뜻이 아닙니다. 같은 파일 `372~384,463~482` | **비용 범위 미확인** |
| `full_tca` | 고정 평가에 사용한 비용 범위가 전체 TCA입니다. 각 비용 기준의 금액까지 모두 확인되었다는 뜻은 아닙니다. 같은 파일 `372~384,398,451~454` | **전체 TCA 범위**. 필요한 경우 “비용 범위와 금액 확인 상태는 별도입니다.” |
| `direct_only` | 비용 범위가 직접비에 한정됩니다. 전체 TCA로 간주하거나 승인 가능 상태로 번역하면 안 됩니다. 같은 파일 `372~384` | **직접비 범위** |
| `COST_SCOPE_UNCONFIRMED` | 요청한 비용 기준과 운영 계획 비용 기준이 다르거나, 선택한 대안이 있는데 해당 기준의 고정 비용 근거가 없습니다. 같은 파일 `398,451~454` | “이 비용 기준에 해당하는 고정 비용 근거가 없어 금액을 확인할 수 없습니다.” |
| `COST_BOUNDARY_UNCONFIRMED` | 비용 범위·누락 항목을 확인해야 합니다. 확인된 부분 금액이 있어도 전체 비용을 확정하지 않습니다. 같은 파일 `334~343,463~482` | 기존 label: “대안의 비용 범위와 누락된 비용 항목을 확인해야 합니다.” 확인된 부분 금액은 별도로 그대로 표시합니다. |
| `QUALITY_REQUIREMENT_UNCONFIRMED` | 품질 측정값 또는 요구 기준 참조가 없습니다. 품질이 낮다는 판정은 아닙니다. 같은 파일 `344~345` | 기존 label: “대안의 품질 측정값과 요구 기준을 확인해야 합니다.” |
| 승인 `head` | 현재 승인 참조와 승인·예산 조회 결과가 일치해야 합니다. 최초 승인에서는 현재 승인 ID가 `null`일 수 있습니다. `server-investment-workflows-panel.tsx:104~118,634~` 및 `investments.ts:846,858,895~903` | 문맥에 따라 **현재 승인 참조**, **현재 승인·예산 상태**. “기존 승인이 필요합니다”로 바꾸지 않습니다. |

`COST_SCOPE_UNCONFIRMED`는 기존 `decision-portfolio-screen.tsx:63~80`의 사유 사전에 없습니다. `COST_BOUNDARY_UNCONFIRMED`나 `COMPARISON_COST_SCOPE_UNCONFIRMED`로 대체하면 원뜻이 달라집니다. 위 문구를 이 코드의 별도 표시 설명으로 추가하는 것이 적절합니다.

기존 label의 재사용 범위는 다음과 같습니다.

- 조합 상태와 여섯 비용 기준은 `decision-portfolio-screen.tsx:47~62`에 있습니다. 현금 지출·기간 원가·잔여 의무·증분 비용·배부 비용·회피 가능 비용을 그대로 재사용하는 것이 우선입니다. 해당 사전은 현재 로컬 상수이므로 화면 전체 컴포넌트를 가져오기보다 표시용 상수를 작은 모듈로 추출할 수 있습니다.
- 비용 범위 label은 `supply-chain-display-labels.ts`와 이를 사용하는 `server-readable-state.tsx:23,32~39`에 있습니다. 원문을 native `details`로 유지하는 기존 방식도 재사용할 수 있습니다. 공급망 제약의 `satisfied/undetermined`는 조합의 `feasible/unknown`과 다른 타입이므로 그 상태 사전을 그대로 적용하면 안 됩니다.
- `syntheticDependency: true`는 “예시 입력에 의존합니다”로 표시할 수 있습니다. `false`는 “원 평가에 예시 입력 의존 표시가 없습니다”까지입니다. 실제 고객 실측이나 고객 검증으로 번역하지 않습니다.

승인 비활성 안내의 최소 대체 문구는 다음과 같습니다.

> 조건이 충족된 고정 평가를 선택하고, 전체 TCA 범위와 현재 승인·예산 상태를 확인하세요. 미확인 상태이거나 직접비만 확인한 평가는 승인할 수 없습니다.

이는 현재 안내의 필요조건을 설명하는 문구입니다. 승인 가능 여부를 완전히 설명하는 충분조건은 아닙니다. 실제 버튼은 금액·통화·사유·현재 참조·처리 상태도 검사합니다. 이 안내만으로 “승인 가능”을 표시해서는 안 됩니다.

보류 문구는 “승인 보류 · 선택한 고정 평가의 필수 조건과 전체 비용 범위를 확인해야 합니다. 미확인 상태와 직접비 범위는 전체 TCA로 간주하지 않습니다.”로, 확인 대화상자는 “같은 고정 평가·선택·현재 승인 참조를 서버에서 다시 확인합니다. 실제 지급 승인이 아닙니다.”로 바꿀 수 있습니다. 현재 금액·통화·평가 ID·지문은 그대로 남깁니다.

## 3. 최소 구현 경계와 fallback

수리의 중심은 `portfolio-result-detail.tsx`와 `server-investment-workflows-panel.tsx` 두 표시 파일입니다. 필요하면 기존 label을 추출하는 표시 전용 모듈을 추가하되, 승인된 후속 작업에서 소유 목록과 원문 보존 대상에 먼저 포함해야 합니다. 현재 DTO와 고정 문서를 읽기만 하며 새 endpoint·payload·지문·엔진 규칙은 추가하지 않습니다.

공용 `tca-result-detail.tsx:9~16`의 `formatTcaCost`를 전역으로 바꾸면 다른 TCA 화면까지 영향이 생깁니다. S 호출부에서 미산정 사유를 설명하고 원문을 분리하는 방식이 더 좁습니다. 계산된 금액, 통화, 소수 자릿수, 부호, `knownPartial`은 현재 formatter와 같은 표현을 유지해야 합니다. 부분 금액 0을 전체 금액 0으로 바꾸지 않습니다. 공용 비용 컴포넌트로 단순 교체하면서 숫자 표기를 바꾸는 것도 이번 수리 범위가 아닙니다.

기본 본문은 상태·비용 범위·미산정 이유를 설명하고, 원문 상태·범위·기준·사유·제약 ID를 기본으로 접힌 native `details`에 그대로 둡니다. 고정 참조와 지문을 삭제하거나 현재 편집값으로 교체하지 않습니다. 표의 중복 제약 행과 순서도 유지합니다. `<p>` 안에 `<details>`를 넣지 않고 흐름 컨테이너나 표의 `<td>` 안에 배치해야 유효한 HTML을 유지할 수 있습니다.

제약 이름이 필요하면 같은 고정 `inputManifest`의 종류·순서에서 가져옵니다. 현재 편집한 대안 이름을 과거 평가의 이름으로 붙이지 않습니다. UUID를 임의 업무명으로 추측할 수 없다면 “고정 제약 조건”과 원문 식별자로 충분합니다.

`status/costScope/basis`는 DTO의 유한한 union이므로 타입에 맞춘 빠짐없는 표시 사전으로 처리하는 것이 우선입니다. 정상 enum을 임의 문자열 fallback으로 숨기거나 `full_tca/feasible`로 대체하지 않습니다. 반면 `PortfolioConstraintResult.reasonCode`는 `string | null`이므로 실제로 일반 fallback이 필요합니다. 미등록 사유는 “확인할 조건이 남아 있습니다. 원문 근거를 확인하세요.”와 정확한 원문 코드를 함께 표시합니다. `null`은 “별도 사유가 제공되지 않았습니다”이며, 명시된 상태와 별도로 다룹니다. 사유가 없다는 이유만으로 조건 충족을 만들지 않습니다.

애플리케이션 DTO의 타입을 재사용합니다. presentation에서 domain 타입을 직접 가져오는 새 계층 역행은 필요하지 않습니다. 현재 DTO 정의는 `src/application/enterprise/dtos/ui-editing.ts`에 있습니다.

## 4. 의미 있는 RED와 불변 GREEN 제안

아래는 부모가 수리 승인 후 직렬로 수행할 제안입니다. 이번 조사에서 실행한 시험은 없습니다.

| 시험 위치 | RED에서 직접 확인할 사항 | GREEN에서도 보존할 기존 oracle |
| --- | --- | --- |
| `test/unit/presentation/enterprise/portfolio-result-detail.test.tsx:9~33` | 기본 상태에 한국어 상태·범위·사유가 보이고 원문 코드는 일반 본문에 보이지 않는지 검사합니다. 접힌 원문을 키보드로 열면 정확한 코드·상태·ID가 보이는지도 검사합니다. `COST_SCOPE_UNCONFIRMED`, 미등록 사유, 사유 null을 구분합니다. | 기존 비용·품질 제약 두 행과 같은 대안 ID를 보존합니다. 원문 코드 검사와 중복 key 경고 없음 검사를 삭제하지 않습니다. `toHaveTextContent`만으로 접힌 내용의 비노출을 증명하지 않습니다. |
| 같은 표시 시험과 승인 패널의 좁은 렌더 시험 | `unknown`은 미확인으로, `full_tca`와 미산정 금액은 별개로 보이는지 검사합니다. 계산된 금액·부분 금액의 통화·소수·부호·0을 수리 전 기대값과 직접 비교합니다. | 금액을 저장 응답에서 자기복사한 기대값으로 만들지 않습니다. 표시 전후 고정 입력·결과·지문 원문이 변하지 않는지 비교합니다. 렌더 비교만으로 DB 무쓰기를 주장하지 않습니다. |
| `server-investment-workflows-panel.tsx:186~196,581~588,622~628`의 직접 호출 시험 | 같은 실제 props에서 기존 거부 조건은 계속 거부되고 문구만 바뀌는지 검사합니다. 조건 충족·전체 TCA·같은 개정·선택·금액·사유·조회 상태가 맞는 기존 양성에서는 동일 요청을 보냅니다. | 승인 payload, idempotency key, 통화·한도·현재 승인 CAS를 그대로 비교합니다. 최초 승인 `expectedCurrentAuthorizationId: null`을 기존 승인 필수로 바꾸지 않습니다. 다른 컴포넌트의 시험을 S 직접 시험으로 주장하지 않습니다. |
| `test/unit/presentation/enterprise/server-investment-recovery.test.tsx`, `server-investment-preview-invalidation.test.tsx` | 문구 변경 후 해당 기존 회귀를 그대로 실행합니다. | 409 비교 조회 실패의 초안 보존, POST 성공 후 조회 복구, 같은 key/body 재시도, 422/CAS 처리, 권리·identity 변경 시 가림, 오래된 미리보기 무효화를 유지합니다. |
| `test/integration/http/enterprise/portfolio-workflow-costs.test.ts:154,266,338,363,411` 및 `investment-portfolios-api.test.ts:61,81,150,163,172` | 기존 원문/API 시험을 수리 후 재사용합니다. | 고정 v2 결과·재조회 원문·지문, v1 읽기, 변조 거부, 현재 권리 403, 선택과 승인 분리, no-store·내보내기 지문을 유지합니다. |
| 부모의 같은 실제 S 브라우저 시나리오 | 저장 평가와 미리보기 모두 기본 업무 문구를 읽을 수 있고 원문을 접고 펼칠 수 있는지 직접 관찰합니다. | 기존 고정·재조회·명령 무쓰기·숫자·timeout·권리 oracle을 그대로 둡니다. 페이지 전체 `textContent`에 코드가 있다는 이유만으로 비노출 검사를 실패시키거나, 원문 자체를 삭제해 통과시키지 않습니다. |

승인 서버의 원 계약은 `src/application/enterprise/use-cases/investments.ts:852~903`에 남아 있습니다. 권리, 현재 선택·평가 참조와 지문, `feasible/full_tca`, 통화·금액, 기존 승인 CAS를 검사합니다. 이 수리는 계산·권한·origin·pin·저장 payload·숫자·timeout 또는 승인·예산·지급 경계를 바꾸지 않습니다. 실제 GREEN과 브라우저 확인은 후속 실행 결과를 따로 기록해야 합니다.

## 5. 소유 목록·해시와 조회 한계

`owned-source-files.json`은 현재 177개입니다. `verification-gaps-21-green-proof.json`의 `sourceHashes` 177개와 현재 파일 SHA-256을 읽기 대조했고 불일치는 0개였습니다. 이는 이번 문서 조사에서 동결 소스를 바꾸지 않았다는 대사이며, 177개 제품 품질이나 이번 표시 제안의 통과를 뜻하지 않습니다.

| 읽은 파일 | 177개 소유 목록 포함 | 현재 SHA-256 |
| --- | --- | --- |
| `src/presentation/enterprise/portfolio-result-detail.tsx` | 예 | `d76d0caf154df8e13555b6f37e84f57086debb5a97926f4622001480bab0b2f1` |
| `src/app/enterprise/server/server-investment-panel.tsx` | 예 | `bf78722d75ccb3b0b225a94e894bb2235ab4f8644037ee9428160ac34b762774` |
| `src/app/enterprise/server/server-investment-workflows-panel.tsx` | 예 | `a3ed8b01c6fe120811d3a3bd9cc0e7b4fb13f590b8e73d189905e8d4f2dbdba4` |
| `src/presentation/enterprise/portfolio-choice-selector.tsx` | 예 | `316c940d31e427b7a3facc7479f3fd7b8fc72a2e5f32bf02bf5338a73cc19431` |
| `src/presentation/enterprise/decision-portfolio-screen.tsx` | 예 | `a314e15f23d88b45e2ad5e33d72aebab2748803d38f15fac3f6e1c9753a18a89` |
| `src/presentation/enterprise/supply-chain-display-labels.ts` | 예 | `491071854104f562d19311636cc5e3078bac17b8738cb850d0c96a1ae0d44340` |
| `src/presentation/enterprise/server-readable-state.tsx` | 예 | `d9b5b11e92463081d59bf604f51dcdc273b36e87497e3e994511281a3879a83b` |
| `src/presentation/enterprise/tca-result-detail.tsx` | 아니요 | `c04d14b197c8453d853c977c47f5472d02e461447b5ddad0f961ef7e036bb1ea` |
| `src/application/enterprise/dtos/ui-editing.ts` | 아니요 | `5b098953ea79bac0697431e36648a64dde7b76a9bd82caac57e0ba5bffadf82b` |
| `src/domain/enterprise/portfolio-evaluation.ts` | 아니요 | `2958350af58f2aebaccf059149cd7a3a581eb760c64d8e7029150f69b42b1eb7` |
| `src/application/enterprise/use-cases/investments.ts` | 예 | `c308837f07ac73a9734289ab5b5b34f2d69ee7e6d16e4e95ac814c6dc9dbd2d5` |
| `test/unit/presentation/enterprise/portfolio-result-detail.test.tsx` | 예 | `96639c1d5ac03316d6b381508fcd96e77e24952754d0634eb0fd09c3df3053a4` |
| `test/integration/http/enterprise/portfolio-workflow-costs.test.ts` | 아니요 | `edd9046d227d10b3f4cdb32024e4008d8fd18b1c3dd10d7b03b60e722f07b56e` |

Graft는 조회 절차의 보조로만 사용했습니다. 실제 작업 폴더의 읽기 전용 `pnpm graft:check`는 exit 1로 오래된 그래프를 보고했습니다. 변경으로 표시한 9개 노드와 추가 1개 노드는 최근 UIX 시험·fixture 변경이며, deep graph도 구축되지 않은 상태입니다. 제품 품질 실패로 해석하지 않았습니다. 소스 동결을 유지하려고 `graft:build/deep` 또는 자동 갱신 조회를 수행하지 않았으며, 실제 파일의 줄과 SHA를 직접 대조했습니다. 먼저 조회한 MCP freshness의 저장소 정체는 확인되지 않았으므로 실제 작업 폴더의 최신성 근거로 사용하지 않았습니다.

한국어 문구는 `C:/Users/aquap/.codex/skills/korean-plain-writing/SKILL.md`에 따라 독해와 의미 보존을 나누어 검토했습니다. 남은 미검증 범위는 제안 문구의 실제 렌더·접힘·키보드 동작과 수리 후 회귀입니다. 현재 소스의 상태 뜻과 렌더 연결은 확인했으나, 코드 수리나 실행 결과는 없습니다.
