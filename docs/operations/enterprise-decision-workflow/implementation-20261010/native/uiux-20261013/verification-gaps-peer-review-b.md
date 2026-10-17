# 검증 공백 보강 교차 검토 B

2026-10-14 작성했습니다. `integration.spec.ts`와 `visual.spec.ts`를 보존 원문과 대조하고 관련 DTO·화면 소스를 읽었습니다. 시험·서버·빌드·formatter는 실행하지 않았습니다. 따라서 아래 판정은 소스 검토이며 실제 GREEN 판정이 아닙니다. `names.spec.ts`와 `uiux-next-server.ts`는 이 검토에서 제외했습니다.

## 원문과 검토 대상

`verification-gap-before-d6dea31a-4124-4e77-ad43-d51beacbfb65/manifest.json`의 원문 SHA-256과 실제 백업이 일치합니다.

| 파일 | 원문 SHA-256 | 검토한 현재 SHA-256 |
|---|---|---|
| test/e2e/uiux/integration.spec.ts | 6d6f6b9038cb50474185234eef68766f7f4f8b6a40fa569992d6c6bddfb4e455 | a535dce3caaddfaa1dd30d86ea8f58db4b5f39caff80d26cc22e687ca484588a |
| test/e2e/uiux/visual.spec.ts | fadfc65657d981bdb645d9409c36ee9e449753e966d051f02fe8e6a7787b40c9 | 4240385febe858ede9b883cd365097c53e3028a25ade7bcc4fbf0dd775d5b530 |

원문 대비 integration의 변경은 타입·금액 포맷 import, J01 네 참조 보강, J07 두 상세 보강입니다. visual은 J10 테마·입력 측정 보강과 UXA-048 시험 추가입니다. 기존 다른 시험, 숫자·권리 검사 및 timeout의 삭제·완화는 발견하지 않았습니다.

## 최소 수리 권고

1. **UXA-063 눌림 상태를 직접 확인해야 합니다.** `test/e2e/uiux/visual.spec.ts:233`에서 실제 mouse.down을 수행하지만, `:236`의 측정값은 해당 버튼이 `:active`인지 확인하지 않습니다. 다른 요소가 버튼 중심을 가리면 버튼에 입력이 전달되지 않아도 transform `none`과 reduced-motion `true`가 통과할 수 있습니다. 최소 보강은 같은 evaluate 결과에 `pressed: element.matches(':active')`를 추가하고 `pressed === true`를 먼저 확인하는 것입니다. `transitionDuration`과 `animationDuration`은 기록만 하므로 reduced-motion의 무모션 계약까지 주장하려면 CSS 계약에 맞는 모든 쉼표 구분 값이 `0s`인지 함께 확인합니다. 근거는 `src/presentation/styles/tokens.css:376`의 기본 active scale과 `:380`의 reduced-motion transform·transition·animation 제거입니다. 테마 전환 및 전환 후 초점 검사는 실제 키보드 Enter와 data-theme 비교를 사용하므로 해당 부분의 계약 오류는 발견하지 않았습니다.

2. **UXA-048 무쓰기 수집 범위를 모든 변경 메서드로 맞춥니다.** `test/e2e/uiux/visual.spec.ts:282`와 `:340`은 POST만 수집합니다. 뒤의 DB 행 수 불변 검사는 기존 행을 수정하는 PUT/PATCH를 놓칠 수 있습니다. 현재 저장 계약은 POST이므로 현재 저장 호출에 대한 검증은 유효하지만, 증거를 일반적인 ‘명령을 실행하지 않음’으로 읽을 때는 공백이 있습니다. 두 listener를 J07의 방식처럼 POST/PUT/PATCH/DELETE 수집으로 바꾸고 메서드와 경로를 기록하는 것이 최소 수리입니다. 기존 disabled·touch·키보드·행 수 불변 검사는 모두 유지합니다.

## 기준별 소스 판정

**UXA-019:** `integration.spec.ts:39`의 독립 고정 평가 GET이 caseRevisionId 기대값을 제공합니다. 저장 응답을 기대값으로 다시 사용하는 구조가 아닙니다. 평가 ID·조직·demo·문서 형식·고정 지문과 UUID 형식을 확인하고 `:65`에 caseRevisionId를 담습니다. POST 201 응답의 네 참조와 별도 GET 200/no-store 응답의 네 참조를 모두 비교합니다(`:77–113`). 동일 DB witness, 기존 미리보기·고정·재진입 검사는 보존됐습니다. 소스상 원래 공백이 해소됐습니다. 실제 Next+SQL 실행 성공은 부모의 후속 결과가 필요합니다.

**UXA-041:** `integration.spec.ts:248`은 page.goto 전에 실제 화면 GET 응답을 기다리며 안건·평가·dataMode·contractVersion을 제한합니다. 200/no-store, 서버 고정 개정·지문, receipt와 result의 projectionHash 일치를 확인합니다. 서로 다른 대안 ID와 이름 두 개를 확인하고 정확한 버튼·drawer 제목으로 각각 엽니다(`:289–314`). eligibility·costCoverage, 조건 state/reason, 필수 제약 status, 비용 status와 산정 금액·전체 title을 서버 DTO와 대조합니다. 기존 상세의 접힌 참조에 표시된 hash를 두 번 실제로 읽어 같은 서버 hash인지 확인합니다(`:352–370`). `decision-supply-chain-comparison.tsx:523–555`, `:669` 및 `cost-value-cell.tsx`의 현재 label·순서·data-status 계약과 일치합니다. unknown을 calculated 0으로 바꾸면 status 검사가 실패하며, knownPartial도 확인합니다. 원문에는 없던 강한 양성 검사가 추가됐고 기존 unknown/0 검사를 완화하지 않았습니다. 이 시험은 두 상세의 서버 projection 일치를 검증하며 화면 전체의 모든 숫자까지 검증했다고 확대 해석하지 않습니다.

**UXA-048:** 실제 disabled 버튼과 aria-describedby로 연결된 정확한 설명을 확인합니다. 키보드 Shift+Tab/Tab 이동 중 비활성 버튼을 건너뛰고 설명이 viewport 안에 있는지 확인합니다(`visual.spec.ts:293–327`). 별도 hasTouch/isMobile context에서 실제 touchscreen.tap을 수행하며 터치 장치·coarse pointer·390px과 설명의 viewport 위치를 확인합니다(`:332–372`). 이는 title/hover에 의존하지 않고 필요한 행동을 읽는 원 조건에 맞습니다. `screen-primitives.tsx:64–88`의 native disabled 및 인접 설명, `server-investment-panel.tsx:573`의 정확한 문구와 일치합니다. 무쓰기 범위는 위 권고 2를 적용하면 더 정확해집니다.

**UXA-063:** 실제 light/dark 전환, Enter 후 초점 유지, 네 대표 화면의 390/1536/2560px·overflow·캡처를 보강했습니다. 원문 viewport 조건을 그대로 보존하며 요청한 innerWidth도 직접 확인합니다. reduced-motion 입력 측정은 위 권고 1이 필요합니다. 이 시험만으로 새 패키지 미도입이나 전체 모션 정책을 증명하지는 않으며 해당 조건은 별도 소스·의존성 검토와 함께 판정해야 합니다.

## 실행 판정 경계

현재 두 가지 권고는 시험의 거짓 통과 가능성을 줄이는 소규모 보강입니다. 제품·engine·pin·권리·숫자·성능 기준을 바꾸거나 새 UI에 hash를 노출하는 수정은 제안하지 않습니다. 원문 보존, 소스 검토, 실제 GREEN은 각각 다른 증거입니다. 이 보고서를 실제 실행 통과나 전체 acceptance 완료의 근거로 사용하면 안 됩니다.

## 후속 반영 확인

2026-10-14 최종 bytes를 읽기 전용으로 다시 확인했습니다. `visual.spec.ts` SHA-256은 `f875cbb23a65bc141b83097445d75bf687af6ed8eb5550f585de3b56669aac76`입니다. `integration.spec.ts`는 위 검토 SHA-256과 같아 UXA-019/041 판정을 유지합니다.

- `visual.spec.ts:237`은 pointerdown 뒤 같은 대상의 `element.matches(':active')`를 측정하고 `:243`에서 true를 확인합니다. 누름이 다른 대상에 전달되어도 통과하던 공백이 소스상 해소됐습니다. transform `none`과 감소 설정 true 검사는 그대로 유지합니다.
- `visual.spec.ts:284`와 `:343`의 keyboard/touch listener는 POST/PUT/PATCH/DELETE 모두를 메서드·경로와 함께 수집합니다. 기존 행 수정 요청도 무쓰기 assertion에 포함됩니다. 기존 DB 행 수·disabled·입력·viewport 검사는 유지합니다.
- `visual.spec.ts:261`의 attachment `motionScope`는 실제 누름 transform과 감소 설정을 검증하고 전환 시간은 원값으로 기록한다는 범위를 명시합니다. 앞 절의 duration 0s 제안은 전체 무모션까지 주장할 때의 조건부 제안입니다. 현재 원 기준인 감소 설정에서의 누름 transform과 공통 행동에 전역 색 전환 0s를 새 요구로 추가하지 않습니다. 이 범위 설명으로 충분하며 duration assertion 추가를 요구하지 않습니다.

앞선 두 권고는 현재 소스에서 해결됐습니다. 추가 계약 오류나 기존 oracle 완화는 발견하지 않았습니다. 이번에도 시험·서버·빌드·formatter를 실행하지 않았으므로 실제 GREEN은 부모의 후속 실행 결과로 판정합니다.
