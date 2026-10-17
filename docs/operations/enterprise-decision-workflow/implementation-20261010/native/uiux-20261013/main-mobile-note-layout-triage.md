# Main 모바일 실험 설명의 경계 실패 조사

지정된 보고서만 작성한 읽기 조사입니다. 제품·시험·CSS를 수정하거나 서버·시험·빌드를 실행하지 않았습니다. 전체 기존 실패를 자동 수리하거나 성능 최적화를 재개하는 제안이 아닙니다.

## 실제 관찰과 기존 실패의 구분

현재 격리 Main E2E는252개 중251통과·1실패이며 실패는 `test/e2e/layout.spec.ts:1395`의390×844 실험4개입니다. 모델 구성·컨텍스트·약정·GPU 설정 후 효과 차트의6행,눈금 비겹침,SVG 경계,root scrollWidth까지 확인한 뒤 마지막 설명문 bounding box 비교에서 실패했습니다. 설명문의 오른쪽 경계는375.109375이고 문서 폭 기준은375입니다. 초과량은0.109375 CSS px입니다. 실제 지표는 viewport390 전체를 기준으로 한 비교가 아니라 문서 client 폭375와의 비교입니다.

`main-layout-baseline-comparison.json`은 이전 `9dff610b-30d1-41a9-a0f1-1f75df77e66d`의 동일 제목·동일 Expected375/Received375.109375 실패를 원본 report 해시와 함께 보존합니다. 최신 실패를 이번 UIX의 새 회귀라고 분류할 증거는 없습니다. 반대로 두 실행의 제목·오류 값이 같다는 사실만으로 전체 소스가 동일하거나 이번 변경의 모든 Main 영향이 없다고 증명하지도 않습니다. 이1건은 **기존 실패가 현재도 재현된 상태**로 유지해야 합니다.

이번 실패 trace는 `output/token-supply-chain-final-quality-20261013/native/fixture-suites-6f36b3b6-00bc-4dd5-be37-69f022da6ff4/main/browser/layout-비용-절감-실험-화면-배치-390×-25cae--차트와-업무별-표-설명이-화면-폭을-넘지-않는다-chromium/trace.zip`입니다. 읽은 trace의 expect@51과 error는1443행의 같은 수치를 기록합니다. 별도 실행이나 HTML 재현으로 새 수치를 만들지 않았습니다. trace에서 설명문·부모들의 computed 폭을 직접 얻지는 못했으므로 실제 원인을 픽셀 계산까지 확정하지 않습니다.

## 해당 컴포넌트와 CSS

Graft `graft_file_api`로 `experiment-workload-table.tsx` API/범위(L22~128)를 확인한 뒤 소스를 읽었습니다. 설명문은 이 컴포넌트의 마지막 `<p className={styles.note}>{copy.note}</p>`입니다. 금액과 표는 별도 ScrollRegion 안에 있고 설명문은 그 밖의 형제입니다. 문구는 `copy.ts:2049`의 기간 누적·공유비용 배부 설명이며 지우거나 숫자로 대체할 대상이 아닙니다.

`experiment-workload-table.module.css`의 `.wrap`은 grid-template-columns:minmax(0,1fr),min-width:0입니다. `.scroll`은 min-width:0,overflow-x:auto입니다. `.note`는 min-width:0,max-width:100%,overflow-wrap:anywhere,margin:0입니다. 따라서 단순히 기존 줄바꿈 규칙이 없다는 진단은 틀립니다. 표가 가로로 스크롤하는 것은 시험이 허용하는 동작이며 설명문이 표의 intrinsic 폭을 따라가면 안 됩니다.

부모는 `experiments-screen.tsx`의 effects section입니다. `experiments-screen.module.css`의 `.settings,.effects`는 display:grid,min-width:0이지만 단일 열의 grid-template-columns는 명시하지 않아 implicit auto track을 사용합니다. board 자체는 minmax(0,1fr)이며1040px 이상 container에서2열로 바뀝니다. AppShell main은 모바일에서 padding0입니다. 이 구조에서 **부모 implicit grid track의 intrinsic/min-content 폭과 분수 CSS px 배치**가 설명문 폭을 아주 조금 확장하는 후보입니다. 현재 자료만으로 해당 후보를 원인 확정으로 부르지 않습니다. scrollWidth는 정수이고 bounding box는 분수이므로 root scrollWidth=375를 통과해도 실제 설명문 right가375.109375일 수 있습니다.

## 최소 CSS 수리 후보와 확인 순서

가장 작은 첫 후보는 `experiments-screen.module.css`에서 효과 section에만 다음을 적용하는 것입니다. 지금은 제안이며 적용하지 않았습니다.

```css
.effects {
  grid-template-columns: minmax(0, 1fr);
}
```

이는 기존 단일 열 grid의 기본 auto track을 명시적인0 최소값의 단일 열로 바꾸는 후보입니다. 표의 ScrollRegion,설명 원문,원값,색·테마·sticky desktop 동작을 제거하지 않습니다. 다만 폭 배치를 바꾸므로 효과 차트와 업무 표의 desktop container2열·가로 스크롤도 확인해야 합니다. 이 선언 하나가 실제375.109375 실패를 고친다고 보장할 수는 없습니다.

사용자가 이1건 수리를 승인한 경우, 실제 같은4실험·390×844에서 note와 `.wrap`,effects,board,main,root의 rect.left/right/width 및 grid-template-columns·padding·border·box-sizing·scrollWidth/clientWidth를 한 번에 측정하면 어느 부모에서0.109375가 시작되는지 좁힐 수 있습니다. 부모 경계가 이미375.109375이면 note 자체만 width100%로 바꾸어도 원인이 남을 수 있습니다. 이 측정은 원인을 확인하는 제한된 화면 검사이며 성능 반복 측정이 아닙니다.

note 자체가 부모보다 커질 때에만 `.note { inline-size:100%; box-sizing:border-box; }` 같은 후속 후보를 검토합니다. 현재 max-width100%·margin0이 있으므로 이 선언을 근거 없이 쌓는 방식은 권하지 않습니다. 부모 rect 없이 숫자를 맞추는 고정375px·calc 미세감산도 제안하지 않습니다.

허용오차 확대,overflow:hidden,원문 삭제/축약,금액 원값 제거로 통과시키는 방법은 제외합니다. 같은 기존 assertion을 유지하고 수리 뒤 실제 경계를 확인해야 합니다. 아직 source가 동결되어 있고 부모의19stage 검증이 진행 중이므로 본 조사에서 수정·검증을 시작하지 않았습니다. 최종 품질 기록은251/252를 전체PASS로 바꾸지 않고 기존 실패1건의 범위와 별도 수리 승인 여부를 남겨야 합니다.

## 추가: demo 후속 패널의 실제200% 시험 시간 초과

올바른 demo stage report는18개 중17통과·1실패입니다. 실패는 `test/e2e/enterprise-ui/followup.spec.ts:229`의 ‘후속 패널의 실제 Chrome 200%·Tab/ShiftTab·모바일 폭·초점 복귀’이며 전체 시험240000ms 시간 초과입니다. 같은 stage의 screens.spec.ts 실제200% 시험은 통과했습니다. 따라서 Chrome 전체가 불가능하다는 진단은 근거가 없습니다.

실패 trace는 같은 fixture-suites 실행의 `demo/browser/enterprise-ui-followup-후속--8a427-0-·Tab-ShiftTab·모바일-폭·초점-복귀-chromium/trace.zip`입니다. 이 trace의 마지막 완료 지점을 직접 읽었습니다.

- 실제 `chrome://settings/appearance`의200%를 설정한 뒤 계약·운영·경제성 route를 방문했습니다.
- 경제성 route의 `call@423`은 devicePixelRatio=2이고 `call@425`는 문서 폭 내 재배치 true를 반환했습니다.
- `call@427`의 운영 route `http://127.0.0.1:3302/enterprise/demo/services/support/operations` 이동은 완료됐습니다.
- 마지막 `call@429`는 `getByRole('button', {name:'수요 정책',exact:true})` 클릭을 기다리며 끝나지 않았습니다. 이것이 이후240000ms timeout 이전의 미완료 await입니다. 원문 응답·헤더·비밀 값을 출력하지 않았습니다.

실패 snapshot의 실제 accessible tree는 tablist ‘업무 운영’ 안에 tab ‘업무 단계’·‘수요 정책’·‘재투입 계획’을 보여 줍니다. `operations-screen.tsx`도 PlatformTabs를 사용하며 그 두 컨트롤의 role은 tab입니다. 같은 followup.spec.ts의 앞선 수요·재투입 시험은 이미 getByRole('tab')를 사용합니다. 즉200% 시험에만 남은 button locator가 실제 UI 계약과 어긋납니다. 이 지점의 실패는 **제품이 컨트롤을 제공하지 않아서가 아니라 시험의 의미 role 선택이 오래된 상태**로 좁힐 수 있습니다.

최소 시험 수리 제안은 이 루프의 locator만 기존 실제 계약에 맞추는 것입니다. 지금은 제안이며 적용하지 않았습니다.

```ts
await page.getByRole('tablist', { name: '업무 운영', exact: true })
  .getByRole('tab', { name: tab, exact: true }).click()
```

button을 가리도록 제품 ARIA를 되돌리거나 timeout을 늘리지 않습니다. 정확한 이름과 실제 tablist 범위를 유지하므로 assertion을 완화하는 방법도 아닙니다. source의 수요/재투입 loop 이후 경제성 기술 tab·Tab/ShiftTab·마지막 screenshot·ctx.close에는 아직 도달하지 못했으므로 이 후속 부분의 통과를 추정하지 않습니다. 다음 실행은 이 선택 계약 수정 후 기존 모든 재배치·DPR·기술 표·키보드 assertions를 그대로 확인해야 합니다.

이 수리에는 제품·엔진·fixture 데이터·가격·성능 변경이 필요하지 않습니다. 다만 직접 생성한 persistent context는 정상 경로의 끝에 ctx.close만 있어 실패 시 명시 종료가 끝까지 실행되지 않습니다. 이는 실행 소유자/종료 guard의 별도 확인 사항이며 현재 부모의 process 정리 결과를 이 읽기 조사에서 대신 인증하지 않습니다. 현재 source 동결과 부모 실행 관리 원칙을 유지했고 시험·서버를 새로 실행하지 않았습니다.
