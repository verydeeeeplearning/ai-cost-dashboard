# J01 고정 공개 API 두 후보의 기존 서버 계약 검증

기준 통합 SHA: `60f354b36c990b7c90ce9eaa5022221876a2efbc`. 전용 branch: `codex/windows-enterprise-j01-public-candidates`. Windows 긴 브라우저 증거 경로 때문에 정상 checkout 경로는 `C:/Users/aquap/AppData/Local/Temp/j01-price`입니다. 전역 설정은 바꾸지 않았습니다.

기존 계약으로 두 API 후보를 조회하고 TCA에 적용할 수 있습니다. 신규 endpoint나 제품 소스 변경은 없습니다. 소유 파일은 신규 fixture 1개, 시험 2개, 이 보고 디렉터리입니다. 공통 composition/UoW/schema/SQL/Next wrapper/UI/공식 진행 기록은 수정하지 않았습니다.

## UI가 사용할 계약

1. `GET /api/catalog/releases`에서 공개 발행 버전을 고르고 `releaseId`를 고정합니다. 현재 포인터는 `no-store` 목록에서 확인하고, 과거 고정 개정 조회는 해당 ID를 계속 사용합니다.
2. `GET /api/catalog/releases/:releaseId/prices`(기존 P17, Next wrapper 이미 있음)를 query 없이 호출합니다. 응답은 `{ releaseId, scope:{kind:'public'}, observations:[{price,evidence}], contentHash }`입니다. `price.id/contentHash/evidenceIds`, `evidence.id/sourceUrl/observedAt/rawHash`를 보존합니다. 발행 범위와 payload/manifest 해시는 기존 DB reader가 대사합니다. 가격이 발행되지 않은 bootstrap 버전에서는 `observations:[]`가 정상이며 후보를 만들어 채우지 않습니다.
3. 후보는 `modelId + optionId + provider + channel + region + market + currency + conditions + effectiveFrom/effectiveUntil/effectiveDateStatus`가 같은 행끼리 묶고 input/output 토큰 단가를 별도로 표시합니다. 서로 다른 지역·배치·시장·통화·조건을 섞지 않습니다. 누락된 output/cache/request 항목은 미입수로 두며 무료0으로 채우지 않습니다. `rate`는 10진 문자열, `unitQuantity`는 원문 단위입니다. 백만 토큰 표시에는 기존 `pricePerQuantity(price,'1000000')`의 정확한 단위 환산 규칙을 사용합니다.
4. 조직 TCA에 적용하려면 기존 E02의 원문 capture→고정 evidence(referenceRevisionId=price.id)→업무 applicability 사슬을 등록하고 현재 read/process/internal_report 권리와 source state를 확인해야 합니다. P17의 공개 조회가 조직 처리 권한이나 지역 exact 판정을 부여하지 않습니다. 지역 null은 미확인입니다. 기존 `resolvePrice`는 서울 가격 요청과 region=null을 일치시키지 않습니다.
5. 기존 `POST /api/organizations/:organizationId/enterprise/tca-ledgers`의 `publicRates`로 `{evidence,quantity,servicePeriod,cashDate,recognitionPolicy,ownerRole,scope,taxRecoverable}`만 보냅니다. `dataMode`, `boundary`, `lines`도 기존 계약대로 보냅니다. 단가/통화/개정 ID의 가격 payload/관측 라벨을 body에 넣어 덮지 않습니다. `evidence`는 `{scope:'public',dataType:'official_price',revisionId:<E02 evidence UUID>,applicabilityRevisionId:<E02 applicability UUID>}`이며 price UUID를 evidence UUID 자리에 직접 넣지 않습니다.
6. 같은 boundary/ledger revision/hash를 기존 TCA preview→freeze→고정 read에 전달합니다. 적용일/공수/재시도/성과 미입수는 `unknown`·부분금액·completeness.missingFields를 함께 표시합니다. `claimEligibility.boundaryTotal/realizedSavings=false`는 유지합니다. 실제 청구·계약 체결·실현 성과로 바꾸지 않습니다.

## 고정 공개 자료와 합성 조건

기존 `test/support/ingestion/openrouter-models.json` 바이트를 변경 없이 사용했습니다. SHA-256은 `720ce05018eb40a6a966fee0784b18e2db3816dcf81ccdfb89f7d7f2be7859f5`, 길이는 39,266바이트, 부분 모델 목록은25개입니다. 기존 실제 공개 응답 계약 시험 `test/integration/infrastructure/ingestion/connector-contracts.test.ts:38`은 2026-09-30 조회라고 기록합니다. 정확한 최초 수집 timestamp와 실제 원문 이용권은 미확인으로 유지합니다. 이번 실행은 원문을 다시 내려받지 않았습니다. 명시한 source URL은 `https://openrouter.ai/api/v1/models`입니다.

| 후보 | 공급 경로 | 입력 USD/1토큰 | 출력 USD/1토큰 | 백만 토큰 표시 |
|---|---|---|---|---|
| perceptron/perceptron-mk1.5 | OpenRouter / aggregator | 0.00000015 | 0.0000015 | 0.15 / 1.5 USD |
| fireworks/ember-1 | OpenRouter / aggregator | 0.000003 | 0.000015 | 3 / 15 USD |

두 후보의 region=null, effectiveFrom=null, effectiveDateStatus=unknown은 원문 그대로입니다. 모델 제조사의 직접 판매 단가로 표기하지 않습니다. 품질·재고·고객 지역·기간 exact 적합성은 이 가격으로 확인하지 않습니다.

원문 가격·모델 문자열·바이트는 기존 실제 공개 응답입니다. isolated PGlite DB, actor/조직/demo 업무/발행 승인/권리 허용·철회/capture clock은 합성 설정입니다. 시험의 `observedAt/capturedAt=2026-10-07T00:00:00.000Z`는 로컬 합성 시계이며 원래 공급자 조회 시각을 증명하지 않습니다. 원문 사용권 확인 결과로 쓰지 않습니다. 고객 연동은 보류 상태입니다.

2만 요청, 요청당 입력2천·출력5백 토큰은 명시한 합성 계획입니다. 수량은 입력4천만·출력1천만 토큰입니다. 재시도 사용량과 공수는 미입수 필수 입력으로 남겼습니다. 두 후보의 확인된 직접비 부분금액은21/270 USD이며 적용일 미확인으로 total=unknown, completeness=partial입니다. 두 후보를 각각 독립 원장/실행으로 저장했으며 두 대안 비용을 하나의 실제 청구에 합산하지 않았습니다.

## 최소 통합 연결

- API 등록·Next wrapper·UoW·SQL·schema 변경 요청: 없음. P17과 원장/TCA 경로는 이미 존재합니다.
- UI 담당: 위 기존 P17 응답을 사용해 두 후보를 선택하고, 고정 ID/해시/출처/단위/지역·적용일 미확인 상태를 표시합니다. 저장·재방문·정정·취소·뒤로가기·모바일과 전체 J01 원문 여정은 브라우저에서 별도 검증해야 합니다.
- demo fixture 담당: 기존 수집→대응 검토→가격 검토/발행과 E02 원문·권리·업무 적용 절차로 두 후보를 준비합니다. 신규 `seedJ01PublicCandidates`는 isolated 시험 helper이며 production/demo 운영 seed API가 아닙니다. 실제 원문 권리 확인을 우회하지 않습니다. 이번 합성 발행은 모델 대응·관리자 승인 UI까지 인수했다는 증거가 아닙니다.

## 검증 경계

8개 신규 owning 시험과22개 기존 회귀 시험을 실행했습니다. 현재 권리 철회 이후 성공 replay403, 원장 추가 없음, 과거 고정 공개 응답/원장 read 보존을 확인했습니다. 다른 조직의 업무 참조와 다른 mode 쓰기는422, 미가입 조직과 다른 mode 고정 read는404입니다. P17 query 주입은422, 없는 버전은404, 단가/관측/원천 라벨 추가는400입니다.

전체 typecheck, 국소 ESLint(max warnings0), 국소 Prettier, lint:arch와 로컬 Graft map 결과는 `verification.json`과 `evidence/` 명령·stdout·실제 Vitest JSON에 있습니다. 최초 실패는 신규 시험의 다른 조직 상태 기대값404가 실제 합성 actor의 두 조직 관리자 조건에서422였던 문제와 PGlite query 결과 타입 누락이며 제품 소스 수정 없이 바로잡았습니다. 실패 기록도 보존했습니다. 이것을 기존 제품 결함의 RED/GREEN 증거로 확대하지 않습니다.

`contract-response.json`은 실제 HTTP/DB의 고정 가격 응답·원장·TCA 실행 증거입니다. 전체 J01 브라우저 인수, 실제 이용권 확정, 운영 발행/고객 청구·모델 호출·배포는 UNRUN 또는 보류입니다. 전체 J01을 PASS로 승격하지 않습니다.
