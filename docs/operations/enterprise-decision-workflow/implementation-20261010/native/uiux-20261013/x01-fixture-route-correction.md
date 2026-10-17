# J04 X01 fixture 경로 오류

2026-10-14 작성했습니다. 부모 담당자가 실제 브라우저에서 J02의 20/5 페이지 순서와 25개 중복 없음, J04의 S 저장 참조 복원 통과를 확인했습니다. J04의 X01 진입은 fixture가 제공한 주소 때문에 실패했습니다. 이 결과를 X01 제품 조회 통과로 기록하지 않습니다.

`test/support/uiux-next-server.ts`의 `s.x01Path`는 `/enterprise/{organizationId}/portfolios/{portfolioId}?evaluationId=...&fingerprint=...`입니다. `dataMode=demo`가 없어 기존 portfolio page가 `EnterpriseCustomerPage` 분기를 선택했습니다. 이 분기 관찰은 실제 고객 연결 완료를 뜻하지 않습니다. 현재 서버의 DB와 인증 actor는 합성 fixture입니다.

확인한 제품 소스에서 `/portfolios/{portfolioId}` page는 `dataMode=demo`가 있을 때만 `/decision`으로 이동합니다. 실제 X01 `/portfolios/{portfolioId}/decision` page는 고정 평가 ID와 fingerprint를 검사하고 demo 평가 화면을 제공합니다. fixture의 올바른 주소는 `/enterprise/{organizationId}/portfolios/{portfolioId}/decision?dataMode=demo&evaluationId=...&fingerprint=...`입니다.

현재 Test 5 실행 중이므로 서버·fixture 소스는 수정하지 않았습니다. 부모 담당자가 소유 서버를 정상 종료한 뒤 fixture의 해당 주소 1줄만 수정하고 새 run ID로 재시작할 예정입니다. 제품 route, 저장 원문, 원래 ID와 fingerprint는 수정 대상이 아닙니다. 수정 후 J04의 X01 실제 진입·고정 이름·원참조를 다시 확인해야 합니다.
