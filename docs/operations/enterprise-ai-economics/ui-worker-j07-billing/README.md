# J07 청구 정정·선택 범위 비교 UI 증거

소유 구현 `bdab44b12f4a2f93f598ec7614c01f0649185afb`의 11파일을 parent billing 계약 `88094b0c3a0f5547d7f944b8a7c295257c9a9fac`에 연결했습니다. typed DTO를 import하며 UUID Idempotency-Key, 명시 replace, mapping CAS와 현재 head 비교를 사용합니다. 신규 제품 API·SQL·공통 root/shell 변경은 없습니다. 수신 전용 `39f2a001`은 parent 원본이므로 다시 cherry-pick하지 않습니다.

[최종 정정 증거](evidence/browser-final-r2/billing-scope/proof.json) · [비활성 writer](evidence/browser-disabled-r2/billing-scope/disabled-proof.json) · [390px 비교](evidence/browser-final-r2/billing-scope/comparison-mobile.png) · [공수 회귀](evidence/browser-measurement/evidence/repair-labor-corrected.json) · [품질 회귀](evidence/browser-measurement/evidence/repair-quality-corrected.json). 실제 Chromium이 webpack-compiled Next TCP/router/proxy·production UoW와 정식0045까지 migrated 격리 PGlite를 거쳤습니다. actor/조직/인증/청구 CSV/현재권리 제어·writer 설정은 합성 fixture이며 실제 고객 자료·승인·지급 증거가 아닙니다. 부모의 parser archive 5파일과 artifact hash가 byte-exact입니다.

취소 no-write, 반복클릭 POST1회, 교체 미동의409, 명시 교체와 review signal1회, mapping generation1→2, 청구25→30USD와 계획25USD/차이5USD, 새fingerprint·stale fingerprint409, 과거mapping hash 및 고정TC 불변, 동일키 replay, reload·뒤로가기·390px를 확인했습니다. 현재멤버 제거404는 화면 결과를 제거합니다. 현재source process 거부는 기존 계약의 VALIDATION_BLOCKED422이고 결과를 제거하며 현재read가 허용된 과거mapping GET200은 유지됩니다. 권리 복구 후30USD 비교가 돌아옵니다. 현재head가 바뀐 옛mapping의 비교는 BILLING_MAPPING_MISSING이며 옛 immutable mapping 자체를 수정하지 않습니다.

`wholeTca:false`·`saving:null`·성과/가치 미선택·실현 ROI 미산정·COUNTERFACTUAL_MISSING을 유지합니다. 선택 비용 차이를 전체 비용/절감/인과 효과로 승격하지 않습니다. 청구와 아래 공수·품질은 다른 서비스·정의이며 자동 결합하지 않습니다. 기존 공수·품질 실제 서버 preview/validate/confirm/정정/과거revision 불변과 browser측정계획 재방문을 별도 회귀로 확인했습니다.

소유30파일125시험, 실제 Chromium 고유3흐름(writer-off/청구정정/공수품질), 국소lint/format11파일, arch1682modules8707dependencies, typecheck·production build가 PASS입니다. build 후 `tsc --noEmit --incremental false`도 PASS입니다. 표준 typecheck는 먼저 ENOSPC로 증분 캐시 쓰기에 실패했고 타입 오류 없이 같은 검사에서 통과했습니다. 파일 삭제나 다른 세션 변경은 하지 않았습니다. 이전 성공main과 disabled/business counter·label·403오판 실패 원본을 함께 보존합니다. 비활성422는 완료 idempotency protocolrow1개를 남기지만 청구import/admission/head/mapping/audit business 저장은 없습니다. 전용3192 서버 정상종료/listener0이며 DB·cache·출력은 보존합니다.

원래32기준14PASS/12FAIL/6UNRUN과10여정8PASS/1FAIL/1UNRUN, acceptance/oracle 원문을 보존했습니다. J07 선택범위는 PASS이나 같은 청구서비스 성과/가치 연결과 원래 combined 여정의 새TC/Economic·보고manifest가 미검증이라 전체FAIL을 유지합니다. J08 전체UNRUN이며 새materials 계약 `e2b0bbe7`의 UI 후속을 이어갑니다. 전체55작업/180기준·실제고객 인수·운영 적용으로 확대하지 않습니다. 이전3186파일494180491바이트는 Git blob과 일치합니다.

[검증](verification-results.json) · [계약/파일](contract-sources.json) · [기준](criterion-results.csv) · [여정](journey-results.csv) · [원문 보존](original-words-guard.json) · [native 경로/hash](native-evidence-manifest.json)
