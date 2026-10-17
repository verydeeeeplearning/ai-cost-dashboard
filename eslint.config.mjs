import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // 사용자 입력을 HTML로 삽입하지 않는다(2B 보안 S4). 문구는 React의 텍스트 출력으로만 표시한다.
    // eslint-config-next는 react 플러그인을 files의 파일 형식에만 정의하므로, 같은 파일 형식에 react/no-danger 규칙을 적용한다.
    files: ['**/*.{js,jsx,mjs,ts,tsx,mts,cts}'],
    rules: { 'react/no-danger': 'error' },
  },
  globalIgnores([
    // 보존한 검증 도구·생성 번들과 고정 아카이브는 실행·hash 검증으로 대사합니다.
    'output/**',
    'src/infrastructure/enterprise/archives/**',
    'src/infrastructure/tca/archives/**',
    'src/infrastructure/import/archives/**',
    '**/.design-autopilot/**',
    '_DELETE_REVIEW/**',
    '.data/**',
    '.next/**',
    '.next-platform/**',
    '.playwright-cli/**',
    'output/playwright/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    'coverage/**',
    'playwright-report/**',
    'test-results/**',
    'test-results-platform/**',
    'sources/**',
    // 실행 증거의 생성 번들은 원본 해시로 대사하며 제품 소스 검사는 그대로 유지한다.
    'docs/operations/enterprise-decision-workflow/implementation-20261010/native/**',
    // 원본 SHA로 검증하는 생성 validator·컴파일·실행 증거 사본을 보존한다.
    'docs/operations/enterprise-ai-economics/resume-20261010/native/main-reuse-browser-cache/**',
    'docs/operations/enterprise-ai-economics/resume-20261010/native/main-reuse-static-preview/**',
    'output/main-ui-reuse-20261010/build-preview.cjs',
    'output/main-ui-reuse-20261010/migrate-tabs.cjs',
    'output/main-ui-reuse-20261010/serve-ui.cjs',
    // 별도 합성 DB의 브라우저 검증 도구·생성 번들은 소스 해시와 실행 증거로 확인한다.
    'output/dwi23-workspace-20261011/**',
    'docs/operations/enterprise-decision-workflow/implementation-20261010/native/dwi23-browser/**',
    'docs/operations/enterprise-decision-workflow/implementation-20261010/native/dwi23-browser-review/**',
    'docs/operations/enterprise-decision-workflow/implementation-20261010/native/dwi23-browser-review-final/**',
    'docs/operations/enterprise-decision-workflow/implementation-20261010/native/dwi23-browser-verified/**',
    'docs/operations/enterprise-decision-workflow/implementation-20261010/native/dwi23-browser-theme/**',
    'docs/operations/enterprise-decision-workflow/implementation-20261010/native/dwi17-browser-reconciliation/**',
    'docs/operations/enterprise-decision-workflow/implementation-20261010/native/dwi21-browser-analysis/**',
    'docs/operations/enterprise-decision-workflow/implementation-20261010/native/dwi21-browser-analysis-final/**',
    'docs/operations/enterprise-decision-workflow/implementation-20261010/native/dwi21-browser-analysis-verified/**',
    // 별도 hash 검사로 고정하는 분석 엔진 원본입니다.
    'src/infrastructure/enterprise/archives/decision-analysis-b03f.mjs',
    'docs/operations/enterprise-ai-economics/customer-review-production/next-build-followup/native/validator.ts',
    'docs/operations/enterprise-ai-economics/evidence-contract-correction/evidence/native-next/compile-proof/compiled-route.js',
    'docs/operations/enterprise-ai-economics/evidence-contract-correction/evidence/provider/run-provider.cjs',
    'docs/operations/enterprise-ai-economics/evidence-d4-reverify/evidence/next/proof/next-compiled-route.js',
    // UI worker의 원본 label 계측 스크립트는 manifest bytes로 검증합니다.
    'docs/operations/enterprise-ai-economics/ui-worker-j07-j08-native/evidence/inspect-label.cjs',
  ]),
])

export default eslintConfig
