# 통합 담당 연결 계약

## 공통 root 소비 (미적용)

`src/app/enterprise/server-workspace-client.tsx`는 소유권 밖으로 변경하지 않았다. `common-root-consumer.patch`는 이 파일에만 적용하는 검토용 제안이다. 기존 source hash는 `common-root-source.sha256`에 있다.

- `workspaceShellContext(bootstrap)`를 `EnterpriseShell.context`에 전달하면 overview/service/embedded actuals 초기 문맥도 표시한다. 소유 leaf 8 화면은 subtree hook으로 이미 실제 typed 문맥을 연결했다.
- `enterpriseContextHref(href, context)`를 11화면 보조 navigation에도 사용한다. query metadata는 권한 판단이나 금액 계산의 원본으로 사용하지 않는다. 실제 고정 ID GET/CAS가 원본이다.
- `activeArea`는 실제 screenId에 따라 전달한다. 현재 common caller는 생략하므로 기본 투자 메뉴 표시가 남아 있다.

## TC full CSV 열 누락 (실제 RED)

`src/application/tca/evaluations.ts:319` `TcaEvaluations.exportCsv`가 생성하는 full CSV header에는 `recognitionBasis`가 없다. 같은 고정 Result3의 `fresh.document.result.recognitionBasis`를 full CSV 열에 포함해야 한다. API request `{dataMode,expectedFingerprint,projection:'full'|'restricted'}`는 바뀔 필요 없다. restricted는 금액/원문을 추가하지 않고 기존 마스킹을 유지한다. 현재 exporter `idempotencyExempt`의 durable 파일 재전송은 증명하지 않는다.

새 browser `shell-context.spec.ts`는 기준 열을 요구하는 기대치를 유지한다. TC 새 경계·다른 fingerprint·고정 금액 미확인·이전 결과 불변·재방문·CSV fingerprint는 실제로 검사한 뒤 CSV 기준 열이 없어 마지막에서 FAIL한다. 공통 제품 blob 복사/수정은 하지 않았다.

## 독립 예산 기존 실제 HTTP

`GET /api/projects/{projectId}/budget-baselines` → `BaselineListDto`; `POST` 같은 경로 body `ApproveBaselineRequest {runId,reason,expectedCurrentBaselineId}` + `Idempotency-Key` → `ApproveBaselineDto`. 현재 프로젝트 `budget.approve`와 완료/complete 원래 calculation run, current baseline CAS를 서버가 확인한다.

기존 BudgetBaseline API가 있으므로 과거 보고의 "API 없음"은 정확하지 않다. 이 소비는 원래 프로젝트 계산의 독립 예산 승인이다. Enterprise full_tca 투자 승인·예산 예약·기준선 연결·기간/기준 매핑과 별도다. 별도 새 API를 지어내지 않았다. current 투자 승인/예산 링크 read·고정 mapping reader의 남은 연결은 기존 보고와 동일하다.

