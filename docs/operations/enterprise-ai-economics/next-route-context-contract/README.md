# Next 공개 경로의 필수 문맥 계약

Next가 생성한 검증 타입은 두 번째 인자의 `params: Promise<...>`를 요구한다. 내부 `RouteHandler`의 선택적 문맥이 공개 export까지 전파되어 worker의 실제 compiled Next 경로에서 TS2344 9개가 발생했다. 원본 [실패 기록](native/worker-red-errors.json)을 보존한다.

`NextRouteHandler`는 필수 문맥을 받는다. Enterprise·플랫폼 composition의 실제 전달 함수와 catalog·health·webhook entry가 이 계약으로 내부 핸들러를 호출한다. 내부 핸들러는 기존 선택적 문맥을 유지한다. 타입 단언, 생성 코드 수정, 검사 제외는 추가하지 않았다.

실제 `next build --webpack`은 컴파일·생성 타입 검사·29개 정적 페이지 생성까지 exit 0이다. 같은 생성 타입을 포함한 `pnpm typecheck`, 변경 ESLint 경고 0, 아키텍처 검사도 통과했다. TC 저장·조회·CSV, 현재 승인·예산, 원문 보존의 실제 Next export/production composition/PGlite 회귀가 통과했다. 정확한 파일·시험 수는 [검증 기록](verification.json)에 있다.

빌드 당시 작업 폴더에는 아직 검증 중인 J08 공통 파일도 있었다. 이 커밋은 Next 타입 수정만 포함하며 J08 저장 인수 완료를 주장하지 않는다. 실제 Clerk·고객 연결·독립 PostgreSQL 경합·전체 55개 작업과 180개 기준은 별도 검증이다. Next가 추가한 전용 빌드 폴더 include는 빌드 증거 수집 뒤 원래 설정으로 복원한다.
