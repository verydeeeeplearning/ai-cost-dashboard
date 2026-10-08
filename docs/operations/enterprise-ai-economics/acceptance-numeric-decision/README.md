# V3 숫자·V4 의사결정 독립 검증

고정 baseline 4100210013e64103328e4c6eef8b3bf8d2f8f419에서 V3 22개·V4 14개 원본 기준을 대사했습니다. 기준 판정은 **PASS 15 / PARTIAL 19 / UNRUN 2 / FAIL 0**입니다. 소유 6개 시험 파일의 최신 실행은 **22 PASS**이며 제품·공통 소스, 공식 CSV·진행표를 수정하지 않았습니다.

[기준별 원문·판정·한계](criterion-evidence.csv), [최신 시험별 증거](authoritative-tests.json), [검증 명령](verification.json), [원문·증거 SHA256](manifest.json)을 함께 확인합니다. 시험 통과를 36개 기준 전체 통과로 확대하지 않습니다.

기대값은 numeric-oracles.ts의 BigInt 정수·유리수·별도 정렬 JSON/Node sha256과 시험의 독립 상수·표로 계산합니다. 제품 engine·Decimal·canonical mapper는 예상값 생성에 사용하지 않습니다. 제품 함수의 실제값과 실제 HTTP·typed 저장소·동일 tx UoW·등록 감사·멱등 응답을 대사했습니다. TCA·측정 fixture는 이 worktree 내부 .data/observations-cross/UUID의 PGlite를 쓰며 프로젝트·예산 fixture도 전용 PGlite와 정상 migration을 사용합니다. 고객 자료·인증 actor는 합성이고 고객·운영 DB·실제 모델·외부 계약·배포·push를 호출하지 않았습니다.

실제 숫자와 저장 증거는 evidence/runtime에 있습니다. 교육비 54.5M→unknown/부분합54M, 호출22k·66M/11Mtoken·220k KRW, 초안14k/최종20k, 세 시도300원/유효결과1, PF-Q4 10M/7800분, 배부−300k/+300k, 잔여3M/전환6.1M, 승인1B/예약400M/잔여600M, 과거 JSONB·manifest·hash와 BudgetBaseline 불변을 포함합니다.

초기 RED는 시험의 잘못된 import·DTO·SQL 컬럼·명목 현금 enum·감사 action 가정과, 원문을 넘어선 reasonCode 필수 단정이었습니다. [초기 native 결과](evidence/owning-first.json), [단정 교정 전](evidence/owning-final.json), [교정 후 lifecycle 3 PASS](evidence/owning-reason-corrected.json)를 보존합니다. owning-final.json의 lifecycle 실패는 교정된 최신 3 PASS로 대체되며, 변경하지 않은 나머지 5개 파일은 해당 native 결과의 19 PASS가 유효합니다. 제품을 바꾸어 RED를 숨기지 않았습니다. 현금·공수 violated의 코드가 null인 관찰은 남기되 원문의 제약 ID·기간·한도·실제 합계와 별도 선택 사유로 판정합니다.

미실행 2개는 T01 구형 golden/hash와 G04 p99 TTFT·ITL 같은 원시 행입니다. PARTIAL의 남은 작업에는 GB/GiB, 구형 배부 보존, 가변 C(q) 전체 가격 연결, V11/V14 청구 facade·실현 카드, 합성 CSV 전체 계보, 고정 결정 target의 후속 및 새 검토 상태, 동일 지급 source 중복 연결이 있습니다. 기준안 누락은 실제 HTTP에서 일반 422를 반환하므로 명시적 미정 상태·다음 입력 안내의 전체 기준은 PASS로 기록하지 않았습니다.

재실행: verification.json의 소유 6개 경로에 pnpm exec vitest run을 실행하고 pnpm typecheck, 해당 소유 파일만 ESLint/Prettier, pnpm lint:arch를 실행합니다. 신규 runtime은 이 worktree의 .data/acceptance-numeric-decision/runtime에만 기록합니다. 보고서의 native 파일은 .gitattributes로 Git 개행 변환 없이 보존합니다. 통합·브라우저·고객 인수·운영 반영은 별도입니다.
