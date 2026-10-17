# 권리 회수 브라우저 시험 조사

2026-10-14 읽기 전용 조사입니다. 제품·시험·서버를 변경하거나 실행하지 않았습니다. 진행 중인 부모 QA와 기존 자료를 보존했습니다.

## 실제 실패와 확인 범위

실행 root는 `output/token-supply-chain-final-quality-20261013/native/fixture-suites-6f36b3b6-00bc-4dd5-be37-69f022da6ff4`입니다. 조사 마지막 시점의 `fixture-evidence.log`는 **6개 시험·5PASS/1FAIL**로 종료됐습니다. 실패는 `test/e2e/enterprise-evidence-acceptance/v1.spec.ts:219`이며 stack은 **:239:47**입니다.

```text
Locator: p[role=alert]
Expected substring: "403"
Received: "현재 권한으로 이 자료를 확인할 수 없습니다. 제한된 표시를 초기화했습니다. 현재 조회 권한을 다시 확인하세요."
Timeout: 20000ms
```

이 실패는 사용자 안내 문장에 HTTP 숫자를 찾는 기존 assertion과 새 한국어 오류 표시의 차이입니다. 해당 alert는 반복해서 실제 DOM에 존재했습니다. 이 assertion 실패 자체가 권리 우회나 캐시 유출 증거는 아닙니다.

### HTTP 반례는 이미 통과

시험 :230~237은 internal_report 권리를 denied로 바꾼 뒤 download, 같은 생성 명령 replay, 저장 receipt GET을 각각 **403**으로 검증합니다. `denied` helper(:107)는 실제 HTTP 상태와 body의 민감 canary 부재를 함께 확인합니다. 이후 :238에서 화면 재조회 버튼을 누른 다음 :239에서 문구 assertion이 실패했습니다. trace network도 초기 POST201/download200 이후 download403/POST403/receiptGET403과 화면의 마지막 receiptGET403을 기록합니다.

따라서 실제 HTTP 접근 차단은 해당 세 반례에서 확인됐습니다. 이를 UI 문구 문제 때문에 미확인으로 낮추거나, assertion을 HTTP200도 허용하도록 바꾸면 안 됩니다.

### 실패 뒤 남은 보안 검증은 미실행

다음은 :239에서 중단되어 이 실행에서는 검증하지 못했습니다.

- :240 `main` 전체의 noCanary 검사와 :241 export-receipt 0건 확인입니다.
- :242~247 전후 저장 counts 불변 및 해당 여정 증거 저장입니다.
- :249~253 권리 복원 후 다운로드200, 원래 bytes 동일성, contentHash 동일성입니다.

`evidence/browser/enterprise-evidence-accept-9529e-download·replay·화면-캐시를-차단한다-chromium/error-context.md`의 접근성 snapshot은 한국어 alert 하나만 표시합니다. 관측된 snapshot에 금액·receipt가 나타나지 않는다는 보조 증거입니다. 이것만으로 main의 전체 canary 부재·저장 원문 불변·복원 동일성을 모두 PASS로 올리지는 않습니다.

## 현재 제품 계약

`src/presentation/enterprise/server-command-error-view.tsx:10`은 401/403을 위 한국어 권한 안내로 매핑합니다. :23 이후 컴포넌트는 alert에 업무 안내를, details가 있으면 ‘오류 상세’에 code/HTTP status/requestId를 보존합니다. 따라서 alert 본문에 `403` 숫자를 다시 넣어야 하는 계약은 아닙니다.

`src/app/enterprise/server/server-workspace-session.ts:30`의 useServerCommand는 PlatformApiError 발생 시 clear callback을 먼저 실행한 뒤 structured errorDetails와 한국어 문구를 저장합니다. `src/app/enterprise/server/server-review-output-client.tsx:50`의 clear callback은 report/receipt/downloaded를 비웁니다. :66 이후 load는 저장 receipt와 고정 대상 정합을 확인하고 현재 권리의 report를 읽은 다음에만 화면 결과를 설정합니다. :179에서 오류 컴포넌트를 사용합니다. 즉 코드에는 권리 오류의 화면 캐시 초기화 경로가 있습니다. 이번 관측에서 상세 접힘 항목까지 실제 제공됐는지는 별도 DOM 확인이 없으므로 확정하지 않습니다.

UX 계획의 오류 계약은 일반 문장에서 원인·보존 상태·다음 행동을 먼저 설명하고 HTTP/code/requestId를 상세에 보존하는 것입니다. 비활성 이유를 바꾸면서 HTTP 차단 의미를 바꾸라는 요구가 아닙니다. 이번 실패 stack에는 disabled reason이나 버튼 찾기 실패가 없습니다.

## baseline 대사

원 `9dff610b-30d1-41a9-a0f1-1f75df77e66d/playwright-results.json`에서 같은 시험은 expectedStatus=passed, actual=failed입니다. 당시 실패는 `v1.spec.ts:47`의 fixture control POST가 기대200 대신404를 반환했고 beforeEach :128에서 중단됐습니다. 즉 원 baseline도 PASS가 아니며 당시에는 권리 회수 본문까지 도달하지 못했습니다.

현재는 전용 fixture 문맥으로 실제 권리403 반례를 지나 UI 문구 assertion에서 실패했습니다. **관측된 실패 원인은 새 한국어 안내와 오래된 locator 기대값의 불일치**입니다. 실제 권리 노출 결함이 새로 생겼다는 증거는 발견하지 못했습니다. 다만 baseline의 권리 회수 전체 양성 증거가 없고 현재도 이후 보안 oracle이 중단됐으므로 전체 여정의 회귀 없음/PASS는 아직 주장할 수 없습니다.

## 최소 수리 제안과 금지 경계

부모 QA 종료와 별도 승인 이후 :239를 현재 업무 안내의 접근성 assertion으로 맞추는 최소 시험 수리를 검토할 수 있습니다. 필요하면 기술 상세를 명시적으로 연 뒤 status/code를 확인하되 실제 DOM에 상세가 없으면 해당 사실을 별도 조사합니다. 제품의 한국어 안내를 숫자 오류로 되돌리거나 ‘아무 alert나 있으면 성공’으로 조건을 약화하지 않습니다.

직전 download/replay/GET의403 및 noCanary, 이후 화면 main noCanary/receipt 제거/counts 불변/권리복원 bytes·hash 검사는 그대로 유지하고 끝까지 재실행해야 합니다. HTTP 반례·캐시 검사·hash 대사를 없애거나 skip하여 PASS를 만들지 않습니다. 현재 자료로 제품 권한 정책·DB·archive 변경은 필요하지 않습니다.

## 조사 시점 소스 SHA256

| 파일 | SHA256 |
| --- | --- |
| `src/presentation/enterprise/server-command-error-view.tsx` | `a9d9d964d9e4a751dcc7a730f0efcee0af201af635d2c5e3495ed659d1cd20b2` |
| `src/app/enterprise/server/server-workspace-session.ts` | `b9f3f00e89ed0f2f910edb0d7a13ea39ce9f216b77dcdd9240fa38218f4546f4` |
| `src/app/enterprise/server/server-review-output-client.tsx` | `d0c4742d9256cb853039c1d305307b4d693612d3b8a2b29b29ef29ebb219cc96` |
| `test/e2e/enterprise-evidence-acceptance/v1.spec.ts` | `dd26c11f979d9c79b7f27586271878bb334501be909ccb6b32d67312a7d64bd9` |

실행 소스와 조사 시점 소스의 완전한 동일성 대사로 확대하지 않습니다. 기록된 hash는 현재 읽은 파일의 식별값입니다. Graft는 직전 조사에서 freshness NO GRAPH를 확인했으므로 새 graph build 없이 실제 소스와 rg를 읽었습니다.
