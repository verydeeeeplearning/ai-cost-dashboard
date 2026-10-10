const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')
const base = process.cwd(), source = path.join(base, 'output/dwi23-workspace-20261011')
const vite = require.resolve('vite', { paths: [path.dirname(require.resolve('vitest/package.json'))] })
const esbuild = createRequire(vite)('esbuild')
const variant = process.argv[2] ?? 'dwi21-browser-analysis'
if (!['dwi21-browser-analysis','dwi21-browser-analysis-final','dwi21-browser-analysis-verified'].includes(variant)) throw new Error('지정된 검증 경로가 아닙니다.')
const relativeOut = `docs/operations/enterprise-decision-workflow/implementation-20261010/native/${variant}`
const out = path.join(base,relativeOut)
if (fs.existsSync(out)) throw new Error('기존 브라우저 증거는 덮어쓰지 않습니다.')
fs.mkdirSync(out,{recursive:true})
esbuild.buildSync({entryPoints:[path.join(source,'entry.tsx')],bundle:true,format:'esm',platform:'browser',jsx:'automatic',outdir:out,tsconfig:path.join(base,'tsconfig.json'),alias:{'next/link':path.join(source,'link.tsx')},define:{'process.env.NODE_ENV':'"development"'},sourcemap:false})
let server = fs.readFileSync(path.join(source,'server.ts'),'utf8')
const replace = (before,after)=>{if (!server.includes(before)) throw new Error('시연 원본의 연결 지점을 확인해야 합니다.');server=server.replace(before,after)}
replace('const fixture = await createDecisionWorkspaceBrowserFixture()',"import { createDecisionAnalysisJobRoutes } from '../../src/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'\nconst fixture = await createDecisionWorkspaceBrowserFixture(true)\nconst analysis = createDecisionAnalysisJobRoutes(fixture.deps)")
replace('native/dwi23-browser',`native/${variant}`)
replace("'tca_evaluations', 'audit_events'","'tca_evaluations', 'audit_events', 'enterprise_workflow_records', 'enterprise_workflow_revisions', 'enterprise_analysis_job_results'")
replace("if (!route) return json({ code: 'NOT_FOUND' }, 404)",`if (url.pathname === base + '/analysis-jobs') route = req.method === 'GET' ? analysis.analysisJobsStatus : analysis.analysisJobsEnqueue
    const match = url.pathname.match(/\\/analysis-jobs\\/([a-f0-9-]+)(?:\\/(run|cancel))?$/)
    if (match) { params.jobId = match[1]!; route = match[2] === 'run' ? analysis.analysisJobsRun : match[2] === 'cancel' ? analysis.analysisJobsCancel : analysis.analysisJobsRead }
    if (!route) return json({ code: 'NOT_FOUND' }, 404)`)
esbuild.buildSync({stdin:{contents:server,resolveDir:source,sourcefile:'server-analysis.ts',loader:'ts'},bundle:true,format:'esm',platform:'node',packages:'external',outfile:path.join(out,'server.mjs'),tsconfig:path.join(base,'tsconfig.json'),alias:{'server-only':path.join(source,'server-only.mjs')}})
fs.copyFileSync(path.join(base,'src/app/fonts/PretendardVariable.woff2'),path.join(out,'font.woff2'))
fs.writeFileSync(path.join(out,'index.html'),'<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>고정 분석 · 실제 HTTP 합성 시연</title><link rel="stylesheet" href="/entry.css"><style>@font-face{font-family:PreviewPretendard;src:url(/font.woff2)}:root{--font-pretendard:PreviewPretendard}body{margin:0}</style></head><body><div id="root"></div><script type="module" src="/entry.js"></script></body></html>')
console.log('Compiled isolated analysis browser harness')
