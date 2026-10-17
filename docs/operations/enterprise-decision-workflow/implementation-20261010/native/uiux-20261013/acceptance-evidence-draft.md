# UI/UX 78개 수용 기준 증거 대사 초안

이 문서는 2026-10-14 읽기 조사에 따른 **상태 제안**입니다. acceptance.json·task 원장·제품·시험을 수정하지 않았고 추가 실행도 하지 않았습니다. `verified_local` 제안은 연결한 **해당 실행·소스 시점과 확인한 조건에 한정**합니다. 최신 수정으로 대상 해시가 바뀌었으면 해당 제안을 다시 검증해야 합니다. `pending`은 부분 증거·source-only·FAIL·미실행 중 하나이며 완료로 바꾸지 않습니다. 시험 건수는 수용 기준 개수가 아닙니다.

## 먼저 보완할 증거

1. CR-01 HIGH와 CR-04의 권리 회수·복수 후보 동시 초기화: UXA-017/018/020/036/051/054. 기존 서버 권리 검사 통과와 DOM 1396 통과가 이 UI 문제를 면제하지 않습니다. 조직 read 회수 뒤 모든 후보의 이름·cursor·참조를 가리고 제한 값이 payload와 상세에 남지 않는지 재검증해야 합니다.
2. CR-02/03·ARCH-W01: UXA-047/049/050/053. 투자 응답 유실 뒤 동일 키·본문 재확인, 422 수정 후 같은 대상·CAS로 저장, 409 최신 재조회와 허용 초안 보존, 형식/권한/네트워크 오류 구분을 수리 후 실제 UI/HTTP/SQL로 확인해야 합니다.
3. J01·J04: UXA-019/023/024/052/067. 첫 Next 실패를 cold compile과 fixture 주소 문제로 설명할 수 있어도 통과가 되지는 않습니다. 최신 주소 fix와 준비 조건으로 실제 저장·고정·재조회, X01 ID/지문·고정 이름을 재검증해야 합니다.
4. J03·J08·J09·J10과 UXA-055~063/068: 전체 화면 행렬·실제 200%·긴 이름·근접/동일 좌표·표 선택·키보드·reduced-motion·인쇄·고객 합성 경계를 확인해야 합니다. 첫 J05/J06의 390px 마우스 계약 링크 확인을 11개 목적지 전체 키보드 확인으로 확대하지 않습니다.
5. UXA-070/072/073: 새 독립 디자인 평가와 최종 DA 판정, 최신 type04 수리 재검증 및 공통 품질 명령이 남았습니다. 코드 검토 REQUEST CHANGES(HIGH1/MED3)는 별도로 해결·재검토해야 합니다.

## 증거 기호와 시점

모든 EVID 상대 링크는 이 문서와 같은 폴더를 기준으로 합니다.

| 기호 | 실제 근거 | 해석 범위 |
| --- | --- | --- |
| B | [baseline.json](baseline.json), [PROGRESS.md](PROGRESS.md) | 기준선 390개 원문·dirty 1134개와 기존 실패 분리입니다. |
| G | [48GiB 승인](storage-cap-48gib-approval.json), 각 run start/result의 full-root receipt | 40GiB 실패 후 승인 전 실행을 시작하지 않았으며 승인 뒤 상한은 48GiB입니다. |
| D | [PROGRESS.md](PROGRESS.md)의 DA `20261013-140423-e6be`·검사 계획 `7a6610567172` | 구현 전 고정 증거이며 최종 디자인 통과가 아닙니다. |
| A | [green-api-02.log](run-c5f7c229-2f94-461c-946f-f5c70832f5d4/green-api-02.log) | API·SQL·client 45시험입니다. demo/customer는 합성 fixture입니다. |
| X | [green-portfolio-display-01.log](run-1d8110c8-eb63-4019-b8f7-e118b1f5b034/green-portfolio-display-01.log) | portfolio 10시험과 nav guard 4시험이 합쳐 총14시험입니다. 14개 portfolio 시험으로 세지 않습니다. |
| U | [DOM 회귀](run-b1beb3a7-5ce2-466c-aec6-6efe26b1b883/dom-regression-uiux-01.log), [green-ui-01](run-1ace5596-dd9b-4e66-af36-130a03d30590/green-ui-01.log), [green-d02-01](run-c8cf8d30-15d4-4aa5-bde3-cba13fc06cfc/green-d02-01.log) | DOM 181파일1396시험은 후속 cleanup·review 수리 전 시점입니다. 최신 전체 통과가 아닙니다. |
| C | [cleanup-report.md](cleanup-report.md), [정리 후17시험](run-f97faf96-e013-46c5-b869-b2e826faed23/post-cleanup-uiux-01.log) | 평가 변경·선택 해제의 이름/권리 표지 초기화 관련4파일만 통과했습니다. CR-01/04 전체 면제가 아닙니다. |
| E | [오류 GREEN](run-06aa0764-e5e8-414f-9077-7ee59993e10f/green-command-error-01.log), [사유 caller 분류](action-reason-caller-review.md) | hook/view와 사유의 부분 증거이며 투자 실제 복구 행동 전체 검증이 아닙니다. |
| J | [첫 Next log](run-59873345-37b9-4231-bc65-ff57b48bbfa6/browser-integration-01.log), [실행 결과](run-59873345-37b9-4231-bc65-ff57b48bbfa6/browser-integration-01-result.json) | 정확5시험: J02/J07/J05J06의3PASS, J01/J04의2FAIL입니다. 실행 뒤 추가한 여섯 번째 키보드 시험은 미실행입니다. 원본 상세는 `output/playwright/59873345-37b9-4231-bc65-ff57b48bbfa6/uiux/results.json`의 specs/results입니다. |
| N | [서버 결과](run-4eac4acc-0db9-4751-9161-f1b6452a0fd8/serve-uiux-result.json), [서버 log](run-4eac4acc-0db9-4751-9161-f1b6452a0fd8/serve-uiux.log) | 부모가 대사한 exit0·DB close1·설정 exact restore를 포함한 소유 종료 기록입니다. 후속 서버 종료는 별도 증거가 필요합니다. |
| R | [code-review.md](code-review.md), [architecture-review.md](architecture-review.md), [review-remediation.md](review-remediation.md) | HIGH1/MED3·ARCH-W01은 수리/재검증 중입니다. ARCH-W02는 비용 가설이며 성능 재최적화나 구조 BLOCK이 아닙니다. |
| Q | [type03](run-96875ed4-2caf-430d-b9bf-d646ef97753c/type-uiux-03.log), [type04 FAIL](run-aac11c6e-8742-4c81-b1a0-e247b1aa4735/type-uiux-04.log), [cleanup-report](cleanup-report.md) | type03/lint02/arch02/db01/audit prod의 과거PASS와 최신type04 FAIL을 구분합니다. 부모의 v1/v2 fixture guard 수리 뒤 재검증 전입니다. |
| I | [verification-index.json](verification-index.json), 각 run의 log/start/result | 읽은 index는 과거24실행만 포함합니다. 최신 실행의 실제 원문은 별도 run 경로에도 있습니다. |
| P | [PROGRESS.md](PROGRESS.md), [현재 계획](../../../../../plans/PLAN_uiux-diagnostic-improvements.md), 부모의 현재 제한 통지 | 기존336/41/3·성능중단·RAG한계·실제 고객/운영/push 보류는 별개입니다. |
| S/AR | [화면 설계](../../../../../plans/uiux-diagnostic-improvements/02-screen-and-interaction-spec.md), [작업 카드](../../../../../plans/uiux-diagnostic-improvements/04-task-cards.md), [architecture-review](architecture-review.md), 이번 소유별 notes | 소스/설계/읽기 검토입니다. 시각·브라우저·a11y 실증을 대신하지 않습니다. |

첫 Next J05/J06에서 확인한 범위는 390px의 링크11개 개수, 계약 목적지 마우스 클릭, dirty 취소의 입력·URL·초점, 명시적 폐기와 추가 쓰기 없음입니다. native ArrowDown/Space/Enter/Escape, 모든 목적지, 320px는 아직 pending입니다. 현재 test source에 존재한다는 이유만으로 과거 실행 결과에 포함하지 않았습니다.

## 기준별 제안

`verified_local` 행도 연결된 실행 시점의 제한된 판정입니다. 증거가 낡았거나 latest source hash를 연결하지 못하면 공식 원장에서는 pending으로 유지해야 합니다.

| 기준 | 작업 | 제목 | 제안 상태 | 근거 | 확인 범위·남은 검증 |
| --- | --- | --- | --- | --- | --- |
| UXA-001 | UXP-01 | 기준선 보존 | verified_local | B | 기준선 390개 원문·dirty 1134개를 보존했습니다. 후속 변경도 before 해시로 대사합니다. |
| UXA-002 | UXP-01 | 화면 구분 | verified_local | B/S | S와 현대 D02/X01의 route·계약 범위를 문서와 소스로 구분했습니다. |
| UXA-003 | UXP-01 | 기존 실패 보존 | verified_local | B/P | 기존 336/41/3과 성능·RAG 제한을 이번 UI 결과와 분리했습니다. |
| UXA-004 | UXP-02 | 상한 준수 | verified_local | G | 40GiB 예약 실패 시 중단했고 명시적 48GiB 승인 뒤 guard receipt가 있습니다. |
| UXA-005 | UXP-02 | 소유 실행 | verified_local | N | 자기 run의 종료 증거가 있습니다. 후속 실행도 PID·DB 소유를 별도로 확인해야 합니다. |
| UXA-006 | UXP-02 | 고정 검사 범위 | verified_local | D | 새 DA 실행과 검사 계획 해시를 고정했고 과거 BLOCKED 결과를 바꾸지 않았습니다. |
| UXA-007 | UXP-03 | 세 형식 계약 | verified_local | A | 세 format의 전용 reader와 version 거절·ID/지문·고정 개정 계약을 확인했습니다. |
| UXA-008 | UXP-03 | scope cursor | verified_local | A | scope/version/sort cursor와 중복 query를 거절한 실제 반례가 있습니다. |
| UXA-009 | UXP-03 | 읽기만 확장 | verified_local | S/AR | 표시 projection은 document 밖에 있으며 새 migration·엔진 변경을 요구하지 않았습니다. |
| UXA-010 | UXP-04 | 페이지 완전성 | verified_local | A/J | SQL 동률 25개를 20+5로 읽고 Next에서 같은 순서를 확인했습니다. |
| UXA-011 | UXP-04 | 과거 이름 | verified_local | A/X | 과거 고정 개정 이름을 읽고 현재 head 이름으로 대체하지 않는 회귀가 있습니다. |
| UXA-012 | UXP-04 | 파생 권리 | verified_local | A | 서버의 두 snapshot 권리 거절 시험은 통과했습니다. UI CR-01과 구분합니다. |
| UXA-013 | UXP-05 | HTTP 입력과 자료 모드 | verified_local | A | demo/customer 합성 scope와 불일치·잘못된 query 반례가 있습니다. 실제 고객 연결이 아닙니다. |
| UXA-014 | UXP-05 | GET 무쓰기 | verified_local | A | GET 전후 사건과 지문 불변을 확인한 증거가 있습니다. |
| UXA-015 | UXP-05 | client 취소와 Next 연결 | pending | A/J | client 취소 증거와 실제 GET의 일부 연결이 있습니다. 실제 Next no-store 응답 증거는 더 필요합니다. |
| UXA-016 | UXP-06 | 종속 선택 | pending | U/C | 일반 선택 변경·해제 초기화는 통과했습니다. 최신 수리 뒤 종속 선택 회귀가 필요합니다. |
| UXA-017 | UXP-06 | 늦은 응답 | pending | U/C/R | race 단위 증거가 있지만 CR-01/04 수리 뒤 공유 scope와 동시 실패를 재확인해야 합니다. |
| UXA-018 | UXP-06 | 목록 상태 | pending | U/R | 빈/부분 목록과 목록 밖 선택의 부분 증거가 있습니다. ARCH-W01 오류 구분 수리 재검증이 필요합니다. |
| UXA-019 | UXP-07 | 복사 없는 구성 | pending | J | J01의 실제 저장·고정·SQL 참조 재조회는 cold compile 시간 제한으로 실패했습니다. 재실행이 필요합니다. |
| UXA-020 | UXP-07 | 불완전 후보 | pending | U/C/R | 가짜 참조와 의존 거절의 단위 증거가 있습니다. CR-04 뒤 복수 후보 payload 반례를 재검증해야 합니다. |
| UXA-021 | UXP-07 | 현재와 과거 분리 | pending | U/R | preview/dialog 무효화의 부분 증거가 있습니다. 이름·후보·시각 3변경과 늦은 응답·자원 불일치를 모두 대사해야 합니다. |
| UXA-022 | UXP-08 | 고정 이름 표시 | verified_local | X | 고정 이름·기간·저장 시각·안정적 구분을 표시한 회귀가 있습니다. |
| UXA-023 | UXP-08 | 선택 보존 | pending | X/J | ID/지문 단위 증거가 있으나 J04는 fixture 주소 누락으로 실패했습니다. 소스 수정 뒤 Next 재검증 전입니다. |
| UXA-024 | UXP-08 | 문서 불변 | pending | X/A | 문서·권리 회귀의 부분 증거입니다. 세 형식과 최신 소스의 고정 hash 대사가 필요합니다. |
| UXA-025 | UXP-09 | 두 번 이동 | pending | J | 390px에서 11개 링크와 계약 목적지 클릭만 확인했습니다. 320px와 모든 목적지의 두 번 이동은 미실행입니다. |
| UXA-026 | UXP-09 | 키보드 확정 | pending | U/J | nav guard 단위의 취소 초점 증거입니다. native ArrowDown/Space/Enter/Escape 브라우저는 미실행입니다. |
| UXA-027 | UXP-09 | 문맥 유지 | pending | U/J | typed query 단위 증거만 있습니다. 실제 Next에서 모든 허용 문맥과 무관한 query 배제를 대사해야 합니다. |
| UXA-028 | UXP-10 | 이동 취소 | pending | U/J | 첫 브라우저의 URL·이름·초점 취소를 확인했습니다. 후보와 업무 설정 전체 보존 fixture도 필요합니다. |
| UXA-029 | UXP-10 | 명시적 폐기 | pending | U/J | 명시적 폐기와 추가 POST 없음은 부분 확인했습니다. 과거 고정 기록의 hash 대사를 보완해야 합니다. |
| UXA-030 | UXP-10 | 보존 범위 명시 | pending | S/J | dirty 보호의 제한 범위를 문서화했습니다. 저장 참조 복원과 모든 이동의 자동 복원 미주장을 최종 인수인계에 남겨야 합니다. |
| UXA-031 | UXP-11 | 분모 설명 | verified_local | U/S | D03/D04의 같은 모집단·직접 관측·분모·누락·단위 설명과 회귀가 있습니다. |
| UXA-032 | UXP-11 | 원값 보존 | verified_local | U | 0/미확인·음수·현금/기간 원가의 DOM 원값 회귀가 있습니다. |
| UXA-033 | UXP-11 | 내부 용어 위치 | pending | X/U | 제목 수정 소스와 DOM 증거입니다. X01 J04의 최종 화면 재검증이 필요합니다. |
| UXA-034 | UXP-12 | 기술 원문 보존 | verified_local | U/X | 원래 ID/지문/형식/버전/엔진을 읽기 전용 상세에서 대사한 회귀가 있습니다. |
| UXA-035 | UXP-12 | 정확한 대상 | pending | U/X | 고정 대상 표시의 부분 증거입니다. 서로 다른 선택·비교 평가의 이름·기간·참조 대사가 필요합니다. |
| UXA-036 | UXP-12 | 권리 변경 | pending | U/R | 일반 client 회귀가 있습니다. CR-01/04 수리 뒤 권리 회수와 동시 초기화 시 민감 상세 제거를 재검증해야 합니다. |
| UXA-037 | UXP-13 | 판정 무변경 | verified_local | U | 순수 요약의 원래 비용·판정·순위·selectionRecommended 보존 시험이 있습니다. |
| UXA-038 | UXP-13 | 필수 차이 | verified_local | U | fail/unknown·필수 위반/미확정·missingEvidence-only 반례가 있습니다. |
| UXA-039 | UXP-13 | 빈 상태와 0 구분 | verified_local | U | 빈 목록·실제 0·unknown·knownPartial·분모 0과 가상 후보 없음의 반례가 있습니다. |
| UXA-040 | UXP-14 | 요약 우선 | verified_local | J | J07에서 요약을 먼저 읽은 실제 Next 부분이 통과했습니다. 모바일 행렬은 별도 미완료입니다. |
| UXA-041 | UXP-14 | 근거 연결 | verified_local | U/J | J07에서 같은 대안·projection의 상세를 여는 실제 Next가 통과했습니다. |
| UXA-042 | UXP-14 | 이전 결과 | pending | U | 이전 결과·처리 중·권리 회수 workspace 회귀의 부분 증거입니다. 모든 상태의 Next J07/J08 확인이 필요합니다. |
| UXA-043 | UXP-15 | 사실 보존 | pending | U/S | 합성·부분·고정과 선택/승인/지급 구분 소스와 DOM입니다. 독립 의미 검토와 최종 화면 확인이 필요합니다. |
| UXA-044 | UXP-15 | 경고 발견 | pending | U/S | visible error와 공통 설명의 소스입니다. 실제 동시 오류 화면의 우선순위 관찰이 필요합니다. |
| UXA-045 | UXP-15 | 정보 대안 | pending | U/S | 중요 경고 본문과 기술 상세 분리 소스입니다. 접힌 기본 상태 캡처가 필요합니다. |
| UXA-046 | UXP-16 | 날짜 사유 | pending | U | 실제 ContractScreen 날짜 없음 DOM은 통과했습니다. 브라우저 J08은 미확인입니다. |
| UXA-047 | UXP-16 | 사유 분류 | pending | U/S/R | 160개 사유 분류 소스와 hook 통과가 있습니다. CR-02/03·ARCH-W01 뒤 실제 원인 행렬이 필요합니다. |
| UXA-048 | UXP-16 | 접근 가능한 이유 | pending | U | visible aria-describedby DOM은 통과했습니다. 키보드·터치 읽기 순서 관찰은 미실행입니다. |
| UXA-049 | UXP-17 | 원인과 복구 | pending | E/U/R | 대표 오류 hook/view는 통과했습니다. 투자 CR-02/03·ARCH-W01 수리 뒤 가능한 복구 행동을 확인해야 합니다. |
| UXA-050 | UXP-17 | 충돌 | pending | E/U/R | 같은 키와 clear 원본 오류는 통과했습니다. CR-03의 409 재조회·허용 초안 보존 재검증이 필요합니다. |
| UXA-051 | UXP-17 | 권리 회수 | pending | A/E/R | 서버 거절과 clear 원본 오류 증거입니다. CR-01/04 뒤 UI 이름·cursor·참조 제거 재검증이 필요합니다. |
| UXA-052 | UXP-18 | 사건 분리 | pending | U/A | 사건 분리 DOM/API의 부분 증거입니다. J01 고정과 선택/승인/지급의 실제 SQL 사건 대사가 필요합니다. |
| UXA-053 | UXP-18 | 미확정 재전송 | pending | E/R | hook의 같은 키/본문은 통과했습니다. CR-02의 응답 유실 뒤 정확한 요청·DB 중복 사건 없음 확인이 필요합니다. |
| UXA-054 | UXP-18 | 오래된 표시 차단 | pending | U/C/R | 일반 race 증거가 있습니다. CR-01/04 뒤 현재 참조와 오래된 민감 표시 비복원을 재검증해야 합니다. |
| UXA-055 | UXP-19 | 누름 영역 | pending | S | 표 대체와 최소 높이 44px 소스만 있습니다. 실제 영역·터치 J09는 미실행입니다. |
| UXA-056 | UXP-19 | 겹침 정확성 | pending | S/U | 정확한 표 선택의 DOM 부분 증거입니다. 근접·동일 좌표의 실제 브라우저 반례는 미실행입니다. |
| UXA-057 | UXP-19 | 키보드·표 유지 | pending | U/J | 그래프 Enter/Space·표의 동일 고정 근거와 focus/name/desc를 실제 브라우저에서 확인해야 합니다. |
| UXA-058 | UXP-20 | 이름 구분 | pending | S/X | 줄바꿈 소스와 긴 이름 fixture의 DOM 일부입니다. 320/390px 동일 접두사 캡처는 미실행입니다. |
| UXA-059 | UXP-20 | 수치 보존 | pending | U/S | DOM 원값 증거입니다. 큰 값·음수·0·미확인의 실제 시각 대사는 미실행입니다. |
| UXA-060 | UXP-20 | 확대 읽기 | pending | S | 실제 200% 확대·표 자체 스크롤·페이지 넘침은 미측정입니다. |
| UXA-061 | UXP-21 | 움직임 감소 | pending | S | reduce active transform:none 소스만 있습니다. computed transform·색·테두리 관찰은 미실행입니다. |
| UXA-062 | UXP-21 | 키보드 초점 | pending | U/S | 초점 소스와 일부 DOM입니다. Main/Enterprise 대표 키보드 반복 행동은 실제 브라우저 미실행입니다. |
| UXA-063 | UXP-21 | 공통 회귀 | pending | S | tokens 변경은 제한되어 있습니다. Light/Dark·Main/PUBLIC 대표 캡처는 미실행입니다. |
| UXA-064 | UXP-22 | 세 형식 회귀 | pending | A/X | 세 형식 API/읽기의 부분 통과입니다. 원래 hash·구형 결과·현재 권리를 최신 통합으로 대사해야 합니다. |
| UXA-065 | UXP-22 | 조직 격리 | verified_local | A | 조직/mode cursor와 반환 scope 거절이 통과했습니다. UI J03은 별도 미완료입니다. |
| UXA-066 | UXP-22 | 시험 증거 | pending | I/P | 실제 log/result가 있습니다. 읽은 index는 과거 24개 run만 포함하므로 최신 전체 실행의 연결을 보완해야 합니다. |
| UXA-067 | UXP-23 | 핵심 여정 | pending | J/R | 첫 실행은 정확히 5시험 3통과/2실패입니다. J01/J04 재실행과 J03/J08/J09/J10이 필요합니다. |
| UXA-068 | UXP-23 | 화면 행렬 | pending | J | 390px 일부 증거입니다. 전체 폭·실측 CSS viewport·theme·200%·대비 행렬은 미실행입니다. |
| UXA-069 | UXP-23 | 안전 종료 | verified_local | N | run 4eac의 자기 종료 exit0·DB close1·설정 원문 복원 증거입니다. 후속 실행도 별도 종료 증거가 필요합니다. |
| UXA-070 | UXP-24 | 디자인 기준 | pending | D/R | 새 구현의 독립 디자인 28/40와 P0/P1 미해결 0건은 미확인입니다. CR 문제는 점수로 면제할 수 없습니다. |
| UXA-071 | UXP-24 | 과업 관찰 | pending | J/R | 일부 합성 과업만 관찰했습니다. 실제 사용자 부재와 전체 과업·사실 표현의 관찰 한계를 남겨야 합니다. |
| UXA-072 | UXP-24 | 기계와 판단 분리 | pending | D | 검사 계획 해시 고정만 확인했습니다. 최종 DA gate와 기계/사람 판단 분리 보고서는 아직 없습니다. |
| UXA-073 | UXP-25 | 품질 명령 | pending | Q | type03 등 과거 통과와 최신 type04 실패가 있습니다. 최신 build/coverage/fullE2E/platform/static은 미실행입니다. |
| UXA-074 | UXP-25 | 기존 실패 | pending | P/R | 기존 336/41/3은 보존했습니다. 새 회귀의 실패·수리·미실행 delta 최종 기록이 필요합니다. |
| UXA-075 | UXP-25 | 보류 준수 | verified_local | G/P | 예약 실패 시 중단과 명시적 48GiB 승인 뒤 receipt가 있습니다. 예약 축소·삭제·우회는 없습니다. |
| UXA-076 | UXP-26 | 추적 완결 | pending | I | 본 초안이 78기준을 열거합니다. 공식 증거 index·acceptance·추적 파일의 최종 대사는 부모가 별도로 해야 합니다. |
| UXA-077 | UXP-26 | 보존과 복원 | verified_local | B/C/N | before 해시 보존과 cleanup·설정 복원 증거가 있습니다. 자기 변경에 한정한 보존 기록을 확인했습니다. |
| UXA-078 | UXP-26 | 반영 경계 | verified_local | P | 고객 연결·push·운영 DB·환경·배포 보류를 유지합니다. 최종 인수인계의 별도 반영 경계도 갱신해야 합니다. |

## 다음 브라우저 실행의 최소 반례

- J01/J04를 최신 fixture·실제 source hash에 연결해 재실행합니다. 실패 이전 준비 시간을 제품 성능 PASS로 해석하지 않습니다.
- J03은 동일 scope의 두 후보가 열린 상태에서 read 권리 회수와 서로 다른 순서의 실패를 만듭니다. 이전 목록·cursor·선택·상세·payload 모두를 확인합니다. 조직/mode/session 전환과 늦은 이전 응답도 별도입니다.
- J08은 저장 후 응답만 유실,422 수정,409 최신 재조회,401/403,5xx,형식 미지원,기능 미연결을 각각 만듭니다. 같은 키·본문과 실제 서버 사건을 대사하며 일반 입력 보존과 민감 값 제거를 구분합니다.
- J09는 동일/근접 좌표의 두 대안과 표 대체 선택을 만들고 터치·Enter/Space로 동일 고정 근거를 엽니다. 긴 이름의 같은 접두사/다른 접미사, 무공백 이름, 큰/음수/0/미확인 수치도 포함합니다.
- J10은320/390/768/1440/1920 및 공통1536/2560,Light/Dark,실제200%,reduce 활성 버튼 computed transform,초점·색·인쇄를 확인합니다. 요청 폭과 실측 CSS viewport를 모두 남깁니다.
- 고객 mode는 합성 권한 fixture만 사용하며 실제 고객 계정·API·자료 연결 완료로 기록하지 않습니다.

78행의 주증거/미완료 사유를 이 초안에 연결했지만 공식 acceptance.json과 task 원장은 수정하지 않았습니다. 최종 숫자와 상태 대사는 부모의 최신 소스 고정·실행·독립 재검토 후 수행해야 합니다.

