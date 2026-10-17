# 현재 final 메뉴와 server 첫 실패 대사

읽기 조사만 수행했습니다. 한국어 문체 스킬을 적용했습니다. 제품·시험·runner·output은 수정하지 않았으며 시험·서버·빌드를 실행하지 않았습니다. source149 동결과 부모의 진행 중 QA를 유지합니다.

근거 실행은 `output/token-supply-chain-final-quality-20261013/native/fixture-suites-c076122d-3e7f-4835-a1d8-e79852cea601`입니다. final의 완료된 6실패와 server.spec.ts:74의 완료된 첫 실패만 분류합니다. 다른 실행 중 시험의 최종 결과는 추정하지 않습니다.

## final 6실패: 닫힌 메뉴를 펼친 메뉴로 가정

`test/e2e/enterprise-ui-final/screens.spec.ts:32`의 공통 open()은 페이지 이동과 h1 확인 직후 `navigation` 이름 ‘서버 11개 화면’의 visible을 요구합니다. 각 실패 trace/error-context는 이 assertion에서 5000ms 뒤 element not found로 끝납니다. 업무 정의, 운영 공수, 자원·대안·조합, 현재 권리, 320px·뒤로가기, 가정 계약 시험의 후속 업무 assertion은 이 공통 관문 이후 아직 검증되지 않았습니다.

현행 `src/presentation/enterprise/server-screen-navigation.tsx`는 닫힌 native details, 현재 화면명과 ‘화면 이동’이 있는 summary, 3그룹의 실제 Link 11개를 사용합니다. nav의 aria-label ‘서버 11개 화면’은 그대로입니다. 이름 변경 문제가 아닙니다. Escape는 열린 details를 닫고 summary로 focus를 돌려줍니다.

최소 시험 수리 제안은 공통 open()에서 현재 화면의 summary를 명시적으로 열고, 같은 nav의 visible과 링크 11개를 확인한 뒤 summary에 focus하여 Escape로 닫고 닫힘·focus 복귀를 확인하는 것입니다. summary는 현재 화면명까지 포함한 정확한 accessible name 또는 해당 details의 유일한 summary로 지정합니다. hidden 옵션이나 첫 요소 선택으로 assertion을 우회하지 않습니다.

320px 시험은 loop 종료 후에도 메뉴가 닫혀 있으므로 실제 service Link를 누르기 직전에 같은 summary를 다시 열어야 합니다. 기존 실제 Link 클릭 → service h1 → goBack → product h1 흐름과 운영 개정 저장·재방문·세대·넘침·evidence를 모두 유지해야 합니다. direct goto로 뒤로가기 검증을 대체하지 않습니다. 제품의 기본 open 상태, aria-label, timeout을 바꿀 필요가 없습니다.

RED는 이번 6개 완료 실패입니다. GREEN은 같은 final 6개 전체를 다시 실행하여 기존 저장·DB·hash·oracle을 포함한 후속 assertion까지 확인해야 합니다. 공통 관문만 통과한 것을 전체 업무 검증 완료로 기록하면 안 됩니다.

## server 첫 실패: 저장 이후 Link 이동 미완료

첫 시험 `test/e2e/enterprise-ui-server/server.spec.ts:74`는 최종 demo 이동의 URL assertion에서 실패했습니다. 소스의 Link는 `src/app/enterprise/server-demo-client.tsx:185`에서 `/enterprise/demo`를 가리킵니다. expected URL과 일치하므로 잘못된 목적지나 메뉴 이름 변경으로 분류하지 않습니다. Graft file API 조회는 이 파일이 미색인 상태라고 반환하여 해당 source를 직접 확인했습니다.

실패 시 실제 URL은 `/enterprise/synthetic-server?tcaRun=5ce91d0a-5fba-43c5-a7b9-95db6163f3f0`입니다. snapshot에는 UI-TCA-fixed 결과와 54,500,000 KRW 및 고정 지문이 남아 있습니다. 그 앞의 preview 200, 저장 201, 평가 재조회 200, CSV export 200을 network에서 확인했습니다. 취소·반복 클릭·DB 개수·CSV 원값·지문·reload의 기존 assertion은 이 실패 지점보다 앞에서 완료됐습니다. 이를 전체 시험 PASS로 바꾸지는 않습니다.

같은 trace의 monotonic milliseconds는 다음과 같습니다.

| 사건 | 관찰 |
| --- | --- |
| Link 클릭 | 2-trace.trace call@72, 21869.043입니다. |
| demo RSC 요청 시작 | 2-trace.network, 21935.694입니다. |
| URL assertion 시작 | call@74, 21942.835이며 기존 timeout 5000ms입니다. |
| assertion 실패 | test.trace 후속 hook은 26953.889에 시작합니다. |
| demo 응답 | trace의 status와 duration은 각각 -1입니다. 완료 응답은 기록되지 않았습니다. |

즉 클릭은 실제 목적지 요청을 시작했으나 URL 검증 종료 전 완료하지 못했습니다. 이전 API 후보의 이동 대기 문제와 유사한 구간이지만, 이 trace에는 종료 후 성공 도착도 없으므로 동일한 최종 성공을 추정할 수 없습니다. 원인을 제품 라우트 성능과 시험 동기화 중 하나로 확정할 근거도 부족합니다.

최소 수리 후보는 실제 Link 클릭과 `page.waitForURL(url => url.pathname === '/enterprise/demo')`를 Promise.all로 묶어 URL 도착을 명시적으로 동기화하고 기존 toHaveURL assertion을 유지하는 것입니다. timeout 추가·변경, networkidle 삭제, warmup, goto 대체, 가격/DB/hash assertion 변경은 포함하지 않습니다. 다만 이 후보는 관찰 기간이 기존 5초 expect보다 길어질 수 있으므로 5초 이동 성능 기준이 별도 승인 기준이면 그 기준을 대체하는 GREEN으로 인정할 수 없습니다. 실제 응답 완료 시간과 원 성능 기준은 별도로 확인해야 합니다.

현재 첫 실패를 RED로 보존하고 해당 server 시험의 기존 모든 assertion을 유지하여 재검증해야 합니다. 이후 server 전체 회귀도 필요합니다. 이번 조사만으로 pending RSC의 서버 처리 원인이나 성능 충족을 주장하지 않습니다.
## server:200: 실제 tab을 button으로 조회

추가로 완료된 case5의 error-context와 trace를 확인했습니다. 180000ms timeout의 마지막 미완료 await는 첫 `getByRole('button', { name: '실적·경제성', exact: true }).click()`입니다. 2-trace.trace call@169는 35594.953에 synthetic-server로 이동했고, call@171에서 TC 미리보기 enabled를 확인한 뒤 call@173이 36692.017부터 잘못된 button을 기다렸습니다. 이는 뒤쪽 reload 후 이동에서 발생한 것이 아닙니다.

실제 DOM은 `tablist` 이름 ‘서버 검토’, 선택된 `tab` ‘TC 고정’, 선택되지 않은 `tab` ‘실적·경제성’을 제공합니다. bootstrap GET은 200입니다. 이 기다림 뒤에는 실적 upload·preview·validate·confirm·CAS API 요청이 시작되지 않았습니다. 따라서 저장/정정 또는 API 처리의 3분 지연으로 분류할 수 없습니다. 실제 role과 시험 locator 계약이 불일치합니다.

최소 수리 제안은 case5 안의 두 ‘실적·경제성’ button locator를 `getByRole('tablist', { name: '서버 검토', exact: true }).getByRole('tab', { name: '실적·경제성', exact: true })`로 제한하는 것입니다. 첫 tab 전환 후 기존 upload부터 모든 DB 개수·반복 클릭·parent revision·과거 개정 보존·reload assertion을 그대로 검증해야 합니다. timeout 증가, button/tab 합집합, 첫 요소 선택이나 저장 assertion 삭제는 필요하지 않습니다. 다른 시험에 같은 locator가 보이더라도 아직 실행 중인 결과를 미리 FAIL로 기록하거나 이번 읽기 조사에서 수정하지 않습니다.

이 보고서만 작성했습니다. 기록 후 제품·시험·runner 동결 상태를 유지합니다.
## server 최종 종료 후 나머지 4실패 대사

부모가 종료를 확인한 server 최종 결과는 3통과·6실패입니다. 아래 내용은 해당 완료 trace와 error-context에 한정합니다. 현재 별도로 실행 중인 server-demo 결과는 포함하지 않습니다.

| 시험 | 실제 마지막 실패와 trace | 분류·최소 수리 범위 |
| --- | --- | --- |
| :256 Economic1 replay·process 회수 | call@20, 217955.727부터 첫 ‘실적·경제성’ button click을 기다립니다. bootstrap은 200이며 경제성 API는 시작되지 않았습니다. | :200과 같은 tab 역할 불일치입니다. ‘서버 검토’의 정확한 tab으로 지정합니다. replay·403·복원·동일 개정·POST 상태 [201,201,403,201]·동일 key는 모두 후속 검증으로 남아 있습니다. |
| :302 서버503·감사실패 rollback | preview POST가 399216.39에 실제 503을 반환했고 call@27,399242.338의 main alert assertion이 strict mode violation으로 끝납니다. main에는 raw 오류 p와 ‘서버 상태 복구’ 내부 alert 두 개가 있습니다. | 기대한 503 자체가 없어서 실패한 것이 아닙니다. 실제 raw 오류 ‘SYNTHETIC_SERVER_FAILURE · HTTP 503…’도 snapshot에 있습니다. 기존 503/code assertion을 삭제하거나 숫자 기대를 한글 성공문구로 바꾸지 말고, 정확한 오류 내용으로 alert를 한 개로 제한합니다. 예를 들어 해당 alert의 hasText를 ‘SYNTHETIC_SERVER_FAILURE’로 좁혀 503을 검증하고 감사실패 단계는 ‘INTEGRITY_VIOLATION’로 좁혀 같은 code를 검증합니다. 입력 보존·rollback count·재시도 key/bodyHash는 그대로 유지합니다. |
| :333 실적 read403·복원 | stats GET200 뒤 journal의 measurement-datasets GET200 목록 `.at(-1).path`에서 undefined의 path TypeError입니다. trace에는 ready/navigation이나 실적 조회가 없고 이후 control은 teardown입니다. | 앞 :200/:256이 tab 전환 전에 실패하여 실적 개정을 생성하지 못한 연쇄 fixture 의존 실패입니다. 권리회수 제품 실패 증거가 아닙니다. 최초 실패를 고친 전체 순차 재실행이 우선이며 누락 개정의 ID를 임의로 만들거나 optional-chain으로 건너뛰면 안 됩니다. 뒤쪽 실제 tab/403 alert도 정확한 역할·대상을 유지하여 검증해야 합니다. |
| :363 TC withdrawn·비회원404 | stats GET200 뒤 같은 measurement-datasets journal `.at(-1).path`에서 TypeError입니다. synthetic-server 방문·withdrawn 조회·export가 시작되지 않았습니다. | 같은 선행 저장 부재의 연쇄 실패입니다. economic journal 역시 선행 생성이 필요한 계약입니다. withdrawn fingerprint·CSV bytes·404·실적/경제성 과거 결과 검사를 제거하거나 샘플값으로 통과시켜서는 안 됩니다. 전체 순차 GREEN에서 실제 생성 ID를 사용해야 합니다. |

이 네 완료 실패에서는 추가 제품 결함을 입증하지 못했습니다. :302는 실제 HTTP503 오류 표시와 다중 alert가 확인되며 오류 전송 실패가 아닙니다. :333/:363은 과거 저장 객체나 현재 권리를 읽기 전에 시험 fixture 참조에서 종료됩니다. :74의 미완료 navigation은 별도로 유지합니다. 모든 기존 HTTP·DB·replay·count·hash·bytes assertion을 보존한 server 전체 GREEN이 필요하며, 선행 시험만 통과한 결과로 종속 시험을 면제하지 않습니다.