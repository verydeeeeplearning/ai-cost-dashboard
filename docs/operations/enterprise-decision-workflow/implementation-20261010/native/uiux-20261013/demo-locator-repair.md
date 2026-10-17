# demo 실제200% 시험 locator의 최소 수리

부모가 전체 QA의48GiB guard 종료와 소스 동결 해제를 확인한 뒤, 지정된 `test/e2e/enterprise-ui/followup.spec.ts`만 수정했습니다. 기존 실제 RED는 올바른 demo stage18개 중17통과·1실패이며 해당200% 시험의240000ms timeout입니다.

trace는 실제200% 설정과 DPR2·계약/운영/경제성 재배치를 통과한 뒤 `getByRole('button',{name:'수요 정책',exact:true})`에서 기다렸습니다. 실제 snapshot과 OperationsScreen은 tablist ‘업무 운영’의 tab ‘수요 정책’·‘재투입 계획’을 제공합니다. 따라서200% 루프 한 곳만 정확한 tablist 안의 정확한 tab으로 바꿨습니다.

```diff
-    await page.getByRole('button', { name: tab, exact: true }).click()
+    await page
+      .getByRole('tablist', { name: '업무 운영', exact: true })
+      .getByRole('tab', { name: tab, exact: true })
+      .click()
```

원래 모든 assertion·timeout·route·viewport·마지막 기술 표/키보드 확인은 유지했습니다. 제품 CSS·다른 시험·공통 formatter 목록을 수정하지 않았습니다. 담당자는 시험·빌드·서버를 실행하지 않았습니다. 읽기 대사에서 위 locator block을 원래 한 줄로 되돌린 내용이 보존 원문과 정확히 같고, 이전/이후 모두 LF이며 줄바꿈 방식도 유지됐습니다.

수정 전 bytes는 고유 파일 `5622bc71f4097dc14ea79351e44dec725717739626264e443714bf401e00ee84.demo-locator-before-f07a8469-2538-441f-a510-91e34a6c6734.bin`에 보존했습니다.

- 이전 SHA-256: `5622bc71f4097dc14ea79351e44dec725717739626264e443714bf401e00ee84`
- 수정 후 SHA-256: `8097f151881430ddc08e80c86f3642593d87e73e6929b960cef040d875dfc13d`

수리 준비만 완료했습니다. 부모의 재실행 전이며 이 변경을 demo18개 전체 통과나 최종 품질 완료로 기록하지 않습니다.
