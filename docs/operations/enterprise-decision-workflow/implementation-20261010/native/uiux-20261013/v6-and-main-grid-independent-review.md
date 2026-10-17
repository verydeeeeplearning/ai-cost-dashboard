# V6 시험 흐름과 Main grid의 독립 검토

최종 코드 판정: **APPROVE**입니다. 최초 검토의 VR01은 수리 후 같은 검토로 다시 대사해 소스상 해결을 확인했습니다(6절). 발견 당시의 REQUEST CHANGES와 원인은 아래에 보존합니다. 실제 V6 시험은 실행하지 않아 GREEN을 주장하지 않습니다. 읽은 selector·오류 문구 변경에서 기존 금액·고정 hash·음성·권리 oracle 삭제는 확인하지 못했습니다. Main CSS 1행은 국소 소스·실제 RED/GREEN 근거에서 수용할 수 있습니다.

읽기 시각은 2026-10-14T03:15:46.844542+00:00입니다. 8개 spec의 regression-repair-before.json 보존copy SHA를 각각 확인했고 모두 일치합니다. 새 helper current-ui-flows.ts, 실제 DOM 구현과 CSS의 별도 보존 원본을 대사했습니다. 테스트·서버·빌드·formatter·제품/시험 수정은 하지 않았으며 이 보고서만 작성했습니다.

## 1. MEDIUM VR01 — 단일 승인 조합을 초기 4후보로 다시 설정합니다

- 위치: test/e2e/enterprise-ui-v6v7/repair.spec.ts:348, current-ui-flows.ts:49~92.
- 원래 문맥: ‘수리 정상 승인’ 시험은 /__ui-fixture/repair-portfolio로 만든 **완전 비용 단일 choice 조합**을 저장·고정·선택·독립 승인합니다. test/support/enterprise-ui-v6v7-repair-seed.ts:181~190의 choices=[choice]이며 2000 KRW 승인 한도와 같은 저장 head를 사용합니다.
- 새 helper의 문맥: completePortfolioChoices는 현재 화면의 저장 revision이 아니라 /__ui-fixture/bootstrap의 portfolioFields.choices를 순회합니다. bootstrap은 v6v7-server.ts:361의 repairPortfolioFields이며 repair-seed.ts:319의 **PF-Q4 A/B+C+S 4choices**입니다.
- 재현 경로: 승인·예산 상태 조회와 reload 뒤 ‘조합 이름’을 바꾼 다음 helper를 호출합니다. 후보 1이 다른 bootstrap 안건/평가/대안이면 helper가 그 참조로 다시 선택합니다. 이어 후보 2를 찾지만 현재 단일 choice의 DOM에는 없습니다. helper는 존재하지 않는 안건 선택 · 후보 2를 대상으로 기다리게 됩니다.
- 영향: 승인 후 현재 편집 개정의 원래 고정 참조를 보존하는 시험이 다른 fixture 참조를 주입하거나 실패합니다. 과거 승인 head·2000 KRW와 같은 case를 검증한다는 원 시험 의미를 유지하지 못합니다. 기대 금액을 바꾸거나 단일 조합에 임의 후보를 추가하는 해결은 부적절합니다.
- 최소 수리: 이 단일 저장 조합에서는 권한 조회로 복원한 기존 choiceDisplays/정확한 refs를 보존하고 4후보 초기 설정 helper를 호출하지 않습니다. 재선택이 실제로 필요하면 현재 저장 revision의 choices와 displays를 입력으로 받아 같은 ID·caseRevisionId·evaluationRunId·fingerprint·alternativeRevisionId를 대사해야 합니다.

부모에게 발견 즉시 알렸고 수리 지시를 확인했습니다. 이 보고서의 해시는 **수리 전 검토 snapshot**이며 이후 worker의 수정 완료나 시험 통과를 확인한 기록이 아닙니다.

## 2. 나머지 8개 spec 변경의 의미

| 파일 | 변경과 실제 DOM 연결 | 유지한 핵심 oracle |
| --- | --- | --- |
| baseline-mapping | 최초 PF-Q4 조합 저장 전에 이름 선택을 완성합니다. 원 API의 매핑 고정 개정은 그대로 사용합니다. | 정확 mapping ID, GET no-store, 원문 동일성·초안 유지·매핑 개정 연결이 남습니다. |
| billing-measurement-regression | ‘실적·경제성’ button 대신 서버 검토 tablist의 tab을 누릅니다. actuals 진입 뒤 해당 업무 tab이라는 역할에 맞습니다. | labor/quality 저장·검증·정정·원 run/과거 평가 원값 검증을 삭제하지 않았습니다. |
| boundaries | 새 ‘저장 TC 고정 근거 추적’에서 정확 run을 명시 조회한 뒤 고정 지문·금액을 확인합니다. ‘결정 현황’ 링크는 enterprise-shell의 실제 이름입니다. | 키보드 Escape/focus, double click 한 번 저장, tca counts +1, 고정 GET200, 편집 뒤 지문 불변·reload/back, 비용 입력 오류, 확대 방법의 제한을 유지합니다. |
| journeys | 접힌 ‘자료 근거’를 열고 banner의 조직 ID뿐 아니라 period start/end를 확인합니다. 실적 자료 파일·포트폴리오 포함 checkbox의 현재 이름을 사용합니다. | 기존 과업 fact를 제거하지 않았고 period 문맥 확인을 추가했습니다. 취소·고정·선택과 승인 분리, 실적 정정 및 과거 run 검증을 유지합니다. |
| repair | 새 고정 TC reader의 비용 근거 button·dialog와 PF-Q4 포함 checkbox를 사용합니다. 승인 후 단일 조합의 helper 호출은 VR01로 분리합니다. | 0.001 KRW, 총비용 drawer/Escape/focus, A+C+S 1000만·130시간 및 B+C+S 1100만·150시간, violated·승인 disabled, 선행 명시 포함, 같은 승인 head·예산 조회/no-store·회수 oracle가 남습니다. |
| shell-context | 모바일 현재 위치 링크 이름만 ‘전사 현황’→‘결정 현황’으로 바꿉니다. | 메뉴 숨김·초점 복귀·Escape·재진입 검증이 그대로 있습니다. |
| states | 409 숫자 안내 대신 현재 충돌 설명의 정확한 문장을 확인합니다. | 실제 외부 개정 POST201 뒤 stale 화면 저장, 초안 수용 비율 0.62 보존을 유지합니다. 임의 정상 성공 기대값으로 바꾸지 않았습니다. |
| zz-current-rights | 현재 고정 reader에서 같은 run/fingerprint를 대사하고 withdrawn을 총비용 고정 근거 dialog에서 확인합니다. 503은 현재 서버 오류 설명을 확인합니다. | 현재 권리 read/process 회수, 다른 조직 거부, 비용 표 0개, 원 지문 불변, 편집 초안 유지와 복구 후 같은 고정 참조가 남습니다. |

대사한 실제 DOM 원본은 portfolio-choice-selector.tsx, portfolio-choice-editor.tsx, server-tca-lineage-panel.tsx:251~309, enterprise-shell.tsx:171/:388, server-measurement-panel.tsx:100/:126입니다. 새 label·region·table·button은 소스에 실제로 존재합니다. 일반 제목만 확인하도록 바꾸거나 실제 없는 test ID로 양성을 선언하지 않았습니다.

보존 목록 대비 native-zoom.spec.ts도 별도 변경돼 총 9개 spec 차이가 보입니다. 이번 의뢰의 8개 시험 검토에서는 해당 별도 profile 변경을 검토 승인하지 않았으며, 다른 작업자의 delta로 보존합니다.

## 3. helper의 정확 참조·페이지·자원·race 경계

readFixedTca는 전달받은 runId 또는 URL의 tcaRun을 사용합니다. 최신 run 자동 선택이나 새 UUID 생성이 없습니다. 고정 GET200의 runId와 fingerprint를 확인하고, 실제 입력·조회 button으로 같은 run·fingerprint 문장을 확인합니다. fixedTcaFingerprint도 고정 실행 문장에서 64자리 지문을 읽습니다. 단순한 region 제목 확인보다 참조를 좁혔습니다.

completePortfolioChoices의 초기 PF-Q4 경로에서는 bootstrap의 caseRevisionId를 목록의 owner revision으로 연결하고, evaluationRunId·evaluationFingerprint와 alternativeRevisionId의 해당 평가 포함 여부를 확인한 뒤 같은 이름 선택기를 조작합니다. 첫 option이나 최신 평가를 임의로 선택하지 않습니다. API GET·UI 선택만 수행하며 저장은 호출부의 원래 button에 남습니다.

다음은 현재 4후보 fixture 사용에 대한 **범위 제한**이며, 확인되지 않은 미래 입력을 새 제품 결함으로 추가하지 않습니다.

- Case API는 cursor를 끝까지 읽지만 UI의 ‘안건 다음 목록’ button은 helper가 누르지 않습니다. evaluation-options API도 기본 limit=20의 첫 page만 읽습니다. 실제 DTO·UI 모두 nextCursor를 제공하므로 일반적인 많은 안건/평가 fixture를 지원하는 helper라고 주장하면 안 됩니다. 현재 seed의 각 정확 평가가 현재 UI 목록에 있는지는 실행으로 확인해야 합니다. 대상을 못 찾으면 실패하므로 임의 fallback 양성을 만들지는 않습니다.
- helper는 current choice index와 초기 bootstrap choice index가 같다는 전제를 가집니다. VR01의 저장 조합에서 이 전제가 실제로 깨졌습니다. 초기 고정 4후보 설정 밖에 사용하려면 현재 저장 choice ID와 refs를 받는 명시적 계약이 필요합니다.
- PF-Q4 seed의 resourceUsageRevisionIds는 빈 배열입니다(export-portfolio.ts:202, repair-seed의 B choice는 이를 계승). 현재 사용 경로에서는 선택 변경 후 resourcesConfirmed가 true입니다. 자원 참조가 있는 저장 조합을 이 helper로 재선택하면 제품이 재확인을 요구하므로, helper가 자원 ref를 자동 삭제하거나 확인한 것으로 취급해서는 안 됩니다. 현재 helper는 삭제/강제 확인을 하지 않지만 그 자원 문맥을 검증하는 일반 helper도 아닙니다.
- 평가 option의 존재를 기다리고 selectOption의 실제 enabled 상태를 기다리는 동작을 사용합니다. 제품의 request sequence/abort 처리는 그대로입니다. 저장 직전 경쟁·권리 회수·응답 유실의 새 통과를 이 소스 검토로 보증하지 않습니다.
- helper의 JSON type assertion은 응답을 새 fixture로 만들어 주지 않습니다. 실제 server reader가 scope·caseRevision·fingerprint·대안 포함을 검사하고 helper가 정확 고정 참조를 추가로 확인합니다. 형태 검증이 없는 cast만으로 실행 양성을 선언하지 않았습니다.

TC 전체/제한 CSV, negative 및 계약 전환의 미수리 부분은 그대로 남겨 둡니다. 이 검토는 그 과업의 완료 판정이 아니며, 기존 시험이 실패하거나 아직 실행하지 않았으면 완료로 승격하지 않습니다.

## 4. Main grid 1행과 실제 RED/GREEN

CSS의 별도 보존 SHA는 main-note-css-before.json의 156bcf65c165717ccf6e9c44e8b63a05d623de8ed169fbee0281438a0548c6ef이며 실제 backup bytes와 일치합니다. 현재 CSS SHA는 34f830d657c083215ca7f30aa6e41c82ba5df9a8562e2bad461bdb83f59fc571입니다. diff는 .screen에 **grid-template-columns: minmax(0, 1fr)** 한 줄을 추가한 것뿐입니다.

| 확인 | RED | GREEN |
| --- | --- | --- |
| 실제 run | a862f35f-8b7a-44f5-9cd0-27991387588a | b9b4f904-fa17-40ad-a1fe-5837f9563281 |
| wrapper exitCode / guardStopped | 1 / false | 0 / false |
| note right | 375.109375 | 359 |
| note width | 359.109375 | 343 |
| root 경계 폭 | 375 | 375 |
| inner viewport | 390×844, DPR 1 | 같은 크기·DPR |
| predicate | note.right <= root.getBoundingClientRect().width | 같은 predicate |
| 결과 | false | true |

두 measurement.json의 URL(인코딩한 scenario 포함), noteText, viewport/DPR가 같습니다. measure-main-note.mjs:27~34는 모델 구성·컨텍스트 조정·약정 조건·GPU 운영 조건의 같은 4실험을 켜고 30/20/on_demand/90을 입력합니다. 계산함 4개와 결과 6행을 확인한 뒤 같은 note를 측정합니다. :56의 predicate와 :64의 exit 기준은 바뀌지 않았습니다. 입력·금액·설명문을 제거해 PASS를 만든 변경이 아닙니다.

root 경계 375는 scrollbar가 있는 390px viewport의 실제 rectangle 기준입니다. measurement 필드명이 clientWidth여도 이 값은 root.getBoundingClientRect().width에서 읽습니다. RED에서 grid track의 자동 최소폭이 359.109375여서 343px 부모 내용을 넘던 것이, minmax(0,1fr) 뒤 343px로 배치됐습니다. 새 overflow:hidden/clip, display:none, visibility:hidden, opacity 0, 설명문 삭제는 없습니다. note의 overflowX는 두 결과 모두 visible이고 noteText는 동일합니다. 따라서 숫자 허용치를 늘리거나 숨김으로 회피한 수리가 아닙니다.

**이 1행은 해당 모바일 4실험 경계에 한정해 승인할 수 있습니다.** 다른 해상도·테마·Main 전체 회귀 또는 원 380개 전체 통과로 확대하지 않습니다.

## 5. 진단 서버 종료와 검증 한계

main-only-diagnostic-shutdown-limitation.json은 run 31801862-1b79-4acf-8e7a-0968385fed06, PID 319688의 databaseCloseCount=1, listenerClosed=true이지만 containerReads=0/databaseReads=0, verified=false, normalExitVerified=false를 기록합니다. processOwnershipVerified=true 뒤 forcedOwnedProcessCleanup=true입니다. 부모가 원 server-final false를 보존했다고 통지했습니다.

이는 Main 화면만 측정한 진단 서버의 종료 증명 실패이며, CSS RED/GREEN의 실제 geometry 결과와 구분합니다. 정상 종료 PASS라고 표현하지 않습니다. 이번 보고서는 서버를 종료하거나 재실행하지 않았습니다.

V6 8개 spec의 실행은 이 검토에서 수행하지 않았습니다. 최초 snapshot에서는 VR01 때문에 REQUEST CHANGES였습니다. 아래 6절은 이후 수정의 소스 재대사이며 부모의 실제 실행 결과는 여전히 남습니다.

## 읽은 snapshot의 SHA-256

| 파일 | 보존 원문 SHA-256 | 현재 SHA-256 |
| --- | --- | --- |
| test/e2e/enterprise-ui-v6v7/baseline-mapping.spec.ts | `6ba58a1ca6888f6c4d601cded284b61dbd7c0e78bf428eb42ec92d105b957c09` | `cb92bcb48619b8d98cb8be4037709508ef546a4e75109b806517a9ae761b5b3c` |
| test/e2e/enterprise-ui-v6v7/billing-measurement-regression.spec.ts | `ef331fb0443e83c26e25863086b3e52b4b652bbdadc1fbecc4546db7b1746e05` | `d9e87b4fcc1c0bc5d67aa49be5336e44a3d6fdb54c112bc052f1e7187f3aaa0e` |
| test/e2e/enterprise-ui-v6v7/boundaries.spec.ts | `7a1273ea6045195538afb7e33b04577118cfa64be9c8f1d0695615d3263df1a9` | `c2ee961782f61fcc7facea5baf588b2f1b55a9109db7265edd33a56b54334819` |
| test/e2e/enterprise-ui-v6v7/journeys.spec.ts | `7f794abf69f8b3088ada9433715eceba648c43d5d957617b7e06a3e226ed12f7` | `6b150ce114f6125de5f3d83f853538d0985b1079782a7f21031d113ea7380c56` |
| test/e2e/enterprise-ui-v6v7/repair.spec.ts | `6cb7e7059f4117b952403071e7df263f41c35cd8e2cd3ea757c631ad24e2dc3e` | `7e11ba113015659f67252606a279e86dd6608daab8e70d9ef329eeee7581c014` |
| test/e2e/enterprise-ui-v6v7/shell-context.spec.ts | `f2bf601310b576558a15c5936491c067fa973a40fc792801a6cf2baaa517f2ea` | `b7a2541051cec6c98e65412567c6485dca99fafdc3bb39bb0ac8c4f4e54f61a7` |
| test/e2e/enterprise-ui-v6v7/states.spec.ts | `2b5e78c6a6b7989d4a2781e137d018e5e950dbf8bd414a59ffe8ddfbdc8b429e` | `b90bd2f189eeb6fabe54b66d2a92a36d147ac8f03ed04733ae5065f25ee902f5` |
| test/e2e/enterprise-ui-v6v7/zz-current-rights.spec.ts | `5f06d9bc658da46bc85a3fcceae532e72549cadaf45c43e440e76305d969d877` | `c671e323e92f1635e1f9aa3eb495c09e2b3f78359c3cf6b9690e7fa00f0d418e` |
| test/e2e/enterprise-ui-v6v7/current-ui-flows.ts | 신규 또는 별도 CSS 보존 원본 | `09bab04bd67303eebabe9b41ebf7794b9ec0d2782c3b20cf697369c010473f15` |
| src/presentation/components/experiments-screen.module.css | 신규 또는 별도 CSS 보존 원본 | `34f830d657c083215ca7f30aa6e41c82ba5df9a8562e2bad461bdb83f59fc571` |

CSS 보존·실행 근거는 main-note-css-before.json, main-note-grid-red-green.json, 두 measurement.json, measure-main-note.mjs와 RED/GREEN result.json입니다. 읽기·의미 대사와 실제 브라우저 실행을 구분했습니다.

## 6. VR01 수리 후 독립 재대사

재대사 시각은 2026-10-14T03:19:26.037075+00:00입니다. **VR01은 현재 소스에서 해결됐으며 이번 변경 범위의 최종 코드 판정은 APPROVE입니다.** 실행 검증을 수행하지 않았으므로 GREEN·8개 spec 통과·Main 전체 통과를 뜻하지 않습니다.

repair.spec.ts:348의 PF-Q4 초기 설정 호출은 제거됐습니다. 새 assertStoredPortfolioChoices는 현재 portfolioId의 저장 GET200을 읽고 identity.id를 확인하며, choices가 있는 portfolio revision으로 타입을 좁힙니다. 실제 대안 선택 DOM의 수를 저장 choice 수와 비교한 뒤 각 evaluationRunId·alternativeRevisionId, 선택 checkbox와 selectedChoiceIds의 관계, 현재 fieldset의 native details에 표시한 caseRevisionId·alternativeRevisionId·evaluationRunId·evaluationFingerprint 네 값을 대사합니다. 옵션 재선택·resourceUsage 삭제·새 choice 추가·쓰기 API 호출은 하지 않습니다. details를 펼치는 조작만 있습니다.

이 helper가 사용하는 ‘연결한 고정 근거’ summary와 네 값은 PortfolioChoiceSelector의 현재 DOM에 존재합니다. ChoiceRow는 각 choice의 개별 fieldset이며 상위 PortfolioChoiceEditor는 div이므로 해당 fieldset 선택이 여러 후보를 한꺼번에 합치는 형태도 아닙니다. 설치된 Playwright 타입에는 toBeChecked({checked:boolean})이 있어 미선택 checkbox의 음성 상태도 검증할 수 있습니다.

호출부는 현재 저장 choices가 1개이고 seed.portfolio.revision.choices와 정확히 같으며 selectedChoiceIds도 같다고 확인합니다. 이름만 바꿔 저장한 뒤 새 revision.id가 이전과 다르고 choices/selectedChoiceIds는 이전 저장값과 같다고 다시 GET으로 확인합니다(:349~361). 따라서 원 단일·완전비용 조합을 PF-Q4 네 후보로 바꾸던 문제를 제거하면서 참조 보존 oracle를 강화했습니다. 같은 과거 승인 head와 승인 disabled·권리 회수 검증도 유지됩니다.

초기 PF-Q4 설정 helper의 pagination·자원 참조에 대한 사용 범위 제한은 3절 그대로입니다. 이번 수리에서는 이를 단일 저장 조합에 적용하지 않습니다. 실제 race·권리·resourceUsage의 일반 양성을 확인했다는 주장을 추가하지 않습니다.

| 최종 재대사 파일 | 현재 SHA-256 |
| --- | --- |
| test/e2e/enterprise-ui-v6v7/current-ui-flows.ts | `784c03e17bbb32f407e9ac8cb62b3bbfa1a3d8a20b3fc474df9d4d18a4afe556` |
| test/e2e/enterprise-ui-v6v7/repair.spec.ts | `a65c67498f59297754bb3255a5de7c3c3cdbaf419590c7a946d0e2f23ff5fe0c` |
| src/presentation/components/experiments-screen.module.css | `34f830d657c083215ca7f30aa6e41c82ba5df9a8562e2bad461bdb83f59fc571` |

앞선 03:15 snapshot과 VR01 발견 이력은 보존했습니다. 부모의 formatter/type·실제 시험은 후속 실행이며 아직 통과로 기록하지 않습니다. TC 부정·전체/제한 CSV·계약 전환 미수리와 Main-only 진단 서버의 verified=false 종료 제한도 유지합니다.


