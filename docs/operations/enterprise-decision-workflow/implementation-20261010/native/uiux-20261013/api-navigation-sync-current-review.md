# 현재 API 후보 실패의 이동 동기화 검토

읽기 조사만 수행했습니다. 지정 보고서 외의 src·test·output을 수정하지 않았고 시험·서버·빌드를 실행하지 않았습니다. 부모의 전체 QA와 source149 동결을 유지합니다. 현재 원380 실행 중 main은251통과·1실패,api는2통과·1실패입니다. 이 일부 결과를 전체 QA 완료로 바꾸지 않습니다.

## 이전 실패와 현재 실패의 대사

기존 `api-candidate-root-cause-review.md`의 소스 탐색·fixture 가격 계약·최소 수리 논리를 재사용했습니다. 현재 소스 `test/e2e/api-candidate.spec.ts` SHA-256은 기존 보고서와 같은 `52d16adc2a63fe160c6180a16f6dfecbf21e06de746671d4cf4f71ebb8036016`입니다. 반복적인 전체 제품 코드 탐색은 하지 않았습니다.

현재 원자료는 `output/token-supply-chain-final-quality-20261013/native/fixture-suites-c076122d-3e7f-4835-a1d8-e79852cea601/api/`의 playwright-results.json,실패 error-context.md,trace.zip입니다. 실패 제목은 ‘미분류 최신 모델의 수집 가격은 목록과 비교에 표시하고 적용일·계산 가격을 추정하지 않는다’입니다. 첫 비교 가격 assertion의 `$2` 행이5000ms 안에 나타나지 않아 실패했습니다. 초기 catalog의 `$2`·`$10`·수집 가격과 Browser Alpha 상세의 출처·적용일 미확인·견적 자동 적용 제외는 이미 이 지점 앞에서 확인했습니다.

아래 수치는 같은 최신 trace의 monotonic milliseconds입니다. 서버 벽시계나 이후 다른 test의 요청과 섞지 않았습니다.

| 사건 | 최신 관찰 |
| --- | --- |
| 대안 비교 Link 클릭 시작 | call@49,5433.358입니다. |
| `/models` RSC 요청 |5476.814에 시작했습니다. trace 종료 시 response.status=-1,time=-1이며 완료 응답을 기록하지 못했습니다. 이를 실제 HTTP 음수 상태로 해석하지 않습니다. |
| 첫 가격 `$2` assertion 시작 | call@51,5485.648입니다. 아직 목적지 도착을 확인하지 않은 시점입니다. |
| 가격 assertion 실패 종료 |10495.821입니다. 기존5000ms 제한을 사용했습니다. |
| 최종 frame snapshot |10501.944의 URL은 여전히`/catalog`입니다. |
| 목적지의 새 current/performance 조회 | 초기 catalog current 요청은 있지만 클릭 이후 새로운 `/api/catalog/current`나 `/api/model-performance`는 해당 실패 trace에 없습니다. |

이전6f36 실행은 같은 실패 구간이지만 세부 순서가 다릅니다. 그때는 `/models` RSC가 약4.63초 뒤200으로 끝났고 assertion 종료 직후 URL이/models가 되면서 current 조회를 시작했습니다. 최신 실행은 첫 가격 assertion이 끝날 때까지 목적지 도착조차 기록하지 못했습니다. 따라서 **이동 완료 전 가격 검증을 시작한 같은 구조적 경합**은 재현됐으나 두 실행의 컴파일 시간이 완전히 같다고 말할 수는 없습니다.

server.log에는 `/models` 개발 컴파일이 있지만 이후다른 test의query가 있는 `/models?s=…` 요청도 있습니다. 이 후속 요청의 완료 시간을 첫 실패 요청의 시간으로 귀속하지 않았습니다. 현재 근거로 Browser Alpha 가격 변환·performance reader·후보 필터가 잘못됐다고 확정하지 않습니다. 목적지 자료 조회에 아직 도달하지 못한 실패입니다.

## timeout·가격 assertion을 유지하는 최소 시험 수리의 타당성

현재 시험은 client Link의 click 완료를 목적지 도착과 같은 의미로 사용합니다. Next의 click 완료는 client 화면 이동·RSC·개발 컴파일 완료를 뜻하지 않습니다. 가장 좁은 수리는 **실제 Link 클릭을 유지하면서 URL pathname 도착을 명시적으로 기다리는 것**입니다.

```ts
await Promise.all([
  page.waitForURL((url) => url.pathname === '/models'),
  page.getByRole('link', { name: '대안 비교', exact: true }).click(),
])
// 이어지는 기존 performance locator와 $2/$10/수집 가격/계산 조건 확인 필요 assertions는 그대로 둡니다.
```

Promise.all은 클릭 전에 도착 감시를 등록합니다. pathname을 정확히 확인하므로catalog·다른 route를 준비된 비교 화면으로 오인하지 않습니다. `/models`로 직접goto하여 원래 링크 이동을 생략하지 않고,sleep·warmup·retry·가격 행조건 삭제·추가 느슨한 성공 화면을 넣지 않습니다.

**별도 timeout 값을 추가하거나 전체 assertion timeout을 늘리는 제안은 하지 않습니다.** 기존 test/navigation 상한 안에서 이동을 기다리고,원래5000ms 가격 assertions는 URL 도착 뒤 그대로 실행합니다. 이전 보고서의15초 예시는 이번 최소안에 포함하지 않습니다. table-ready assertion을 앞에 추가해 가격 로딩 시간을 별도로 더 주는 것도 이번안에서는 제외합니다.

이 수리는 이동 사건과 가격 계약 검증의 시작점을 구분하는 시험 동기화입니다. 그러나 별도 요구가 ‘사용자가 클릭한 순간부터5초 이내에 가격을 읽어야 한다’라는 성능 기준이라면 시작점을 바꾸는 수리가 그 기준을 약화시킬 수 있습니다. 읽은 해당 시험에는 click-to-price 시간 측정·성능SLO assertion이 없고 의미는 가격/출처/미확인 상태의 계약입니다. 따라서 이 계약 시험에 한해 동기화 수리가 타당합니다. 제품 성능 통과·cold compile 개선·기존 성능 중단 해제를 주장하지 않습니다.

## 필요한 RED/GREEN과 실패 분류

현재 c076 api1실패가 실제 RED입니다. 동일 fixture·실제 Link·cold /models·빈 draft의 이 첫 시험을 대상으로,변경 전의 URL 미도착→기존 가격 assertion 실패와 위 trace를 보존합니다. 부모가 수리를 승인하고 현재 전체 QA가 종료된 다음 해당 시험의 이동 한 곳만 고칩니다. 보호 원문·전후 SHA를 별도로 보관해야 합니다.

GREEN은 부모가 같은 첫 시험을 동일한 가격 stub/고정값으로 실행하여 Link 이동 뒤정확/models 도착과 원래 네 가격/상태 assertions를 확인하는 것입니다. 실제 목적지 current/performance HTTP가 발생하는지 trace로 같이 대사합니다. API3시험의 회귀도같은 격리stage에서 확인해야 하며 첫 시험의 통과만으로원380 전체PASS를 주장하지 않습니다.

URL 도착 기다림 자체가 기존 navigation/test 상한을 넘으면 이동 실패로 남깁니다. URL은 도착했으나 table/Browser Alpha가 없거나값이 틀리면 자료·후보·표시 계약의 실패로 분리합니다. 어느 경우에도 timeout을 더 늘리거나 원래 가격 assertions를 바꾸어 통과시키지 않습니다. 후자의 실제 증거가 나온 경우에만 기존 원인 보고서에서 지목한 최소 후보 DTO/rows 경로를 추가 읽기 검토합니다. 현재는제품 patch를 확정할 근거가 없습니다.
