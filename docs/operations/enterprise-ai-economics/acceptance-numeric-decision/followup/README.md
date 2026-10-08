# V3·V4 후속 독립 검증

이 보고서는 5f8f955의 36개 판정을 보완한다. 이전 커밋의 52개 파일과 공식 CSV는 바이트 그대로 보존했다. 신규 제품 구현은 없으며 신규 시험·fixture·이 보고서만 추가했다.

신규 7파일 16시험과 관련 기존 3파일 15시험은 PASS다. typecheck, 소유 파일 ESLint(max-warnings0), 소유 파일 서식, lint:arch(1544 modules/7777 dependencies), Graft map도 PASS다. 이전 22개 owning 시험은 이전 증거를 보존하며 이번에 다시 실행했다고 표시하지 않는다.

T01·T06·G16·C05·EE-SYS-08을 추가로 닫아 36개 기준은 PASS20/PARTIAL15/UNRUN1이다. 판정과 원문 oracle, 실제·기대·단위·상태·남은 경계는 criterion-evidence.csv/json에 있다. 실제 고객 인수는 모든 기준에서 UNRUN이다.

- T01: 공개 고정 workbook/catalog를 실제 DB에서 읽는 계산7건의 독립 canonical SHA가 기존 엔진1.2.0 golden과 같다. 합성5개 비용 합18000USD도 별도 정수식과 같다. 7개 golden run을 저장했다고 주장하지 않는다.
- T06: 구형0가중치50/50과 단독100을 유지하고 신규weighted는0/0·미배부100이다.
- G16: q·검수·재시도·수요가 다른48개 금전 C(q)를 독립 BigInt 식으로 대사했다. 결과는 conditional_cost/scenario_range이며 실현 ROI가 아니다.
- C05: 실제 청구/portfolio 최신 head 갱신 후 같은 DB의 저장 run·예산·승인·고정 평가 참조/hash/bytes가 같다.
- EE-SYS-08: 실제 HTTP로 만든 두 배정에서 동일 지급 원천의 재전송·개정은1회, 다른 배정·금액 변경은 거부한다. cashPaid25와 한도/잔여를 분리하며 계약·지급은 demo/hypothesis 합성이다.

V14는 실제 합성20→22USD 청구 head 교체와 명시적인 후속 신호 호출의1신호·1감사 및 불변 bytes까지 검증했다. 청구 confirm 직후 자동신호는0이다. 이 증거를 동일 tx 자동 callback 연결로 확대하지 않는다. 8bfac331은 git show로 읽었으며 제품 commit을 가져오거나 helper를 실행하지 않았다. V11 브라우저·typed billing projection/facade와 V14 동일 tx 연결은 통합 의존성이다.

EE-DATA-07은 실제 CSV 노동/품질 preview→validate→confirm의 SHA/capture/원량과160000/154800/5200분을 보존했다. quality14k/SLO19k의 주변 값은 joint 미입수로 남는다. 7절 계약·효과 CSV까지 한 coupled dataset으로 검증한 것이 아니므로 PARTIAL이다.

generic422, 고정evaluation review target404, p99 필드 유실, rate 단위 계약 부재는 repair-proposals.md에 요청·응답·원문 기대·소유파일과 함께 기록했다. mechanical probe PASS가 해당 전체 수용 기준 PASS를 뜻하지 않는다.

초기 실패 로그는 신규 fixture UUID·period·unit 및 query 타입 오류를 보존한다. 이를 제품 요구사항의 RED 또는 제품 수정 GREEN으로 표시하지 않는다. evidence는 원본 bytes이며 덮어쓰거나 formatter를 적용하지 않는다. manifest.json과 verify.py가 로컬·Git index bytes를 대사한다.

재현: manifest의 source_sha256 키에 있는 7개 .test.ts를 pnpm exec vitest run에 넘긴다. 보고서 검증은 python -X utf8 docs/operations/enterprise-ai-economics/acceptance-numeric-decision/followup/verify.py로 실행한다.
