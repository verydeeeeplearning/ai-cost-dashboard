/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      comment: '순환 의존은 계층 경계를 무너뜨리므로 허용하지 않는다.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'domain-depends-on-domain-only',
      comment:
        'Domain 계층은 Domain 내부 모듈에만 의존한다. npm 패키지, Node 내장 모듈, 바깥 계층을 가져오지 않는다.',
      severity: 'error',
      from: { path: '^src/domain/' },
      to: { pathNot: '^src/domain/' },
    },
    {
      name: 'application-depends-on-inner-layers-only',
      comment: 'Application 계층은 Domain 계층과 Application 계층의 모듈에만 의존한다.',
      severity: 'error',
      from: { path: '^src/application/' },
      to: { pathNot: '^src/(domain|application)/' },
    },
    {
      name: 'infrastructure-not-to-outer-layers',
      comment: 'Infrastructure 계층은 Presentation 계층과 Next.js 라우트를 가져오지 않는다.',
      severity: 'error',
      from: { path: '^src/infrastructure/' },
      to: { path: '^src/(presentation|app)/' },
    },
    {
      name: 'presentation-uses-application-dtos-only',
      comment:
        'Presentation 계층은 Application 계층의 DTO로 데이터를 받는다. 따라서 Domain 계층, Infrastructure 계층, Next.js 라우트를 직접 가져오지 않는다.',
      severity: 'error',
      from: { path: '^src/presentation/' },
      to: { path: '^src/(domain|infrastructure|app)/' },
    },
    {
      name: 'db-packages-in-db-adapter-only',
      comment:
        'DB 패키지(drizzle-orm, pg, PGlite)와 연결 풀 수명 관리 패키지(@vercel/functions)는 DB 어댑터 폴더(src/infrastructure/db/)에서만 가져온다. 따라서 다른 계층과 어댑터는 포트와 DB 어댑터를 통해 DB에 접근한다.',
      severity: 'error',
      from: { path: '^src/', pathNot: '^src/infrastructure/db/' },
      to: {
        // pnpm의 실제 경로(node_modules/.pnpm/<패키지@버전>/node_modules/<패키지>/)도 node_modules/<패키지>/로 끝나므로, 같은 정규식으로 확인할 수 있다.
        path: 'node_modules/(drizzle-orm|pg|@types/pg|@electric-sql/pglite|@electric-sql/pglite-tools|@electric-sql/pglite-socket|@vercel/functions)/',
      },
    },
    {
      name: 'clerk-server-in-auth-adapter-only',
      comment: 'Clerk 서버 API는 인증 어댑터와 proxy.ts에서만 가져온다.',
      severity: 'error',
      from: { path: '^src/', pathNot: ['^src/infrastructure/auth/', '^src/proxy\\.ts$'] },
      to: {
        path: [
          'node_modules/@clerk/nextjs/dist/(types|esm|cjs)/(server/|webhooks\\.)',
          'node_modules/@clerk/backend/',
        ],
      },
    },
    {
      name: 'clerk-ui-in-app-only',
      comment: 'Clerk 화면 구성 요소와 번역은 App 계층에서만 가져온다.',
      severity: 'error',
      from: { path: '^src/', pathNot: '^src/app/' },
      to: {
        path: [
          'node_modules/@clerk/nextjs/dist/(types/index\\.d\\.ts|esm/index\\.js|cjs/index\\.js)',
          'node_modules/@clerk/localizations/',
        ],
      },
    },
    {
      name: 'api-client-in-app-only',
      comment: '플랫폼 API 클라이언트는 App 계층에서만 조립한다.',
      severity: 'error',
      from: { path: '^src/', pathNot: ['^src/app/', '^src/infrastructure/api-client/'] },
      to: { path: '^src/infrastructure/api-client/' },
    },
    {
      name: 'server-container-not-in-client',
      comment:
        '서버 구성 루트와 DB 모듈은 브라우저 번들에 포함될 수 있는 파일(Presentation, *-client.tsx, 브라우저 구성)에서 가져오지 않는다. dependency-cruiser는 파일 경로로만 규칙을 적용하므로, use client 지시문이 있는 나머지 파일은 server-only 패키지가 빌드 단계에서 확인한다.',
      severity: 'error',
      from: {
        path: [
          '^src/presentation/',
          '^src/app/.*-client\\.tsx$',
          '^src/app/(?:app|platform)-services\\.ts$',
        ],
      },
      to: {
        path: ['^src/infrastructure/config/server-container\\.ts$', '^src/infrastructure/db/'],
      },
    },
    {
      name: 'not-to-unresolvable',
      comment: '해석할 수 없는 모듈을 가져오지 않는다.',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'backup-tools-in-cli-only',
      comment: '백업·격리 복원 도구는 운영 CLI와 시험에서만 가져온다.',
      severity: 'error',
      from: { path: '^src/', pathNot: '^src/infrastructure/db/backup\\.ts$' },
      to: { path: '^src/infrastructure/db/backup\\.ts$' },
    },
    {
      name: 'not-to-dev-dep',
      comment:
        '앱 실행 코드는 개발 의존성을 가져오지 않는다. 타입 전용과 CLI 전용 백업 도구는 허용한다.',
      severity: 'error',
      from: { path: '^src/', pathNot: '^src/infrastructure/db/backup\\.ts$' },
      to: {
        dependencyTypes: ['npm-dev'],
        dependencyTypesNot: ['type-only'],
        pathNot: ['node_modules/@types/'],
      },
    },
  ],
  options: {
    // 화면 검사 도구의 복원용 소스 사본은 제품 모듈이 아니다.
    exclude: { path: '(^|/)\\.design-autopilot/' },
    doNotFollow: { path: ['node_modules'] },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types', 'typings'],
    },
  },
}
