# 503 재요청·공개 근거 입력 경계 판정 정정

**선택한 고유54시험: 49 PASS / 5 FAIL**입니다. 실행 HEAD는 `69661030a4fc5fad4cf4249fb7804d91d99e89ea`, 제품 기준선은 `d4b44b63c33f37fb3ab61cac283b50d81ad7423a`입니다. SQL 수리 `50daa1a871733cba2311af31a24851c1ac048bda`가 포함돼 있습니다. 제품·SQL·기존 시험을 바꾸지 않았습니다. [실행 판정](execution-findings.json)과 [계약 소스·행·hash](contract-evidence.json)를 보존했습니다.

| 시험                            | PASS | FAIL |
| ------------------------------- | ---: | ---: |
| 신규 실제 Next TCP → native PG  |   15 |    0 |
| 신규 canonical/입력 경계 HTTP   |    3 |    2 |
| 기존 canonical public           |    3 |    0 |
| 원본 provider                   |    5 |    3 |
| 지정 E02 unit/schema/repository |   16 |    0 |
| 원래 source권리 회수 oracle     |    7 |    0 |

원래 mutation49 중 source7만 이번에 재실행했고 나머지42는 선택에서 제외했습니다. 위 고유54에 이전 실행을 더하지 않습니다. [이전 strict FAIL 보고서](../evidence-d4-reverify/README.md)의 원문·단언·raw9FAIL은 그대로입니다. 이번 원본 provider3FAIL도 바꾸지 않았습니다.

첫 경합은 A repeatable-read snapshot 뒤 B가 현재 권리 개정을 commit할 때 실제40001을 냅니다. 선언된 HTTP 계약은 `503 STORAGE_UNAVAILABLE / retryable:true`이며 transaction은 전체 rollback됩니다. 이전 native 시험의 “첫 응답도403/404”는 원래 순차 권리 회수 oracle보다 추가한 단언이었습니다. 이 응답만으로 MODEL11/SYS05를 FAIL로 올린 판정을 정정합니다. 제한된 자동 재시도 계획이 모든 첫 응답의403 또는 정확한 재시도 횟수를 보장한다고 해석하지 않습니다.

실제 Next16.3.6가 별도 fixture App Router를 컴파일하고 TCP3181 요청을 typed factory와 실제 PG16.14 A PID77/B PID78에 전달했습니다. 여섯 결정·투자 경로는 `503 → 정확히 같은 키/본문403 → 403`입니다. guard 실행 중 실제 예약은 in_progress였고503 뒤에는 제거됐습니다. 재요청은 현재 denied 권리를 검사해 completed403으로 저장되며 반복 응답과 예약이 불변입니다. 업무·감사·성공키·과거 binding은 변하지 않고 내부 canary도 노출되지 않았습니다.

권리를 계속 허용하는 새 head 경합의 create/freeze 양성 대조는 `503 → 201 → 동일 결과201`입니다. 첫 시도는 rollback하고 재요청은 업무·감사·성공키를 정확히1회 저장합니다. 이는 새 transaction을 여는 동일 키 HTTP 재요청의 검증이며 공통 UoW에 자동 재시도를 추가한 결과가 아닙니다.

공개 가격의 catalog metadata ID는 실제 `gpu-prices-2026-10`입니다. 원본 JSON56129bytes의 SHA256은 `24d26cb0bfd7282708d41b7d1b846a34baa3f3212c69212697065a991385c6e2`이며 값·원문을 보존했습니다. 신규 양성 대조는 metadata ID와 등록된 E02 source/capture/captureRights/evidence/applicability UUID 사슬을 구분합니다. 실제 typed HTTP 생성·재전송·조회·미리보기·고정·고정 평가 조회가 통과했고 같은 원문·계보 hash가 유지됐습니다.

actor·조직·업무·46720 GPU-hour·논리 capture 시각과 allowed 권리는 명시적 합성 fixture입니다. 원래 bundled 권리 `unconfirmed`는 유지했고 별도 권리 기록은 `synthetic_test_only`입니다. 이 시험을 공개자료 실제 권리 확인이나 실제 고객 검증으로 표시하지 않습니다.

원본 `manual-fixed-catalog-reference`는 구문상 허용된 text이지만 실제 applicability가 없는 fixture 표식입니다. 원본3FAIL은 유효한 canonical 계보의 파손을 증명하지 않습니다. 다만 새 HTTP 음성 대조2건도 선언된404/422 대신 `500 INTERNAL_ERROR`와 sanitized DB 코드 `22P02`를 냅니다. 이는 **입력 경계 처리 결함**으로 남습니다. 등록된 applicability UUID와 불일치한 공개 source text는404, 구문이 잘못된 ID는 선언된 VALIDATION_FAILED422로 거부됩니다. [owner 최소 제안](owner-boundary-proposal.md)은 보고서에만 있으며 제품 guard·SQL을 변경하지 않았습니다.

[38기준 대조](acceptance-findings.json)는 PASS1/PARTIAL35/FAIL0/UNRUN2입니다. MODEL11/SYS05는 전체 경로·승인·역할·개정·중단된 네트워크 행렬이 남아 PARTIAL입니다. C07 PASS는 이전 결과 이월이며 이번 전체 브라우저 재실행이 아닙니다. 기준 FAIL0이 입력 결함 없음을 뜻하지 않으며 이번 literal5FAIL을 별도로 보존합니다. 공급상품·독립가격·평가·승인 모델 전체와180기준 완료를 선언하지 않습니다.

전체typecheck·신규5TS 최종 ESLint warning0·Prettier·architecture1598modules8139dependencies·db:check/no-drift는 PASS입니다. 최초 신규 syntax-invalid400 기대는 선언된422로 정정했고 첫10PASS/6FAIL raw도 남겼습니다. 최초 lint의 unused import1warning은 신규 helper에서만 제거했으며 실행/최종 SHA를 분리했습니다. [보존 receipt](preservation.json)는 기존2757 tracked 파일과119 raw report 파일의 SHA/bytes 불변, 기존 출력 복원을 확인합니다.

own PG exact container ID `dc85cf33336a434472d4f1109aaab5c4da50d094341b19275d56199d8a18f9e6` 제거와3181/5549 비활성, `.data/native-postgres` 보존을 확인했습니다. production AppRouter/Clerk·실제 고객 CUSTOMER-01~05·운영 DB·외부 발송·실제 모델 호출·배포는 UNRUN/보류입니다.

변경은 신규5TS와 이 결과 폴더뿐입니다. [변경 파일](changed-file-inventory.json)과 [raw SHA/Git blob manifest](artifact-manifest.json)에 고정합니다. raw formatter 제외를 위해 통합 owner에게 `.prettierignore`의 `docs/operations/enterprise-ai-economics/evidence-contract-correction/evidence/` 한 줄 추가를 제안합니다.
