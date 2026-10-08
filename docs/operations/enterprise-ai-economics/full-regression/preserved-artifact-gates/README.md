# 보존 증거와 제품 검사 대상

기준은 e2b0bbe76b0c42b283ffd7c682f5fb2514f8a9a7이다. 전체 lint의 323 오류는 4개 원본 생성 validator·컴파일 사본·증거 runner에 있었다. 제품 코드 오류는 0개였다. 원본 사본 4개만 ESLint 대상에서 제외하고, 기존 SHA로 보존하는 native/evidence/artifacts 폴더와 정확한 원본 보고서·봉인 engine 경로만 Prettier에서 제외했다. runtime 소스·test 제외·coverage 기준은 변경하지 않았다. 새 pnpm lint exit0(기존 282 warnings), pnpm format:check exit0, pnpm check:static exit0이다. 현재 TC·과거 engine·billing parser artifact 검사도 유지한다.

첫 전체 coverage(maxWorkers1)는 21:24:51~21:56:44 UTC 실행 중 collection에 20분 넘게 출력 변화가 없어 소유 coordinator82580/worker74980만 종료했다. 원인은 확정하지 않았다. exit -1과 중단 이유를 함께 보존하며 전체 회귀/coverage PASS로 표시하지 않는다. 소스2891개는 전부 동일했다. 같은 legacy source reader는 독립 실행에서 10PASS/33.37초, coverage 활성 단독 실행에서도 10PASS이다. 단독 coverage의 exit1은 전체 계층 기준에 못 미치는 진단 범위이며 전체 gate 결과가 아니다. 기존 보고서3개도 원본 bytes로 유지했다. 이후 이전 전체 실행과 같은 maxWorkers2로 다시 실행한다.

J08 PostgreSQL 독립 세션은 Docker Desktop engine API/_ping HTTP500으로 container ID를 받지 못해 UNRUN이다. 다른 컨테이너·서비스를 재시작하지 않았다. 실제 고객·인증·운영은 보류다. J08 소유18/관련169과 material native61/source24 blob 검증은 별도 완료 증거이며 전체55/180 완료를 뜻하지 않는다. 최신 전체와 UI 새 전달 후 gate는 남아 있다. 원래180은 현재96PASS/0FAIL/84PARTIAL을 유지한다.

manifest의 gzip 항목은 압축 해제 bytes/hash까지 보존한다. native 결과는 재작성·포맷하지 않는다.
