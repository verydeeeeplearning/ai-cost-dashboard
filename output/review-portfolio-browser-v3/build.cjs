const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')
const base = process.cwd()
const source = path.join(base, 'output/review-portfolio-browser-v3')
const out = path.join(
  base,
  'docs/operations/enterprise-decision-workflow/implementation-20261010/native/review-portfolio-browser-v3',
)
if (fs.existsSync(out)) throw new Error('기존 브라우저 증거를 덮어쓰지 않습니다.')
fs.mkdirSync(out, { recursive: true })
const esbuild = createRequire(
  require.resolve('vite', { paths: [path.dirname(require.resolve('vitest/package.json'))] }),
)('esbuild')
esbuild.buildSync({
  entryPoints: [path.join(source, 'entry.tsx')],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  jsx: 'automatic',
  outdir: out,
  tsconfig: path.join(base, 'tsconfig.json'),
  alias: { 'next/link': path.join(base, 'output/dwi23-workspace-20261011/link.tsx') },
  define: { 'process.env.NODE_ENV': '"development"' },
  sourcemap: false,
})
esbuild.buildSync({
  entryPoints: [path.join(source, 'server.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  packages: 'external',
  outfile: path.join(out, 'server.mjs'),
  tsconfig: path.join(base, 'tsconfig.json'),
  alias: { 'server-only': path.join(base, 'output/dwi23-workspace-20261011/server-only.mjs') },
})
fs.copyFileSync(
  path.join(base, 'src/app/fonts/PretendardVariable.woff2'),
  path.join(out, 'font.woff2'),
)
fs.writeFileSync(
  path.join(out, 'index.html'),
  '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>검토 요청·투자 조합 실제 SQL·HTTP 검증</title><link rel="stylesheet" href="/entry.css"><style>@font-face{font-family:FixturePretendard;src:url(/font.woff2)}:root{--font-pretendard:FixturePretendard}body{margin:0}button{font:inherit;padding:8px;margin:4px}</style><div id="root"></div><script type="module" src="/entry.js"></script></html>',
)
console.log('실제 제품 React·SQL·HTTP 검증 harness를 빌드했습니다.')
