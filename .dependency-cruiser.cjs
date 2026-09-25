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
      name: 'not-to-unresolvable',
      comment: '해석할 수 없는 모듈을 가져오지 않는다.',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'not-to-dev-dep',
      comment: '실행 코드는 개발 의존성을 가져오지 않는다. 타입 전용 가져오기는 허용한다.',
      severity: 'error',
      from: { path: '^src/' },
      to: {
        dependencyTypes: ['npm-dev'],
        dependencyTypesNot: ['type-only'],
        pathNot: ['node_modules/@types/'],
      },
    },
  ],
  options: {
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
