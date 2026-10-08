# EE-DATA-06 billing scope leaf 검증

전용 worktree는 `enterprise-billing-scope`, 브랜치는 `codex/windows-enterprise-billing-scope`다. 기준선은 `4100210013e64103328e4c6eef8b3bf8d2f8f419`다. 신규 owned leaf 5개, 전용 시험 4개와 fixture 1개를 추가한다. 기존 구현·공통 파일·공식 진행 기록은 수정하지 않는다. 최종 전용 시험 51개(4파일), typecheck, lint:arch, 해당 lint(경고 0), format이 모두 PASS다.

## 실제 검증 범위

모든 비용·측정·가치 fixture는 합성이다. 기존 BillingCsvParser, PrepareBillingImport, ConfirmBillingImport, Drizzle reader, current-access, 관측 UoW, 감사, Economic1 저장은 실제 로컬 adapter를 사용했다. 비교안/업무 mapping/반사실 중간 결과는 typed 계약 fixture다. production projection reader나 연결된 HTTP/UI를 검증한 것으로 확대하지 않는다.

| 기준 | leaf 결과 | 증거 | 남은 범위 |
| --- | --- | --- | --- |
| EE-DATA-06 | 로컬 domain/DB 시험 PASS | 원열·부호·UTC·source hash/parser/mapping, 독립 비용 종류, 누락/부분/월 구간/다른 인식·서비스·정의·경계 반례 | 실제 통합 projection/이용권/HTTP/UI UNRUN |
| V11 | 응답 계약 PASS | 편익 미입수와 합성 입력에서 realizedRoi.ratio=null, saving=null | 실현 ROI 카드의 브라우저 표시 UNRUN |
| V14 | 기존 실제 저장 경로를 사용한 로컬 시험 PASS | 청구 교체 뒤 승인 예산/기존 계산 결과, Economic1 참조·hash 보존; 동일 사건 open signal 1회와 감사 1회; 가치 반려 뒤 고정 평가 보존 | 실제 confirm handler의 자동 signal 연결·동일 tx 통합 UNRUN |
| 반사실 분해 | 독립 수치 oracle PASS | 수요 +20, 단가 -12, 환율 +5.4, 잔차 +1.6 = 총차이 +15; 미확인/순서/인식 불일치 반례 | 같은 engine의 고정 재계산 producer 연결 UNRUN |

`verification.json`은 정확한 명령·exit·PASS/FAIL을 기록하고, `test-results.json`은 전용 시험의 결과를 기록한다. `verify.mjs`는 전용 worktree에서 owning 시험, typecheck, lint:arch, 해당 lint, format을 재현한다. 전체 회귀/coverage/브라우저/고객 인수는 이 세션에서 실행하지 않았다. 통합 worktree의 실행 중 전체 coverage에는 접근하거나 간섭하지 않았다.

## 수용 범위와 소비 제안

[소비 계약](contract.md)에 reader constructor, selection/응답, projection 책임과 correction 신호 연결을 기록했다. 소비 계약 확인은 통합 담당에게 전달하기 위해 요청했으며 아직 답변이 도착하지 않았다. 공통 연결이나 빈 저장 정책을 임의로 추가하지 않았다. leaf 검증 PASS는 EE 기준 전체 완료나 고객 인수를 뜻하지 않는다.

## 실행 제한 기록

자동 승인 검토가 사용자 홈 `.claude/CLAUDE.md` 읽기를 민감한 개인 설정 위험으로 거부했다. 저장소 HANDOVER 4.5의 문체 요약을 사용했다. 별도 production 읽기 UoW 클래스 추가도 공통 transaction 경계의 중복으로 거부됐다. 클래스는 추가하지 않았고, 기존 builder와 같은 tx에 reader를 주입하는 전용 시험 fixture로 검증했다.