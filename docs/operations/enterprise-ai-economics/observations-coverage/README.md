이번 작업은 깨끗한 `0f52c30720a098eda584eca8d0d5b0bd3dc47d28` 기준선에서 E06 관측·경제성·상품·reviewData의 빠진 분기를 검증하는 신규 시험 작업입니다. 제품·공통 UoW·SQL migration·구성·기존 fixture·기존 시험·coverage 기준은 변경하지 않았습니다.

- Worktree: `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-observations-coverage`
- Branch: `codex/windows-enterprise-observations-coverage`
- 자료: 전부 합성 fixture입니다. customer 모드의 observed/finance_confirmed 분류 시험도 실제 고객 수입·재무 승인·효과 인수가 아닙니다.
- 실행: 격리 파일 PGlite/Drizzle과 번호 migration, production 관측 UoW, 현재 DB membership, 실제 원문 저장소, 등록 감사, 실제 멱등 저장을 사용합니다. DB는 `.data/observations-coverage`만 사용하고 외부 서비스·실제 모델은 호출하지 않았습니다.
- Fixture 구성은 기존 `enterprise-observation-cross.ts`의 production seed 구성을 신규 전용 파일에 재사용했습니다. 기존 파일과 DB 경로는 변경하지 않았습니다.

통합 담당의 `full-regression/coverage-baseline.json`과 native summary를 읽어 기준 SHA와 원문 SHA를 확인했습니다. 전체 기준선은 6395 PASS, 2 skipped, coverage exit 1이며 branch 추가 필요량은 domain 35, application 330, infrastructure 52입니다. 발신 가능한 스레드 메시지 도구가 현재 노출되지 않아 통합의 공유 원문에서 확인했으며, 완료 응답을 부모에게 반환합니다.

시험 증거는 [acceptance-tests.json](acceptance-tests.json)에 각 실제 시험 이름·파일·pass/fail·소요 시간을 기록합니다. 해당 시험의 production 저장 경로는 actual이며 입력 자료는 mock입니다. [coverage-evidence.json](coverage-evidence.json)은 통합 HTML과 이번 native branch 원문을 대사하고, [native-selected-branches.json](native-selected-branches.json)은 선택한 제품 파일의 실제 V8 branch 위치와 hit count를 보존합니다. [baseline.json](baseline.json)은 원래 threshold와 전체 부족분을 보존합니다.

| 범위 | 검증 내용 | 증거 상태 |
| --- | --- | --- |
| E06-1/2 | 정의·단위·기간·시간대·모집단 불일치 거부, 원문 재수입 중복, 검증 hash 오류, 정정 ID 누락, 과거 원문·개정 보존 | owning 신규 시험 결과 참조; 해당 경계만 검증 |
| E06-3 | 비용 미확인과 4250만원 knownPartial, 현금 기준 8200만원·순편익 -2200만원, 불완전 성과와 ROI 미확인, 0/미확인 투자 분모, 승인 중 금액 변경 차단 | V12 부분/경계 증거; 원래 V01~V10 전체 인수는 이 작업에서 UNRUN |
| E06-4 | 서비스·dataset·경제성 평가 typed 참조, 자료 없는/부분/quality/labor metric의 undetermined, 잘못된 신호 상태·평가 참조 거부, 반복 GET 저장 0 | EE-MODEL-13 자료 부족/GET 경계만 검증; 원래 신호 중복 전체 인수는 기존 통합 시험 범위 |
| E06-5/6 | 상품의 서비스·정의·고객군·단위 대응 확인, 매출 통화·단위·기간·인식 정책과 현금 기간 경계, 할인·환불 정규화, 정정·stale 재시도·GET 저장 0 | EE-DATA-06의 관련 경계 추가; EE-CALC-19 원래 3만건 oracle 전체 인수는 UNRUN |
| 공통 보안·원자성 | 현재 역할 변경 후 replay/새 평가/GET 거부, 등록 Economic1 감사 SQL 실패 시 result·junction·멱등 rollback | 실제 DB transaction/등록 감사 증거; 고객 인증 인수는 UNRUN |

같은 저장된 성공 키를 권한 회수 후 replay하면 업무·감사·멱등 저장 전체가 그대로입니다. 새 요청의 4xx는 기존 공통 계약에 따라 실패 응답을 멱등 저장에 하나 기록합니다. 시험은 해당 실패 응답의 403/status를 대사하고, 업무·개정·원문·감사 불변을 별도로 검증합니다. 권한을 복구하면 원래 성공 키는 같은 고정 응답을 반환합니다.

첫 실행에서 fixture의 월 경계·고유 dataset 범위·parser 인자와 오류 코드 기대값을 교정했습니다. 제품 수정은 없었습니다. 완료 보고서 없이 종료된 첫 coverage 시도는 UNRUN으로 취급하며 PASS 근거에 포함하지 않습니다. 최종 실행은 worker 1개로 호스트 부담을 제한합니다.

최종 검증 명령은 `verification.json`과 원문 로그에 보존합니다. Coverage는 원래 include/exclude와 domain/application 90%, infrastructure 80%, presentation 70% threshold를 유지했습니다. 이번 owning 실행은 전체 시험의 일부이므로 글로벌 threshold PASS로 확대하지 않습니다. 새 시험 병합 후 통합 담당의 전체 coverage 재실행과 다른 worker의 branch 보강이 남습니다. Native PostgreSQL의 동시 잠금, 브라우저·실고객 연동·운영 배포는 이번 신규 시험 범위에서 UNRUN입니다. HTTP actor는 합성 fixture이며 현재 membership/역할의 DB 재조회와 감사·멱등은 production 구현을 사용합니다.

최종 신규 시험은 **4개 파일 105 PASS, 0 FAIL, 0 skipped**입니다. 타입 검사, 신규 6개 TS 파일 scoped ESLint, architecture(1466 modules/7325 dependencies), scoped Prettier가 PASS입니다. Owning coverage는 전체 소스 threshold를 유지하여 **exit 1**이며 전체 gate PASS로 계산하지 않습니다.

| 제품 파일 | 전체 기준선 covered/total | 이번 owning covered/total | 합친 covered 증가 하한 |
| --- | --- | --- | --- |
| application observations.ts | 189/249 | 211/249 | 22 |
| application evaluate-economic-value.ts | 66/90 | 76/90 | 10 |
| infrastructure observation UoW | 73/134 | 78/134 | 5 |
| infrastructure observation repository | 163/205 | 172/205 | 9 |
| domain measurement.ts | 54/75 | 62/75 | 8 |
| domain measurement-record.ts | 33/53 | 42/53 | 9 |
| domain revenue-dataset.ts | 30/50 | 49/50 | 19 |
| domain service-commercial-plan.ts | 28/34 | 30/34 | 2 |

제품 원문과 branch total이 같은 파일에서 max(0, owning.covered - baseline.covered)를 계산한 보수적인 하한입니다. 기존 시험과 신규 시험이 함께 덮는 union은 개별 covered 수보다 작아질 수 없으므로, 선택 파일에서 최소 domain 38/application 32/infrastructure 14개(총 84개)가 추가로 커버됩니다. 전체 소스를 합친 새 coverage 비율과 threshold PASS는 통합 재실행에서 확인해야 합니다. 다른 파일의 owning covered 수가 전체 기준선보다 낮아도 기존 시험을 삭제하거나 coverage 기준을 낮춘 것은 아닙니다.

직접 위치 증거에는 원래 HTML의 미커버 좌표에 유일하게 대응하는 V8 branch slot ID와 양수 hit count를 함께 기록합니다. HTML 표식 소실만으로 커버되었다고 계산하지 않습니다. 시험·원문 보고서 생성 시각과 로그 SHA는 [verification.json](verification.json)에 있습니다.
