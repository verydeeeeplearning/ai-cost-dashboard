# S 명령 오류 표시의 영향 목록

## GREEN 변경 준비 완료

부모의 실제 RED는 `run-2165bbea-7b49-432e-92fa-89358abdddf1/red-command-error-01.log`이며 hook 6실패·1통과와 새 view 모듈 import 실패를 확인했습니다. 이후 아래 파일을 변경했습니다. 담당자는 시험·서버·빌드를 실행하지 않았습니다.

- `src/app/enterprise/server/server-workspace-session.ts`: 업무 문장과 errorDetails를 분리했습니다. clear·key·retry·abort 정책을 보존했습니다.
- `src/presentation/enterprise/server-command-recovery.tsx`: errorDetails로 상태를 분류하고 전체 입력 보존 주장을 제거했습니다.
- NEW `src/presentation/enterprise/server-command-error-view.tsx`: 업무 alert와 접힌 code/HTTP/requestId 상세를 제공합니다.
- 아래 직접 오류 목록 3~24의 22개 파일: 원래 p 표시를 새 view로 교체했습니다. Recovery 5개 사용부에는 errorDetails를 전달했습니다. operations·service·product·decision·workload의 기존 일반 사유는 busy일 때 실제 처리 중으로 분기했습니다.
- NEW 시험 `server-command-error-view.test.tsx`, `server-workspace-command-error.test.tsx`: RED를 작성했습니다.
- `test/unit/presentation/enterprise/server-decision-preview.test.tsx`: 같은 요청 재전송의 기존 명령 시험에서 버튼 표현을 ‘같은 입력’으로 맞췄습니다. 요청·키·본문 검증은 변경하지 않았습니다.

목록 1~2는 부모와 투자 담당자가 연결합니다. 이후 읽기 조사에서 남은 직접 p caller도 이 두 파일만 확인했습니다. 각 원문은 수정 전 SHA-256 `.before`에 정확한 bytes로 보존했습니다. 부모의 format/typecheck/guarded GREEN과 실제 Next 오류 여정은 남았습니다.

2026-10-13 읽기 조사 기준입니다. `useServerCommand`의 error string은 업무 문장으로 유지하고 `errorDetails`에 원문 code/status/requestId를 보존하는 호환 계약을 제안했습니다. RED 시험 두 파일을 작성했고 실행·GREEN 변경은 부모의 실패 확인을 기다립니다.

## 직접 오류 표시 24개

아래 경로는 `src/app/enterprise/` 기준입니다. 각 파일은 `command.error && <p role="alert">`를 사용합니다. 새로운 `ServerCommandErrorView({error, details})`로 기술 원문을 접힌 상세에서 보존할 예정입니다.

1. `server-workspace-client.tsx` — 부모 소유입니다.
2. `server/server-investment-panel.tsx` — 투자 담당자 소유이며 새 contract를 전달했습니다.
3. `server/server-billing-scope-panel.tsx`
4. `server/server-customer-review-initial-panel.tsx`
5. `server/server-billing-native-ledger-panel.tsx`
6. `server/server-billing-observation-panel.tsx`
7. `server/server-baseline-mapping-editor.tsx`
8. `server/customer-review-preparation-client.tsx`
9. `server/server-decision-panel.tsx`
10. `server/server-customer-review-materials-panel.tsx`
11. `server/server-investment-workflows-panel.tsx`
12. `server/server-ledger-tca-panel.tsx`
13. `server/server-legacy-plan-adoption-panel.tsx`
14. `server/server-operations-panel.tsx`
15. `server/server-product-panel.tsx`
16. `server/server-product-revenue-panel.tsx`
17. `server/server-project-budget-panel.tsx`
18. `server/server-provider-input-panel.tsx`
19. `server/server-public-api-candidates-panel.tsx`
20. `server/server-review-output-client.tsx`
21. `server/server-review-share-client.tsx`
22. `server/server-service-panel.tsx`
23. `server/server-shared-resource-ledger-panel.tsx`
24. `server/server-workload-panel.tsx`

`ServerCommandRecovery` 사용부는 operations·decision·ledger-tca·investment-workflows·provider-input의 5개입니다. 구조화 `errorDetails`를 전달해서 업무 문장에 코드가 없더라도 권한·충돌·입력 오류·근거 회수 분기를 보존해야 합니다. 다른 caller에서 command.error 문자열의 regex/includes 분기는 읽기 조사에서 찾지 못했습니다.

## 보존할 명령 정책

현재 clear callback은 모든 실패에 호출됩니다. 이를 일부 상태에서 몰래 생략하지 않습니다. callback이 무엇을 비우는지는 각 caller에 달려 있으므로 오류 화면에서 ‘모든 입력 보존’을 주장하지 않습니다. 권리 회수 상태에서는 제한된 표시를 제거하고 현재 조회 권한 확인을 안내합니다. 409는 최신 조회와 명시적 초안 비교이며 자동 덮어쓰기를 추가하지 않습니다.

network 응답 유실은 결과 미확정으로 안내하며 ‘같은 요청으로 다시 확인’의 의미를 유지합니다. 기존 이름·본문별 멱등 키와 last closure 재전송은 그대로 유지합니다. 새 키를 발급하는 자동 재시도나 새 요청을 만들지 않습니다. abort/unmount 뒤 늦은 오류는 clear와 화면 상태를 갱신하지 않아야 합니다.
