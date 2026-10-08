# 미등록 공개 binding의 HTTP 오류 계약

독립 증거 `e0ff115e`를 `e19160b9`로 통합했다. 신규 source와 보고·native 파일 96개의 Git blob bytes/SHA256이 원래 manifest와 일치했다. [원래 보고서](../evidence-contract-correction/README.md)는 49 PASS / 5 FAIL과 실제 fixture Next TCP → PostgreSQL 15 PASS를 보존한다. 동일 키 `503→403→403` 및 허용 대조 `503→201→201`은 호출자가 새 transaction을 여는 재요청 증거다. 공통 UoW 자동 재시도를 구현한 결과가 아니다.

새 검증을 현재 통합 코드에서 실행하자 2 PASS / 3 FAIL이었다. 이전 UUID 조회 전 guard가 500/22P02를 막았지만 `VALIDATION_REQUIRED` 409를 반환해 선언된 미등록 binding 404와 달랐다. 원래 domain에서 허용된 public catalog text ID는 그대로 두고, 실제 source/applicability UUID로 채택되지 않은 참조를 SQL 전에 `NOT_FOUND`로 거부하도록 맞췄다. 유효한 UUID 사슬은 실제 strict reader와 현재 권리를 계속 확인한다. 민감 참조 값을 오류 응답에 넣지 않는다.

worker의 신규 HTTP 5개 기대값과 원래 보고서는 변경하지 않았다. 자체 unit/DB의 이전 409 기대값만 최종 404 계약에 맞췄다. 최종 HTTP5 + unit7 + DBnegative1 = 13 PASS이며, 기존 provider8 + 현재 source권리5 = 13 PASS다. 두 실행의 고유 여섯 파일 26 PASS이고 모든 process exit는 0이다. typecheck, 변경·신규 8TS scoped ESLint warning0, Prettier 및 architecture(1627 modules/8336 dependencies)도 통과했다.

[native manifest](artifact-manifest.json)는 현재 실패와 최종 결과·HTTP findings의 원문 bytes를 연결한다. 기존 e0ff/69661030/d4 보고서와 기존 UI 증거를 재작성하지 않았다. 공개 원문·catalog 값·합성 권리 표식·fixed capture 사슬을 보존했다. provider offering/평가/독립 가격/승인 모델 전체와 latest whole gate는 여전히 미완료다. 공식 180은 96 PASS / 0 FAIL / 84 PARTIAL을 유지한다. 실제 고객과 운영 DB는 보류다.
