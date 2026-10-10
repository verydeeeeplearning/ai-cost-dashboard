# DWI-29 워크플로 결정 보고 조회

워크플로 고정 평가를 기존 보고 조회의 `decision` 자료로 연결합니다. 기존 결정 문서로 바꾸지 않고 원래 format, version, engineArtifactHash, fingerprint, 입력 manifest, 미확인 값과 확인 부분합을 그대로 반환합니다. 선택 기록은 승인·구매 실행·실현 현금 절감으로 해석하지 않습니다.

## 구현 범위

- DB reader는 기존 결정 조회가 없을 때 엄격한 `getWorkflowById`로 정확한 고정 평가를 읽습니다. 같은 case revision의 대안과 TCA 실행·fingerprint·입력/결과 hash를 확인하고 보고의 engineRefs에 담습니다.
- 보고 DTO와 엄격한 저장 codec은 원래 워크플로 문서를 지원합니다. 기존 legacy 문서와 fingerprint 계산은 바꾸지 않습니다.
- 워크플로 권리 검사는 요청자와 조직·자료 모드가 없는 packet을 거부합니다. 기존 `EnterpriseDecisions.readWorkflowEvaluationInSnapshot`을 같은 DB 트랜잭션의 읽기 포트로 호출하여 부모 평가, 고정 모델, 공개 가격·환율·임금, 비공개 근거와 입력 snapshot의 현재 권리를 확인합니다. 보고 권리 검사 시각을 native 운영 자료에도 전달합니다. 새 트랜잭션이나 쓰기를 만들지 않습니다.
- 저장된 보고의 읽기는 처리권만 거부된 상태에서 유지합니다. 새 처리 소비는 처리권을 요구합니다. 읽기·내부 보고 권리 회수는 전체 보고를 차단합니다. 기존 exporter의 마지막 새 읽기 snapshot에서도 같은 검사를 수행합니다.
- 고정 모델의 운영 개정은 기존 evidence inspect로 해석하고 공개 가격·환율·임금 sourceRevisionId를 보고 권리 목록에 포함합니다. 부모 평가의 TCA 원장과 모델도 재귀로 확인합니다. 방문 중복과 32단계 상한을 적용하며 원천 권리 검사의 실제 cycle 판정은 기존 모델 guard를 재사용합니다. 읽기권은 내부·외부 보고권이나 재배포권을 대신하지 않습니다.
- observation의 직접 소비도 요청자 context와 동일한 고정 평가 guard를 전달합니다. 워크플로 target lookup은 기존 서비스·case 일치 조건을 유지합니다.
- JSON, CSV, 인쇄 HTML은 원문을 보존합니다. PDF HTML 요약은 워크플로의 비용 기준과 대안 원가·단가를 명시적으로 읽으며 미확인 확인 부분합을 유지합니다. React 고정 보고 화면은 portfolio 전용 요약 조건을 지키고 전체 원문을 표시합니다.

## 검증

전용 실제 격리 SQL/HTTP fixture는 E0의 기준안 exact TCA와 대안 부분 모델 원장을 고정한 E1을 사용합니다. 원문 일치, 확인 부분합·시연 의존, TCA refs, GET 쓰기 0, fingerprint/자료 모드 불일치, context 생략 거부, 실제 선택 기록의 selected 상태와 원문 불변, 비공개 운영 근거의 내부 보고권만 거부한 403, 공개 처리권 회수 뒤 기존 읽기, 첫 snapshot 종료 후 실제 공개 읽기권 회수와 최종 403을 검증합니다. 기존 보고 HTTP 회귀도 유지합니다. PDF는 renderer 입력 HTML과 CSV 원문을 확인하며 이번 시험에서 브라우저 PDF bytes 생성은 새로 검증하지 않습니다. E2 이상의 부모에만 존재하는 원천의 별도 실제 SQL 회귀는 이번 전용 fixture에 포함하지 않습니다.

첫 `dwi29-report-red-01`은 동시 작성 중인 0070 migration의 문법 오류로 fixture 전에 실패했습니다. 기능 RED 근거로 세지 않습니다. 이후 `green-01`과 diagnostic은 보고 권리 시각이 native operating reader로 전달되지 않은 결함을 확인했습니다. 시각을 같은 snapshot의 읽기 포트에 전달하여 수정했습니다. 최종 개별 실행 상태와 정확한 파일 hash는 `DWI-29-workflow-reports/result.json`에 기록합니다.

## 남은 범위: DWI-31 투자조합 원가 소비

현재 portfolio는 워크플로 평가를 legacy 평가로 변환하거나 금액을 빈 배열로 대체하지 않습니다. 기존 거부를 유지합니다. 따라서 이번 작업을 투자조합 비용 계산 연결 완료로 기록하지 않습니다.

후속 단계에서는 `enterprise-portfolio-repository.ts`의 고정 입력 조회, `evaluate-portfolio.ts`의 문서 검증, `portfolio-evaluation.ts`의 비용 입력, portfolio 문서 DTO·엄격 codec·SQL 고정 guard를 함께 바꿔야 합니다. 선택한 대안의 정확한 workflow evaluation/alternative/TCA 원가 overlay와 recognition basis, 직접비 범위·미확인 전체·확인 부분합·합성 의존을 새 입력 manifest와 fingerprint에 고정해야 합니다. 현재 엔진은 대안 component 비용만 합산하므로 reader lookup만 확장하면 실제 TCA를 놓칩니다. 산식·manifest가 바뀌는 엔진은 원본 archive와 새 artifact identity가 먼저 필요합니다. 필요한 DB migration은 새 고정 문서 계약 확정 후 설계합니다.

필수 반례는 같은 case의 다른 평가·다른 대안·다른 TCA fingerprint 혼입, 서로 다른 기간/통화/비용 기준, 모델 직접비를 전체 TCA로 승격, 임금 부분합을 전체 인건비나 현금 절감으로 승격, 미확인 값을 0으로 합산, 공개/비공개 읽기권 철회와 처리권만 회수, 고정 이후 정정·새 head에서도 과거 결과 유지, 동일 비용의 component와 TCA 중복 합산, legacy archive 재현입니다. 고객 실제 자료 연결·운영 배포는 이번 범위에 없습니다.
