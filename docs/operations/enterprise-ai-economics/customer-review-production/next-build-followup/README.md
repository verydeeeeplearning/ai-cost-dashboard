# J08 초기 경로의 최신 실제 Next build

기반2f795292에서 NEXT_DIST_DIR=.next-platform/integration-customer-review-proof pnpm exec next build --webpack을 실행했다. 실제 webpack compile은51초에 PASS했고 generated route types를 포함한 TypeScript는 UI 담당 negative fixture enterprise-ui-customer-preparation.test.ts:81의TS2345로 BLOCKED/exit1이다. 전체 build PASS가 아니다. 이전60f354b3의 전체 build PASS 증거는 그 source snapshot 그대로 유지한다.

자신의 build가 자동 추가한 generated include와 서식만 생긴 tsconfig는 실행 전clean 및 정확 diff를 확인하고 자동 config 바이트를 보존한 뒤 같은 git restore로 복원했다. 생성 타입을 검사에서 제외하거나 optional route context로 되돌리지 않았다. native 실행 로그/자동 config/생성validator와 SHA는 artifact-manifest.json에 있다. parent가 UI 소유 fixture 오류를 수정하고 있으며 root는 중복 편집하지 않는다.
