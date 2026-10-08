# 실제 Next API 진입점과 공통 구성 검증

기준 HEAD는 `8c3207b1`이다. 실제 `src/app/api/.../route.ts`의 POST/GET export를 불러 실제 `enterprise-composition.ts`, UoW, 저장소를 실행했다. 정식 migration을 적용한 별도 disk PGlite와 합성 actor만 시험에서 주입했다. HTTP factory와 공통 구성은 대체하지 않았다.

한 시험 파일의 세 흐름이 PASS다.

- TC 미리보기 → 고정 → 같은 키 재전송 → 고정 조회 → CSV: 같은 fingerprint와 고정 `recognitionBasis`, 실제 저장 행 수를 대사했다.
- 고정 원장 조회: 고정 hash, 중복 query 400, 타 조직 404, 인증 부재 401 및 GET 전후 DB 불변을 확인했다.
- 현재 권리 회수: 제한 조회의 민감 결과 제거, CSV 403 및 기존 원장·TC 문서 bytes 불변을 확인했다.

첫 실행의 세 실패는 fixture의 `record.document`와 현재 권리 head 참조를 잘못 사용한 시험 오류였다. 제품 코드를 변경하지 않고 fixture 참조를 바로잡아 세 시험을 통과했다. 원래 실패 JSON/로그를 보존한다.

검증 명령은 `pnpm exec vitest run test/integration/http/enterprise-next-route-entry.test.ts --reporter=json --outputFile=.data/next-route-entry-composition/after-fixture-repair.json`, `pnpm typecheck`, 해당 시험 파일의 `eslint --max-warnings 0`, Prettier 및 `pnpm lint:arch`다. 모두 exit 0이다. [검증 범위](verification.json), [실제 결과](native/after-fixture-repair.json), [주입·DB·흐름](native/findings.json), [원문 bytes manifest](artifact-manifest.json)를 연결한다.

이 실행은 Web Request/Response로 실제 route entry를 호출한 증거다. 실행 중인 Next compiler/TCP 서버와 실제 인증을 검증한 증거는 별도로 필요하다. CUSTOMER-01~05는 보류한다. 시험 수를 전체 작업이나 수용 기준 완료로 환산하지 않는다. 공식 판정은 96 PASS / 0 FAIL / 84 PARTIAL을 유지한다.
