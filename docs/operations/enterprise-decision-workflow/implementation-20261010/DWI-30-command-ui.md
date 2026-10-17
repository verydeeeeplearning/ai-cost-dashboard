# DWI-30 투자 선택·한도 승인·예산 배정 화면

2026-10-11 구현 기록입니다. 고정 투자 평가를 명시적으로 고른 뒤 서버의 현재 권한·선택 기록·승인 기록·프로젝트 예산 후보를 읽고 저장 명령을 실행합니다. 합성 자료의 저장이며 실제 송금·구매·계약은 실행하지 않습니다.

## 화면과 API 계약

`DecisionInvestmentCommands`는 `api`, `scope`, `identityKey`, `portfolioId`, 고정 `evaluation.id/fingerprint`, `onDenied`, 선택적인 `onSaved`를 받습니다. D03 부모 화면이 읽기 허용된 관련 투자 후보에서 명시적으로 고른 평가를 전달합니다. 이 컴포넌트는 자체 `ScreenPanel`을 사용하므로 부모의 선택 패널과 형제로 배치합니다.

새 `InvestmentCommandOptionsApiClient`는 `views/portfolios/:portfolioId/command-options`에 mode·평가 ID·fingerprint를 전달합니다. 서버 `InvestmentCommandOptions`의 scope·고정 평가·현재 기록·금액 문자열·후보 ID를 검사합니다. 후보 조회가 선택·승인·예산 기록을 만들지는 않습니다.

저장은 기존 `EnterpriseInvestmentApiClient.select`와 `EnterpriseInvestmentWorkflowsApiClient.authorize/budget/readBaselineMapping`을 재사용합니다. 투자 선택, 한도 승인, 배정 예약, 프로젝트 승인 예산 연결, 배정 해제는 각각 별도 명령입니다. 실제 확정 버튼에 공통 `ConfirmDialog`를 사용하고 한도·기준·프로젝트 배정액을 보여 줍니다. 저장 뒤 같은 고정 평가의 options를 다시 조회해 저장 ID를 대사한 뒤 `onSaved`를 호출합니다.

## 금액과 승인 후보

사용자가 입력하는 금액은 의사결정 승인 한도 하나입니다. 선택한 기준의 고정 평가 비용은 읽기 전용으로 보여 주며 다시 입력하거나 합산하지 않습니다. 프로젝트 배정액은 서버 후보의 정밀 금액을 그대로 전송합니다. 프로젝트·승인 baseline·기간 매핑·기존 배정은 읽기 허용된 후보에서 고르며 UUID를 입력하지 않습니다. 신규 배정 ID는 사용자 예약 동작에서 생성합니다.

한도와 서버 금액은 문자열을 유지합니다. 테스트에서는 안전한 정수 범위를 넘는 `9007199254740994.2500` 승인 입력과 `9007199254740993.25` 배정액을 확인했습니다. 서버가 한도의 소수점 끝 0을 정규화해도 문자열로 같은 금액인지 비교하며 JavaScript `Number`로 바꾸지 않습니다. 예약·연결은 승인과 후보의 통화·기간·예산 기준이 일치해야 합니다. 남은 한도와 배정 사용액은 서버 summary를 표시합니다. 매핑이 없는 후보는 자동으로 생성하지 않습니다.

배정 해제는 서버 `actions.release`에 독립적으로 연결합니다. 선택 평가나 현재 포트폴리오 개정이 바뀌어도 서버가 현재 승인·원천 권리·활성 배정을 확인해 허용하면 기존 배정을 해제할 수 있습니다. 해제 결과는 선택 평가 대신 그 현재 승인의 고정 포트폴리오 개정·승인 ID·allocation/link ID·원래 금액·released 상태를 대사합니다. 예약·연결에는 같은 평가·현재 승인 조건을 계속 적용합니다.

## 오류와 자료 보존

- 409는 사유·한도·조건·후보 초안을 유지하고 저장을 막습니다. 사용자가 현재 승인·배정을 명시적으로 다시 조회한 뒤 새 head로 검토하고 저장합니다.
- POST 500이나 응답을 받지 못한 경우는 원래 본문·멱등 키를 유지합니다. 입력을 잠그고 같은 요청으로 결과를 확인합니다.
- GET 실패, 401·403·404, 다른 조직·mode·평가·fingerprint·저장 문맥은 자식 자료와 초안을 지운 뒤 `onDenied`로 부모의 비공개 자료 삭제를 요청합니다. 저장 뒤 재조회 실패도 GET 실패로 처리합니다.
- identity·scope·portfolio·평가·fingerprint가 바뀌면 컴포넌트 상태를 분리합니다. 요청 취소 신호와 생존·요청 식별 검사를 사용해 늦은 응답이 새 화면을 채우지 않게 합니다.

## 검증

| 명령 기록 | 결과 |
| --- | --- |
| `dwi30-command-ui-red` | 시험을 먼저 작성한 뒤 아직 없는 컴포넌트 import 실패를 확인했습니다. |
| `dwi30-command-ui-final-unit` | UI 6건·API client 3건, 총 9건 통과입니다. 선택→승인→예약→연결→해제, 동일 평가 재조회, 정밀 금액, 409 초안, 500 동일 본문·키, 저장 뒤 GET 실패, identity 전환·늦은 응답, 잘못된 fingerprint·조직·number 금액을 확인했습니다. |
| `dwi30-command-ui-final-lint` | 담당 신규 UI·API client·시험 파일 ESLint 통과입니다. |
| `dwi30-command-ui-final-type` | 전체 `pnpm typecheck`가 exit 0, 28.58초에 통과했습니다. |
| `dwi30-command-ui-release-regression` | 서버 release 계약 보완 후 UI 7건·client 3건, 총 10건이 통과했습니다. 선택 평가와 현재 승인이 다른 상태의 기존 배정 해제를 추가로 확인했습니다. |

초기 type 검사에서 예산 API의 `{ link, summary, ... }` 응답 형태와 nullable baseline 검사를 바로잡았습니다. 초기 lint의 render 중 ref 접근도 state 기반 버튼 가용성으로 수정했습니다. 실패 로그를 보존합니다. 기존 execution 코드·DDL·원장은 변경하지 않았습니다.

위 UI 시험은 jsdom과 합성 응답을 사용했습니다. 서버 options의 실제 SQL·HTTP 검증은 서버 담당의 기록을 따르며, 실제 Next·인증·브라우저 시연과 전체 Quality Gate는 통합 담당이 별도로 기록합니다. 이 문서만으로 실제 고객 연결이나 운영 반영을 완료했다고 표시하지 않습니다.
