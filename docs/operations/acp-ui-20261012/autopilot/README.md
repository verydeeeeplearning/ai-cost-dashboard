# ACP Design Autopilot 후속 구현 기록

2026-10-12 기존 ACP 화면의 D02·D03과 공통 셸을 보완했습니다. 앞선 구현에는 Impeccable만 사용했고, 이번 후속 작업에서 Design Autopilot의 계획 고정·수정·비평·완성도·판단·최종 보고 절차를 적용했습니다. 이전 미사용 기록은 당시 이력입니다.

## 구현과 경계

실제 구현은 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`입니다. Desktop 원본과 Deloitte 참고 저장소는 수정하지 않았습니다. 기존 미커밋 작업·시험 자료와 고객 연결 보류를 유지했고 push·배포·운영 DB·외부 설정은 변경하지 않았습니다.

제어기 범위는 실제 presentation 모듈입니다. 전체 저장소의 기존 대용량 시험 자료와 환경 파일까지 스냅샷에 복사하지 않도록 제한했습니다. 브라우저는 전체 Next 앱의 격리 PGlite·actor/Clerk hook fixture입니다. 모듈 검사를 전체 Enterprise 완료나 실제 고객 인증으로 해석하지 않습니다.

- 비교 불가 안내에서 DTO 표시 순서의 첫 직접 비교 제한과 기존 사유를 읽고 해당 pointId의 G03 근거를 엽니다. 새 우선순위·평가·승인 명령은 없습니다.
- 비용·품질 그래프에 근거 보기 문구를 표시했습니다. 접근성 이름·값·분모·G03/G04 콜백은 유지했습니다.
- 판단 본문을 기존 16px 토큰으로 올리고 반복 문맥과 모바일 간격을 줄였습니다. 기간·시간대·통화·비용 기준·합성·미확인 의미는 남겼습니다.
- 개별 검토와 전사 투자·승인의 위치를 설명합니다. 연결 없는 탐색·disabled·권한 조건은 유지했습니다.
- 320px 근거 패널 닫기는 nowrap·shrink 0·높이 44px입니다. footer 설명은 기존 14px입니다.
- D03 현금 근거 표 앞에 기존 대안명을 h3로 표시했습니다. 초기·자본 지급 계산·계약·저장·명령은 유지했습니다.

원문과 SHA는 before-a, before-b, before-cash-heading에 있습니다. 최종 파일 목록은 source-final.json입니다.

## 검토와 최종 판정

GPT-6.1 Sol의 독립 A/B 평가에서 A 완료 뒤 B 결과를 통합했습니다. 서로의 결과와 이전 비평은 읽지 않았습니다. 같은 모델의 역할 분리이며 사용자 조사나 전문가 검증이 아닙니다. 점수는 26/40에서 30/40으로 개선됐고 완성도 게이트는 PASS(75%, P0 0건, P1 0건)입니다. 마지막 지급 대안명 수정은 별도 확인했으며 점수를 임의로 올리지 않았습니다. 대상 TSX detector는 한 번 실행해 0건입니다.

finish reviewer는 로딩·개발 overlay 캡처를 recapture로 돌려보냈습니다. 정상 캡처로 다시 검토한 뒤 지급 대안명을 요청했고, 새 PC·모바일 캡처에서 그 한 항목을 resolved/ship으로 확인했습니다. 전체 출고 판정은 아닙니다. documenter는 DESIGN.md·design.json을 보존하고 계승 검토를 기록했습니다.

별도 codex exec 판단 검토는 실제 실행했으나 CLI/계정이 gpt-6.1-sol을 지원하지 않아 exit 1입니다. 다른 모델로 조용히 바꾸지 않았습니다. 스킬의 대체 절차에 따라 단일 맥락 검토를 표시했고, 기존 동적 사업 사실별 data-confirm은 NOT_RUN입니다. 앱의 독립 작업은 요청한 모델을 사용했습니다.

**제어기 최종 결과는 BLOCKED(사용 보류)입니다.** 잠근 같은 평가 검토 이동·알림 조회의 expect-text 5초를 초과했습니다. 직접 확인에서는 동작이 완료됐으나 자동 실패를 PASS로 덮지 않았습니다. 개발 재컴파일·API 응답 시간이 관측되며 원인 확정과 개선은 남았습니다. D03 반복 미확인 지급 설명은 minor 후속 항목입니다.

실행 ID는 `20261012-083515-8db2`, 계획 hash는 `1461ac35cfac`입니다. 보고서는 제어기가 생성한 report.html입니다. 직접 링크를 포함한 운영 문서 작성도 기록 보호 hook에 차단되어 이 문서에는 실행 식별자를 기록합니다. 보고서 자체는 수정하지 않았으며 사용자 응답에서 직접 제공합니다. 전체 비평과 finish 판정은 모듈의 Impeccable critique/review 폴더에 있습니다.

## 검증 기록

| 확인 | 결과 |
| --- | --- |
| D02 | RED 1실패/10통과 후 GREEN 11/11, scoped lint·format·타입 통과입니다. acp-da-a-*입니다. |
| 셸·도구 | 3파일 32/32, scoped lint·format 통과입니다. 고객 탐색·권한 보존 회귀를 포함합니다. acp-da-b-*입니다. |
| 지급 대안명 | RED 1실패/4통과 후 GREEN 5/5, scoped lint·format 통과입니다. acp-da-cash-heading-*입니다. |
| 전체 lint | acp-da-final-lint exit 0입니다. 기존 경고 45건은 남습니다. |
| Webpack 빌드 | acp-da-final-webpack exit 0입니다. 마지막 대안명 1줄 추가 전 빌드입니다. 이후 변경은 단위·실제 Next·최종 타입으로 확인하며 같은 전체 빌드를 반복하지 않았습니다. |
| 서식 | 최초 acp-da-final-format은 Next가 추가한 tsconfig 서식으로 실패했습니다. 해당 두 실행의 include 4개만 제거한 뒤 최종 확인합니다. |
| 최종 audit | 넘침·잘림·글자 크기·터치·이름·대비·console·초점·일관성·한국어 줄바꿈·axe와 비교 근거/테마는 PASS입니다. reduced-motion 해당 없음, 핵심2 과업은 FAIL입니다. acp-da-audit-final-source입니다. |
| 브라우저 | 실제 G03 근거·같은 평가 D03 이동·지급 대안명·320px 닫기를 확인했습니다. 저장·승인·지급 명령은 실행하지 않았습니다. |

이번 관련 단위 시험은 48건입니다. 앞선 212파일/1,668건 회귀와 계층·정적·DB·보안 명령은 이전 ACP 기록이며 이번 변경 후 전체 재실행으로 표시하지 않습니다. 전체 Enterprise E2E·플랫폼·고객 검증 완료도 아닙니다. 원문·결과는 기존 native 폴더의 각 prefix입니다.

준비 실패도 보존했습니다. 20261012-075453-f780은 fingerprint 없는 D03 URL로 검사 오류, 20261012-083047-5be5는 Windows 기본 인코딩으로 계획 갱신 실패 후 시작되어 BLOCKED입니다. 잠근 계획을 바꾸거나 증거를 삭제하지 않았습니다. 실제 링크의 fingerprint와 UTF-8을 확인한 현재 실행을 사용했습니다.

## 경계 자료와 종료

break-ui는 제품에 포함하지 않은 개발 전용 harness입니다. baseline/after SHA를 분리·보존했습니다. Worst/Empty/One/1,000 rows에서 긴 이름·큰 양수·0·음수·부분 금액·미확인 품질과 가로 넘침을 확인했습니다. Loading/Error/Restricted는 알림 상태·busy 경계이며 D02 서버 장애를 주입한 시험이 아닙니다. text=200은 root-font 확대이며 px 고정 글꼴이나 실제 200% zoom 검증이 아닙니다. RTL도 확인했습니다.

부모 CUA와 B의 IAB 실패 후 Playwright fallback을 구분합니다. read-only 제약으로 detector overlay는 주입하지 않았습니다. 로딩·개발 overlay·잘못된 viewport 최초 캡처는 완료 증거로 사용하지 않았습니다. 정상 확인은 desktop.settled.png, mobile.settled.viewport.png, drawer-320.png, cash-heading-desktop.png, cash-heading-mobile.png입니다. break-boundary-metrics.json과 함께 모듈 Impeccable review 폴더에 보존합니다.

24GiB 승인 상한을 유지하고 새 시험·운영 자료를 측정에 포함했습니다. 기존 자료는 삭제하지 않았습니다. Next 3198(PID 93848)은 소유 확인 후 fixture stop으로 종료했고 guard exit 0입니다. 3202(PID 88168)는 종료 확인 시 이미 listener/process가 없었습니다. 기존 3192/3193에는 중지 명령을 실행하지 않았습니다. 임시 탭·viewport override를 정리하고 두 실행의 자동 tsconfig include 4개만 제거했습니다.

next-witness-final-before-stop.json의 전후 건수는 같습니다: audits 13, evaluations 1, decisions 0, tca 1, ledgers 1, evidence 1입니다. 읽기 검증을 새 선택·승인·지급·실현 성과로 기록하지 않습니다.

다음 우선 작업은 핵심2 응답 시간 원인 분리와 자동 검사 정상화, 사업 사실 확인 표식 범위 정리, D03 반복 설명 보완입니다. 기존 전체 Enterprise 검증의 남은 작업은 이전 인수인계를 유지합니다.

최종 타입 검사에서 지급 대안명 시험의 지원하지 않는 Testing Library exact 옵션을 확인해 제거했습니다. GREEN 5/5·scoped lint·Prettier는 통과했습니다. 제품 소스는 변경하지 않았고 그 시험 파일의 최종 SHA만 갱신했습니다. 해당 실패와 서식 재확인 실행도 보존합니다.

## 최종 도구 확인

acp-da-final-type-after-test-fix는 exit 0(68.48초), acp-da-final-format-after-test-fix는 exit 0(63.05초)입니다. 최종 타입·전체 lint·서식과 관련 48건 단위 시험이 통과했습니다. 앞선 타입·서식 실패를 보존하고 정상 재실행과 구분했습니다. 제품 소스는 마지막 D03 대안명 이후 변경되지 않았습니다.

저장량 확인은 22,906,773,384 bytes(약 21.33GiB), 상한 25,769,803,776 bytes(24GiB)입니다. 기본 예약 369,098,752 bytes를 포함해도 상한 안입니다. 기존 자료 삭제와 상한 변경은 없습니다. 제어기 BLOCKED 판정·핵심2 실패·사업 사실 표식 NOT_RUN은 이 도구 결과로 바꾸지 않았습니다.
