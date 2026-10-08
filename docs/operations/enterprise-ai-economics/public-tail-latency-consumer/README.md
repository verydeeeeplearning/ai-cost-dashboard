# 공개 고정 p99의 application 소비

기존 R3 parser/adapter와 G04 exact 비교 engine을 수정하지 않고 일반 `ReviewEnterprisePublicObservations`에 선택적인 TTFT/ITL 한도 소비를 연결했다. 고정 reader는 154개 원문 행의 전체 canonical JSON/ID/hash를 기존 R3 strict parser와 대사한다. 기존 한도 없는 응답의 selection에서는 내부 tail projection을 제거해 원래 wire 범위를 보존한다.

선택된 행마다 원문 조건·동일 행 p99·단위·원시 필드·고정 표본 normalizedHash와 기준을 함께 반환한다. 평균/중앙값/TPOT나 단위 없는 p99를 한도 비교에 쓰지 않는다. 서로 다른 행의 tail을 거부하고 parser 근거 없는 legacy 행은 VALIDATION_REQUIRED다. 공동 통과율은 null, 고객 품질 확인은 false이며 공개 권리 unconfirmed와 합성 표식은 그대로 보존한다. 실제 번들 reader는 syntheticDependency:false다. 별도 합성 reader를 쓰는 시험은 true로 표시한다.

최초 import 경로 오류와 동작 RED0PASS3FAIL을 보존했다. 새3 + 기존 공개 적용3 = 6PASS, 타입·소유/공통9TS ESLint warning0·architecture·기존engine artifacts PASS다. 합성900ms/80000us의 엄격 위반과 완화 한도 충족, 실제154→64/90의 단위 미확인 p99 null, 고정 row hash 전체를 대사했다. [원문 manifest](artifact-manifest.json)에 연결한다. 원래 R3 파일과 공개 원문을 바꾸지 않았다.

이 체크포인트는 application 소비다. HTTP 한도 전달, typed 저장·TC Input7/Result3·보고서·UI와 전체 G04 인수는 후속이다. 실제 공개 p99 충족이나 고객 실측으로 확대하지 않는다. 공식180은 96PASS/0FAIL/84PARTIAL을 유지한다.
