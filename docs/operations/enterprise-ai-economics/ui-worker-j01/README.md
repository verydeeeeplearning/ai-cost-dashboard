# J01 고정 공개 API 두 후보의 실제 브라우저 인수

소유 구현 `c487d8bb4cea8307dab458ac5cabdc829a4565bb`(13파일), 공통 타입 수리 `60f354b36c990b7c90ce9eaa5022221876a2efbc`, P17 독립 검증 `84a5601dc1f2a7364562aa12fd1e9c9adc7d5e9a`를 사용했습니다. parent가 이미 소유한 공통 receiving-only `999a778d`/`0e92992e`는 다시 cherry-pick하지 않습니다.

J01은 PASS입니다. 기존 P17 endpoint와 typed 공개 가격 DTO로 S03/S04에서 문의20,000건·입력40,000,000/출력10,000,000 토큰의 합성 가정을 두 독립 서버 원장/TC에 저장했습니다. 21/270 USD는 직접비 부분금액이며 전체TCA unknown, 공수/retry/지역/적용일/품질 미입수·선택조건을 유지합니다. 수량 정정 후 다른 수량의 비교는 보류합니다. 신규 제품 endpoint는 없습니다.

[브라우저 증거](evidence/browser-final/public-api-candidates/proof.json) · [같은2만문의 화면](evidence/browser-final/public-api-candidates/same-20000-desktop.png) · [모바일 화면](evidence/browser-final/public-api-candidates/mobile-viewport.png). 취소/no-write·반복클릭1write·저장/재방문·정정10.5USD/이전run불변·현재process403/read마스킹/복구·뒤로가기·390px/가로넘침없음을 확인했습니다. 실제 Chromium 요청은 webpack-compiled Next route.ts/router/proxy와 production composition/factory/UoW 및 migrated PGlite를 거칩니다.

기존 OpenRouter 공개 응답39,266바이트/hash를 변경 없이 사용했습니다. 모델·원문단가·단위·raw hash는 고정 공개 자료입니다. 발행/승인·E02 권리 허용/철회·조직/actor·capture 시계·사용량은 합성입니다. 실제 이용권/최초 수집일/지역exact는 미확인입니다. 실제 청구·완전비용·실현절감·모델 호출·실인증·운영/고객연동으로 확대하지 않습니다.

소유28파일121시험, J01 Chromium1건, 기존 실제Next HTTP3건, 국소lint/format13파일, arch1636modules/8417dependencies, 생성된Next typecheck·production build·build후typecheck 모두 PASS입니다. build는 해당 process DB/Clerk env를 비운 로컬 검증입니다. 전용3192 서버 정상exit0/listener0, DB/cache/output 보존입니다.

32기준 원문/판정14PASS·12FAIL·6UNRUN을 보존합니다. compound 전체인수를 승격하지 않습니다. 여정은 J01만 FAIL→PASS, 합계8PASS·1FAIL·1UNRUN입니다. 기존 보고3,046파일은 Git blob/바이트 일치 확인했습니다. 최초 strict boundary name400, 기존 표시 기대 차이, Next 시험 플래그 누락(skip3), 초기 타입 진단과 정상 결과를 모두 보존했습니다.

남은 것은 J07 billing 비교 HTTP, J08 전체 저장/혼합/재계산 및 실제고객 연동입니다. 새 J08 저장leaf `2f795292`는 이 J01 checkpoint 이후 받은 별도 후속입니다. J08 whole acceptance는 UNRUN을 유지합니다. 전체55작업/11화면/180기준 인수 완료로 표현하지 않습니다.

[검증표](verification-results.json) · [파일/계약](contract-sources.json) · [원문 보존](original-words-guard.json) · [native hash/경로](native-evidence-manifest.json)
