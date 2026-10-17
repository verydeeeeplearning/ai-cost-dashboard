# 검증 공백 보강의 교차 소스 검토 A

판정은 **APPROVE — 지정한 네 파일의 소스 검토에 한정**입니다. 현재 diff에서 기존 oracle 삭제, 실제 parser/DTO 계약과 다른 필드 사용, 기대값의 자기 복사로 인한 양성 추정, 제품 금액·권리·지문·timeout 완화를 확인하지 못했습니다. QA를 실행하거나 실제 GREEN을 확인한 판정이 아닙니다.

검토 대상은 `test/support/uiux-next-server.ts`, `test/e2e/uiux/names.spec.ts`, `test/integration/http/enterprise/decision-evaluation-options-api.test.ts`, `test/e2e/uiux/visual.spec.ts`입니다. 제가 구현한 `integration.spec.ts`는 이번 판정에서 제외했습니다. 이 보고서 외 파일을 수정하지 않았고 테스트·서버·빌드·formatter를 실행하지 않았습니다. 한국어 문체와 원 조건·수치·확정 수준을 구분해 검토했습니다.

## 원문과 변경 범위

`verification-gap-before-d6dea31a-4124-4e77-ad43-d51beacbfb65/manifest.json`의 네 원문 보관본은 기록된 SHA와 모두 일치합니다. 현재 diff는 새 fixture pair와 새 시험의 추가 및 공통 화면의 테마 행렬 확장입니다. 기존 이름 스트레스 시험의 내용, 기존 세 형식 3건 조회와 권리 반례, 기존 시각 시험의 첫 행렬은 유지됐습니다. 공통 화면의 기존 overflow predicate는 light/dark 내부로 이동했으며 같은 `scrollWidth <= innerWidth + 1`입니다.

| 파일 | before SHA256 | 검토한 현재 SHA256 |
| --- | --- | --- |
| uiux-next-server.ts | `e4800d5e378683ef645421b7bcbb6f093643c0f1015306e6c5da9a801eefe5b6` | `0939f6a8c45ec6e630c62fd08c1f20d0e2f36725ef2d7832ed045f05c84748c2` |
| names.spec.ts | `cdbe75c3cd08be750ccc784e4002afd6d6dcb3c57f11d3778efb7644fd4a5f83` | `5eaf91bd2de463ad97c6755a18c2d0af29de08fffb28867b691f7afa7e055048` |
| decision-evaluation-options-api.test.ts | `9eae9da8f8f7d1069d0127516b08bb1687e49b04498d3f30d1ffc4ec240ed6f3` | `532de737296f7c019a2ae1747edd6388bfdace94645dfe64f956261eec60d20c` |
| visual.spec.ts | `fadfc65657d981bdb6459409c36ee9e449753e966d051f02fe8e6a7787b40c9` | `7ea1214a330c9c683810882313070b800e969d6c43b0457b4736644c0fffbb80` |

위 SHA는 초기 검토 당시 부모의 서식 정리와 visual 후속 보강을 포함합니다. 특히 실제 `:active` 양성 assertion과 POST/PUT/PATCH/DELETE 감시가 있는 visual bytes를 검토했습니다. 이후 UXA-010의 실제 RED와 관찰점 수리는 마지막 절에서 구분합니다.

## UXA-035: 실제 서로 다른 고정 대상

`uiux-next-server.ts:242`의 새 pair는 기존 같은 지문 스트레스 pair와 분리돼 있습니다. 기존 `comparisonFrozen`의 서로 다른 ID·같은 지문 assertion을 지우지 않았습니다. 새 조합은 원래 네 candidateChoices 중 앞 두 개로 create하고, 뒤 두 개로 정상 revise합니다. create/revise는 기존 HTTP route와 `projectFixture.request`를 사용하므로 wire 필드를 정상 parser로 변환합니다. 반환한 실제 identity와 다시 읽은 revision/generation을 preview→freeze에 연결합니다.

`enterprise-ui-final-seed.ts`의 원 portfolioFields는 constraints/resourcePoolRevisionIds가 빈 목록이고 candidate choice도 원 template의 참조를 유지합니다. 따라서 부분집합으로 바꾸며 기존 제약을 몰래 제거하거나 불변 문서를 사후 변조한 경로는 아닙니다. 두 기간은 같은 원 기간을 유지하며 이름·개정·고정 평가 ID·서버 생성 fingerprint와 안건 개정 집합이 다름을 검증합니다(`uiux-next-server.ts:307`). 기간이 다르다고 가장하지 않습니다. 새 pair는 별도 portfolio에 저장되고 기존 S 대상·선택·승인 연결을 바꾸지 않습니다. 추가된 기록도 같은 격리 DB 안에서 생성하며 witness의 초기 count는 전체 준비 뒤에 잡습니다.

`names.spec.ts:13`의 기대값은 bootstrap의 실제 고정 pin과 별도 서버 GET의 `DecisionPortfolioView`를 연결합니다. 두 평가가 없으면 실패하며 기존 이름 스트레스의 `if (comparison)` 분기를 새 양성 시험으로 재사용하지 않습니다. 두 평가의 ID·revision·fingerprint·고정 이름·기간·다섯 choice 필드를 독립 pin과 비교합니다. 원 DTO의 `display`, `g08.period`, `document.result.inputManifest.portfolioRevisionId`, `choices[].display`는 실제 계약에 있습니다.

화면은 selected/comparison 각각의 명시적인 region에서 drawer를 열고 해당 지문·기간·후보 이름·안건 개정·평가 참조를 확인합니다. 반대 지문·반대 후보 이름/개정이 없다는 assertion이 있으므로 선택 평가 내용을 비교 drawer에 그대로 넣는 혼합을 구별할 수 있습니다. period 문자열은 현재 `decision-portfolio-screen.tsx:119`·`:585`의 기존 표시와 일치합니다. 후보 표의 이름과 기술 참조도 실제 `:613`~`:624` 구조입니다. 없는 alternativeRevisionId 표시를 새로 가정하지 않습니다. 해당 ID는 독립 서버 DTO/fixture pin의 choice 비교에서 대사합니다.

기존 기간이 같으므로 기간 자체는 두 대상을 구별하는 oracle이 아닙니다. 각 서버 원문과의 일치, 서로 다른 이름·고정 개정·후보 원천·fingerprint를 합쳐 대상을 구별하는 범위입니다. 금액이 서로 다르다는 조건도 임의로 만들지 않았습니다. 이전 이름 스트레스의 표시-only provenance와 원 ID/document 보존 검사는 그대로 유지합니다.

## UXA-010: 세 형식의 동률 mixed pagination

`decision-evaluation-options-api.test.ts:265`는 기존 세 형식 양성을 유지한 채 workflow 22개를 추가해 총 25개를 만듭니다. 원 workflow 한 개와 clone 22개의 createdAt이 같아 동률 23개입니다. legacy·workflow·supply-chain은 같은 안건 개정에 저장된 실제 원 문서입니다.

clone은 원 workflow document/fingerprint를 고쳐 만들어내는 방식이 아닙니다. `tx.evaluations.insertWorkflow`가 전용 parser·재현 검증과 저장 경로를 사용합니다. 이 함수는 원 createdAt을 Date로 저장하고 각 clone의 대안/TCA 참조도 저장합니다. 원 평가와 원 대안 행의 SHA는 추가 전후·GET 뒤에 비교합니다. 기존 원문을 덮지 않습니다.

기대 순서는 API items에서 복사하지 않고 조직/mode/안건 개정을 지정한 별도 SQL의 `created_at desc,id desc` 결과에서 얻습니다. 실제 20/5 페이지 크기, nextCursor 종료, 정확한 25개 순서·고유 ID, 세 format과 DB header/payload 지문·고정 이름/개정을 함께 대사합니다. 따라서 단일 형식 25건과 세 형식 3건을 별개로 실행한 기존 조합 추론보다 직접 범위가 넓습니다.

초기 검토에서는 `querySpy`의 SQL 문자열 호출 형태가 맞고 business table 원문·hash 전후 비교도 유지됨을 확인했습니다. 그러나 root client spy가 트랜잭션의 별도 client까지 관찰한다는 연결을 확인하지 못했습니다. 실제 RED에서 이 관찰점의 양성이 실패했으므로 초기 설명을 현재 SQL 관찰 성공 증거로 사용하면 안 됩니다. 실제 실패와 수리는 마지막 절에 기록합니다. 기존 권리 회수·잘못된 query·형식 거절 시험은 삭제하거나 완화하지 않았습니다.

이 검토는 전체 형식×UI×오류의 추가 Cartesian 행렬을 요구하지 않습니다. 새 시험의 원 given에 맞는 세 형식·21개 이상·동률 경계를 확인한 것입니다.

## UXA-048와 Main light/dark의 실제 측정 준비

`visual.spec.ts:290`은 실제 자원 화면의 이름을 비워 저장을 비활성화합니다. 해당 label·행동 이름·이름 부족 사유는 현재 `server-investment-panel.tsx`의 실제 name input·저장/reload 버튼과 일치합니다. `aria-describedby`의 실제 ID를 따라 눈에 보이는 사유와 원문을 확인하므로 hover/title만 읽는 시험이 아닙니다.

키보드는 reload의 앞뒤 Tab 이동과 disabled save의 초점 제외, reason의 화면 안 bounding box를 기록합니다. 터치는 같은 origin의 별도 hasTouch/isMobile context에서 실제 사유를 다시 확인하고 disabled 버튼의 bbox 중심을 tap합니다. maxTouchPoints·coarse pointer·390px 폭과 사유의 화면 안 범위를 확인합니다. 두 page의 네 변경 메서드 감시와 같은 DB witness 불변을 검사하며 touch context는 finally에서 닫습니다. disabled 버튼의 `.click()`을 강제하거나 native disabled 동작을 무시한 양성은 아닙니다.

이 시험은 키보드/터치 환경에서 사유가 보이고 명령이 없다는 대표 자동 관찰입니다. 실제 사용자가 문구를 이해했는지, 스크린리더 전체 순서를 읽었는지, 모든 비활성 caller를 확인했는지는 증명하지 않습니다. 새로운 context가 fixture 인증과 source 조건에 실제 도달하는지는 부모의 실행으로 확인해야 합니다.

`visual.spec.ts:207`은 D03/D04/Public/Main의 기존 너비를 각각 light/dark로 확장하고 root의 실제 data-theme를 확인합니다. 실제 테마 버튼의 Enter와 초점 복귀, 요청 폭=innerWidth, rootWidth·scrollWidth를 기록하며 기존 overflow predicate를 유지합니다. 테마별 새 UUID output의 캡처 이름은 theme을 포함합니다. 과거 출력 파일을 덮는 변경은 아닙니다.

누름 측정은 mouse.down 뒤 실제 element.matches(':active')=true를 요구합니다(`:245`·`:251`). transform=none과 reduce=true도 직접 assertion이며 버튼 밖에서 release한 뒤 테마가 그대로인지 재확인합니다. duration은 원값 기록입니다. attachment의 motionScope는 실제 누름 상태와 감소 설정의 범위로 제한하며 0s·전체 무모션·모든 프레임 인증을 주장하지 않습니다. 이 공통 화면의 추가 누름 측정은 reduced-motion 환경이며 일반 모드의 모든 동작 시간을 측정한 결과가 아닙니다.

## 남은 실행 경계

이번 diff에서 수리가 필요한 구체 소스 결함은 발견하지 못했습니다. CRITICAL/HIGH/MEDIUM/LOW 수정 요구는 없습니다. 타입 검사·서식 검사·fixture 준비·실제 SQL/Next·browser를 실행한 결과도 없습니다. 새 시험이 실패하면 실제 응답과 selector를 먼저 대사해야 하며 fixture/assertion 문제를 제품 실패 또는 이전 성공으로 자동 분류하면 안 됩니다.

APPROVE는 위 네 파일의 보강 의도와 현재 소스 계약에 대한 판단입니다. 원장 승격, UXA-035/010/048/063의 실제 검증 완료, 전체 품질 및 DA 통과를 승인하지 않습니다. 본인 작성 integration.spec.ts의 별도 교차 검토와 부모의 실제 집중 실행이 필요하며, 원 26개 작업·78개 기준 및 전체 인수 범위는 그대로 유지합니다.

## UXA-010의 실제 RED 뒤 관찰점 수리 재검토

후속 판정은 **APPROVE — logger 관찰점 수리의 소스 검토에 한정**입니다. 대상은 `test/integration/http/enterprise/decision-evaluation-options-api.test.ts` 한 파일의 마지막 diff입니다. 수리 직후 읽은 SHA256은 `489061338d7d98c00dce39a8f651cb8e6e71704672f39d0540097eafe4ebc94b`이며, 부모의 서식 정리 뒤 마지막 읽기 SHA는 `027fa21a7b653955867c933dd3571ea86f21c3cf8766a0e07a0a8b8c29de9ee4`입니다. 같은 DB client·clock·route deps·logger와 아래 assertion이 유지됨을 다시 읽었습니다. 위 초기 SHA를 이 새 파일의 실행 증거로 소급하지 않습니다.

부모의 실제 RED `run-5c56f1e8-8090-4945-b616-c7c37a5aeaef/regression-verification-gaps-result.json`은 2026-10-14 05:48:22~05:49:41 UTC, exit 1, 두 파일 중 1FAIL/1PASS·21시험 중 1FAIL/20PASS입니다. 원 log의 stack은 mixed25 시험이 페이지/형식/순서/원값 assertion을 지난 뒤 root `querySpy`의 조회 양성에서 실패한 위치를 가리킵니다. 조회가 없었다는 제품 결론이 아니라 실제 관찰점이 비어 있었던 문제입니다. 이 RED를 보존하며 이전 소스 APPROVE가 실행 검증을 대신하지 못했음을 명시합니다.

현재 변경은 `vi.spyOn`과 spy 복원 구문을 없애고 `observedQueries`에 실제 Drizzle logger의 SQL을 저장합니다. logger가 붙은 Drizzle 객체의 client는 그대로 `f.fixture.f.database.client`입니다. 새 DB·fixture·트랜잭션 모의 결과를 만드는 코드가 아닙니다. 원 순서 기대값과 mutationRows/sourceRows는 같은 실제 DB client에서 계속 읽습니다. clone 저장은 원 f.deps.unitOfWork의 정상 writeSnapshot으로 유지하고 읽기 route의 unitOfWork만 logger가 붙은 실제 `DrizzleEnterpriseUnitOfWork`로 연결합니다.

PGlite session의 실제 transaction 구현은 트랜잭션 client를 받아 새 session을 만들되 기존 options를 그대로 전달합니다. logger는 그 options에 포함되므로 root 메서드 spy와 달리 트랜잭션 SQL 실행을 관찰할 수 있는 경로입니다. `DrizzleEnterpriseUnitOfWork.readSnapshot`의 실제 transaction, `set transaction isolation level repeatable read read only`, readonly ports와 finally의 snapshot.close는 그대로 사용합니다. 새 UoW에 전달한 `f.fixture.clock.now`는 기존 fixture UoW가 쓰던 같은 `at` 문자열을 반환합니다. 요청 clock이나 createdAt·cursor 순서를 새 값으로 바꾸는 수리가 아닙니다.

route deps는 `{ ...f.deps, unitOfWork: readUnitOfWork }`입니다. 원 actor/currentAccess/capabilities/parser/hasher 및 requestNow를 바꾸거나 권리 callback을 mock하지 않습니다. `ReadDecisionEvaluationOptions`는 같은 실제 DB의 readonly ports에서 requireCase와 현재 권리 검사, 첫 조회와 반환 전 두 번째 snapshot 검사를 계속 수행합니다. 기존 다른 HTTP/권리 반례의 deps도 수정하지 않았습니다. GET route에서 쓰기용 idempotency deps를 사용하도록 바꾼 동작도 없습니다.

관찰 oracle은 실제 evaluation SELECT 양성, repeatable read read only 양성, INSERT/UPDATE/DELETE 0개입니다. 단순 빈 배열만으로 무쓰기를 통과시키지 않고 두 양성이 먼저 필요합니다. logger는 배열에 query를 추가할 뿐 SQL 실행을 가로채거나 결과를 반환하지 않습니다. 25개·동률23개·세 형식·20/5·nextCursor 종료·독립 SQL 순서·정확한 header/payload 지문·고정 개정, business table 원문/hash 및 원 sourceRows SHA 불변 assertion도 유지됐습니다.

새 logger의 실제 출력과 최종 통과는 부모의 같은 두 파일 재실행으로 확인해야 합니다. 이번 재검토에서는 source와 이미 종료된 RED 증거만 읽었으며 테스트·서버·빌드·formatter를 실행하지 않았고 다른 소스나 원장을 수정하지 않았습니다. 현재 소스에서 추가 수리가 필요한 구체 결함은 확인하지 못했습니다.
