import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const directory = fileURLToPath(new URL('.', import.meta.url))
const chapters = [
  [
    '01',
    '시작하기',
    '새 검토·기존안 재검토·승인 검토 중 시작 경로를 선택한다.',
    '방문자·작성 담당자',
    '검토 홈의 시작 위치를 확인한다.',
  ],
  [
    '02',
    '화면 이해하기',
    '현재 조직·주 메뉴·분석 도구·공통 문맥을 구분한다.',
    '전체 사용자',
    '현재 작업과 자료 기준을 확인한다.',
  ],
  [
    '03',
    '업무와 조건 입력하기',
    '견적 방식·대상 업무·기간별 수요를 입력한다.',
    '작성 담당자',
    '대상 업무의 입력 상태와 후보 비교 진입을 확인한다.',
  ],
  [
    '04',
    '모델과 공급 대안 비교하기',
    '모델·공급 가격·GPU 후보를 비교하고 선택한다.',
    '작성 담당자·기술 검토자',
    '적용한 업무와 계산 가능한 대안을 확인한다.',
  ],
  [
    '05',
    '비용과 개선 검토하기',
    '최초 기준과 현재 선택을 구분하고 개선 설정을 검토·채택한다.',
    '작성 담당자',
    '채택된 설정과 비용 범위를 확인한다.',
  ],
  [
    '06',
    '저장·검토·승인하기',
    '프로젝트와 저장한 계산 결과를 확인하고 예산을 승인한다.',
    '편집자·예산 승인자',
    '승인 대상이 확인한 고정 실행인지 확인한다.',
  ],
  [
    '07',
    '실적과 변경 확인하기',
    '승인 예산·실제 기간·실적을 비교하거나 새 비교안을 만든다.',
    '예산 승인자·관리자·편집자',
    '실적 권한과 모델 변경 권한을 구분한다.',
  ],
  [
    '08',
    '분석 도구와 문제 해결',
    '추가 기능을 사용하고 입력·자료·권한의 확인 위치를 찾는다.',
    '전체 사용자',
    '상태별 다음 행동과 관련 장으로 이동한다.',
  ],
].map(([id, title, goal, audience, result]) => ({ id, title, goal, audience, result }))
const definitions = [
  ['S01', '01', '검토 홈의 빈 검토', '/', '공개', ['새 검토', '기존안 재검토', '저장 결과 검토']],
  ['S02', '01', '명시적으로 연 예시', '/?example=1', '공개 예시', ['예시 표시', '입력', '결과']],
  [
    'S03',
    '02',
    '주 메뉴와 펼친 분석 도구',
    '/',
    '공개/테스트 조직',
    ['조직·문맥', '주 메뉴 6개', '분석 도구 5개'],
  ],
  [
    'S04',
    '03',
    '견적 방식과 대상 업무 선택',
    '/workloads',
    '공개 예시',
    ['견적 방식', '대상 업무', '기간별 직원 수'],
  ],
  [
    'S05',
    '03',
    '대상 업무의 수요 입력',
    '/workloads',
    '공개 예시',
    ['인원·참여율', '요청·토큰', '입력 상태'],
  ],
  [
    'S06',
    '03',
    '후보 비교가 가능한 부분 입력',
    '/workloads',
    '공개 예시',
    ['대상 업무', '참고 비용 조건', '후보 비교'],
  ],
  [
    'S07',
    '03',
    '최초 기준의 확인',
    '/workloads',
    '공개 예시',
    ['현재 선택', '확인 대상', '기준 설정'],
  ],
  ['S08', '04', '모델 후보 표', '/models', '공개 예시', ['검색·조건', '가격·성능', '공급 가격']],
  [
    'S09',
    '04',
    '유효한 점의 성능 그래프',
    '/models',
    '공개 예시',
    ['선택 지표', '가격 축', '점·표의 근거'],
  ],
  [
    'S10',
    '04',
    '자료 미확인 후보',
    '/models',
    '공개 예시',
    ['자료 상태', '적용 가능한 대안', '다음 행동'],
  ],
  [
    'S11',
    '04',
    'GPU 하드웨어 비교',
    '/hardware',
    '공개 예시',
    ['비교 조건', '운영점', '업무 적용'],
  ],
  [
    'S12',
    '04',
    'API 후보를 적용한 뒤',
    '/models',
    '공개 예시',
    ['적용 업무', '선택한 공급 가격', '조합 확인'],
  ],
  ['S13', '05', '업무별 조합과 비용', '/mix', '공개 예시', ['현재 선택', '비교 기준', '금액 범위']],
  ['S14', '05', '개선안 미리보기', '/experiments', '공개 예시', ['설정', '변경 영향', '채택']],
  [
    'S15',
    '05',
    '개선 설정을 채택한 결과',
    '/mix',
    '공개 예시',
    ['채택 상태', '현재 비용', '기준과 비교'],
  ],
  [
    'S16',
    '06',
    '프로젝트 저장',
    '/mix',
    '테스트 조직·편집자',
    ['조직·프로젝트', '검토안 이름', '저장 실행'],
  ],
  [
    'S17',
    '06',
    '저장한 개정과 계산 결과',
    '/projects/{projectId}/scenarios/{scenarioId}',
    '테스트 조직·프로젝트 조회',
    ['저장 버전', '계산 실행', '보고서'],
  ],
  [
    'S18',
    '06',
    '승인 검토와 확인',
    '/calculations/{runId}/report',
    '테스트 조직·예산 승인',
    ['승인 대상', '기간·통화·범위', '승인 확인'],
  ],
  [
    'S19',
    '07',
    '실적·변경 진입',
    '/projects/{projectId}/actuals',
    '테스트 조직·역할별',
    ['프로젝트', '승인 예산', '권한별 영역'],
  ],
  [
    'S20',
    '07',
    '예산 기간의 실제 날짜 지정',
    '/projects/{projectId}/actuals',
    '테스트 조직·예산 승인/실적 권한',
    ['예산 기간', '실제 날짜', '대응 확인'],
  ],
  [
    'S21',
    '07',
    '예산 대비 실적 결과',
    '/projects/{projectId}/actuals',
    '테스트 조직·실적 조회',
    ['자료 상태', '차이와 조건', '현재 근거'],
  ],
  [
    'S22',
    '07',
    '결과 확인과 내려받기',
    '/projects/{projectId}/actuals',
    '테스트 조직·실적 조회',
    ['현재 조회', '확인 필요', '다운로드'],
  ],
  [
    'S23',
    '07',
    '모델·가격 변경의 새 비교안',
    '/projects/{projectId}/actuals',
    '테스트 조직·검토안 작성',
    ['원본', '변경 내용', '새 비교안'],
  ],
  [
    'S24',
    '08',
    '빈 그래프와 확인 안내',
    '/models',
    '공개 예시',
    ['이유', '확인할 위치', '다음 행동'],
  ],
]
const screenshots = definitions.map(([id, chapterId, title, path, audience, labels]) => ({
  id,
  chapterId,
  title,
  path,
  audience,
  status: id === 'S04' ? 'captured_design_sample' : 'planned',
  annotations: labels.map((label, index) => ({
    number: index + 1,
    label,
    action: '',
    expectedResult: '',
    bounds: null,
  })),
}))
const sample = screenshots.find(({ id }) => id === 'S04')
sample.capture = {
  source: 'https://ai-cost-dashboard-six.vercel.app/workloads',
  capturedAt: '2026-10-03',
  viewport: { width: 1440, height: 1000 },
  clip: { x: 240, y: 88, width: 1156, height: 536 },
  image: 'assets/workloads-design.png',
  width: 1156,
  height: 536,
  inputState:
    '전사 도입 계획·생산성·운영 선택. 수요 미입력이며 운영에 저장하지 않은 촬영용 화면이다.',
}
sample.annotations = [
  {
    number: 1,
    label: '견적 방식',
    action: '전사 도입 계획 또는 업무 단위 견적을 선택한다.',
    expectedResult: '선택한 방식의 업무와 수요 입력 항목이 표시된다.',
    bounds: { x: 32, y: 166, width: 420, height: 70 },
    badge: { x: 475, y: 178 },
  },
  {
    number: 2,
    label: '대상 업무',
    action: '입력하고 비교할 업무를 선택한다.',
    expectedResult: '해당 업무의 수요·요구 조건 입력 영역이 표시된다.',
    bounds: { x: 32, y: 314, width: 420, height: 70 },
    badge: { x: 475, y: 326 },
  },
  {
    number: 3,
    label: '기간별 직원 수',
    action: '해당 기간의 직원 수를 입력하고 다른 기간도 같은 기준으로 확인한다.',
    expectedResult:
      '수요 입력의 인원 기준이 준비된다. 참여율·요청·토큰 조건은 다음 설명에서 입력한다.',
    bounds: { x: 674, y: 420, width: 132, height: 58 },
    badge: { x: 651, y: 432 },
  },
]
const diagrams = [
  ['D01', '전체 검토 흐름', 6, '장별 시작 위치와 현재 단계를 이해한다.'],
  ['D02', '조직·프로젝트·검토안·저장 결과', 5, '현재 조직과 작업 문맥을 구분한다.'],
  ['D03', 'API·GPU 비교 경로', 7, '같은 업무 수요에서 적용 경로를 선택한다.'],
  ['D04', '개선 미리보기와 채택', 5, '확인한 설정을 명시적으로 채택한다.'],
  ['D05', '편집값·저장 실행·승인 예산', 6, '승인 대상이 저장한 실행과 같은지 확인한다.'],
  ['D06', '예산·기간·실적 비교', 6, '기간·통화·비용 범위·자료 상태를 맞춰 비교한다.'],
].map(([id, title, maxNodes, message]) => ({
  id,
  title,
  maxNodes,
  message,
  status: id === 'D01' ? 'rendered_design_sample' : 'designed',
}))
const storyboard = {
  schemaVersion: 1,
  title: 'AI 비용 의사결정 대시보드 사용자 가이드',
  stage: 'design_preview',
  date: '2026-10-03',
  style: {
    status: 'confirmed',
    selected: 'application',
    confirmedAt: '2026-10-03',
    source: 'src/presentation/styles/tokens.css',
    tokens: {
      paper: '#f3f4f6',
      surface: '#ffffff',
      ink: '#121519',
      muted: '#5f6670',
      line: '#dcdfe4',
      accent: '#5847d6',
      accentWeak: '#eeecfd',
      accentInk: '#3f30b8',
    },
    fontStack:
      'Pretendard, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif',
    fontSource: 'application_system_stack',
  },
  chapters,
  screenshots,
  diagrams,
  annotationContract: {
    numbering: 'reset_per_screenshot',
    defaultCount: 3,
    maxCount: 5,
    origin: 'image_top_left',
    desktop: 'image_left_explanation_right',
    mobile: 'image_above_explanation_below',
  },
}
writeFileSync(resolve(directory, 'storyboard.json'), JSON.stringify(storyboard, null, 2) + '\n')

const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character],
  )
const picture =
  'data:image/png;base64,' +
  readFileSync(resolve(directory, sample.capture.image)).toString('base64')
const workflowSteps = [
  ['01', '검토 홈', '방문자·작성 담당자', '검토 목적과 시작 위치를 정한다.'],
  ['03', '업무·조건', '작성 담당자', '대상 업무의 수요와 요구 조건을 입력한다.'],
  ['04', '대안 비교', '작성 담당자·기술 검토자', '같은 업무에서 모델·API·GPU 대안을 선택한다.'],
  ['05', '비용·개선', '작성 담당자', '기준과 현재 비용을 비교하고 개선 설정을 채택한다.'],
  ['06', '검토·승인', '편집자·예산 승인자', '저장한 계산 결과를 확인하고 승인 예산을 정한다.'],
  [
    '07',
    '실적·변경',
    '실적 권한 보유자·편집자',
    '실적을 비교하거나 변경 내용으로 새 검토안을 만든다.',
  ],
]
const workflowSvg = `<svg class="workflow-svg" viewBox="0 0 960 600" role="img" aria-labelledby="workflow-title workflow-desc"><title id="workflow-title">검토안 작성에서 승인·실적 확인까지의 전체 흐름</title><desc id="workflow-desc">검토 홈, 업무·조건, 대안 비교, 비용·개선, 검토·승인, 실적·변경 순서다. 각 단계 옆에 담당 역할과 확인할 결과를 표시한다. 현재 대표 시안은 두 번째 업무·조건 단계다. 단계를 선택하면 관련 장으로 이동한다.</desc><defs><marker id="workflow-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill="#5f6670"/></marker></defs><rect width="960" height="600" fill="#f3f4f6"/>${workflowSteps
  .slice(0, -1)
  .map(
    (_, index) =>
      `<line x1="224" y1="${100 + index * 92}" x2="224" y2="${108 + index * 92}" stroke="#5f6670" stroke-width="1.5" marker-end="url(#workflow-arrow)"/>`,
  )
  .join('')}${workflowSteps
  .map(([chapterId, title, audience, result], index) => {
    const y = 24 + index * 92
    const focal = index === 1
    return `<a href="#chapter-${chapterId}" aria-label="${index + 1}단계 ${title} 설명으로 이동"><rect x="48" y="${y}" width="352" height="72" rx="6" fill="${focal ? '#5847d6' : '#ffffff'}" stroke="${focal ? '#5847d6' : '#dcdfe4'}"/><text x="68" y="${y + 24}" font-size="12" fill="${focal ? '#ffffff' : '#5f6670'}">${index + 1}단계${focal ? ' · 대표 화면' : ''}</text><text x="68" y="${y + 51}" font-size="20" font-weight="600" fill="${focal ? '#ffffff' : '#121519'}">${title}</text></a><text x="432" y="${y + 24}" font-size="13" fill="#5f6670">${audience}</text><text x="432" y="${y + 51}" font-size="16" fill="#121519">${result}</text>`
  })
  .join(
    '',
  )}<text x="48" y="584" font-size="13" fill="#5f6670">실적 조회는 실적 권한·승인 예산·기간 대응을 확인한 뒤 진행한다.</text></svg>`
const rectangle = ({ number, label, bounds, badge }, prefix) =>
  `<g class="annotation ${number === 1 ? 'is-active' : ''}" data-number="${number}" role="button" tabindex="0" aria-label="${number}번 ${escape(label)} 설명" aria-pressed="${number === 1}"><rect x="${bounds.x - 6}" y="${bounds.y - 6}" width="${bounds.width + 12}" height="${bounds.height + 12}" rx="5"/><circle cx="${badge.x}" cy="${badge.y}" r="17"/><text x="${badge.x}" y="${badge.y}" text-anchor="middle" dominant-baseline="central">${number}</text><title>${prefix} ${number}번 ${escape(label)}</title></g>`
const annotatedImage = (prefix) =>
  `<div class="annotated-image"><img src="${picture}" width="1156" height="536" alt="업무·조건에서 견적 방식과 대상 업무를 선택하고 기간별 직원 수를 입력하는 실제 앱 화면"/><svg viewBox="0 0 1156 536" role="group" aria-labelledby="${prefix}-title ${prefix}-desc"><title id="${prefix}-title">업무·조건의 설명 영역 3개</title><desc id="${prefix}-desc">1번 견적 방식, 2번 대상 업무, 3번 기간별 직원 수를 같은 번호의 설명과 연결한다.</desc>${sample.annotations.map((value) => rectangle(value, prefix)).join('')}</svg></div>`
const chaptersHtml = chapters
  .map(
    (chapter) =>
      `<section id="chapter-${chapter.id}" class="chapter"><div class="eyebrow">${chapter.id} · ${escape(chapter.audience)}</div><h2>${escape(chapter.title)}</h2><p>${escape(chapter.goal)} ${escape(chapter.result)}</p><ul class="scene-list">${screenshots
        .filter((shot) => shot.chapterId === chapter.id)
        .map(
          (shot) =>
            `<li><span>${shot.id}</span><div><strong>${escape(shot.title)}</strong><p>${shot.annotations.map(({ number, label }) => `${number}. ${escape(label)}`).join(' · ')}</p></div><small>${shot.status === 'captured_design_sample' ? '대표 화면 확보' : '촬영 예정'}</small></li>`,
        )
        .join('')}</ul></section>`,
  )
  .join('')
const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><title>HTML 사용자 가이드 · 설계 시안</title><link rel="icon" href="data:,"/><style>
:root{--paper:#f3f4f6;--surface:#fff;--ink:#121519;--muted:#5f6670;--line:#dcdfe4;--accent:#5847d6;--accent-weak:#eeecfd;--accent-ink:#3f30b8;--focus:#5847d6;font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif;color:var(--ink);background:var(--paper);font-size:16px;line-height:1.65}*{box-sizing:border-box}body{margin:0}a{color:inherit;text-underline-offset:4px}button{font:inherit;cursor:pointer}button:focus-visible,a:focus-visible,[role=button]:focus-visible{outline:3px solid #3f30b8;outline-offset:4px}.skip{position:fixed;top:-80px;left:20px;z-index:20;background:white;padding:10px}.skip:focus{top:10px}.shell{display:grid;grid-template-columns:220px minmax(0,1fr);max-width:1680px;margin:auto}.toc{height:100vh;position:sticky;top:0;padding:30px 22px;border-right:1px solid var(--line);background:var(--surface)}.toc strong{display:block;font-size:19px;line-height:1.45}.toc p{font-size:13px;color:var(--muted)}.toc summary{display:none}.toc nav{display:grid;gap:4px}.toc a{font-size:14px;text-decoration:none;padding:9px 7px;border-left:3px solid transparent}.toc a[aria-current=location]{border-color:var(--accent);font-weight:700;color:var(--accent-ink);background:var(--accent-weak)}main{min-width:0;padding:48px clamp(20px,4vw,64px) 80px}.eyebrow{font-size:13px;letter-spacing:.05em;color:var(--muted);font-weight:700}h1{font-size:38px;line-height:1.35;letter-spacing:-.03em;margin:12px 0 20px}h2{font-size:25px;line-height:1.4;margin:9px 0 18px}h3{font-size:19px;margin:0 0 10px}.lead{max-width:780px;font-size:18px}.status{padding:14px 18px;border:1px solid var(--line);border-left:4px solid var(--ink);background:var(--surface);font-size:14px}.status strong{margin-right:10px}.metrics{display:flex;gap:24px;flex-wrap:wrap;color:var(--muted);font-size:14px;margin:24px 0}.flow-nav{list-style:none;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:28px 0;padding:0}.flow-nav a{display:block;padding:14px;border:1px solid var(--line);background:var(--surface);text-decoration:none;font-size:14px}.flow-nav span{display:block;font-size:12px;color:var(--muted)}.chapter{scroll-margin-top:24px;border-top:1px solid var(--line);padding-top:32px;margin-top:46px}.sample{scroll-margin-top:24px;margin:46px 0;padding:26px;background:var(--surface);border:1px solid var(--line)}.sample-head{display:flex;justify-content:space-between;align-items:center;gap:16px}.plain-button{padding:8px 13px;border:1px solid var(--line);border-radius:6px;background:white;white-space:nowrap}.sample-grid{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:20px;align-items:start;margin-top:20px}.annotated-image{position:relative;min-width:0}.annotated-image img{display:block;width:100%;height:auto;border:1px solid var(--line)}.annotated-image svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}.annotation{cursor:pointer;pointer-events:all}.annotation rect{fill:transparent;stroke:#5f6670;stroke-width:2.5;vector-effect:non-scaling-stroke}.annotation circle{fill:white;stroke:#5f6670;stroke-width:2.5;vector-effect:non-scaling-stroke}.annotation text{font-size:22px;font-weight:700;fill:var(--ink)}.annotation.is-active rect{stroke:var(--accent);stroke-width:3.5;fill:#5847d60d}.annotation.is-active circle{fill:var(--accent);stroke:var(--accent)}.annotation.is-active text{fill:white}.explanations{display:grid;gap:10px}.explanation{width:100%;text-align:left;display:block;padding:14px;border:1px solid var(--line);border-radius:6px;background:#fff;color:var(--ink);line-height:1.6}.explanation[aria-pressed=true]{border:2px solid var(--accent);padding:13px;background:var(--accent-weak)}.explanation strong{display:flex;align-items:center;gap:8px;font-size:15px}.number{display:inline-grid;place-items:center;min-width:26px;height:26px;border:1px solid var(--ink);border-radius:50%;font-size:13px}.explanation .action,.explanation .result{display:block;font-size:14px;margin-top:10px}.result{color:var(--muted)}figcaption{font-size:13px;color:var(--muted);margin-top:13px}.scene-list{list-style:none;margin:20px 0;padding:0;border-top:1px solid var(--line)}.scene-list li{display:grid;grid-template-columns:48px minmax(0,1fr) 84px;gap:12px;padding:14px 0;border-bottom:1px solid var(--line);align-items:start}.scene-list li>span{font-size:13px;color:var(--muted)}.scene-list p{margin:4px 0 0;font-size:14px;color:var(--muted)}.scene-list small{font-size:12px;color:var(--muted)}.diagram-list{display:grid;gap:12px}.diagram-spec{display:grid;grid-template-columns:56px minmax(0,1fr) 140px;gap:16px;border:1px solid var(--line);background:var(--surface);padding:16px}.diagram-spec p{margin:5px 0;font-size:14px;color:var(--muted)}.diagram-spec small{font-size:12px;color:var(--muted)}details.note{padding:16px 0;border-bottom:1px solid var(--line)}details.note summary{cursor:pointer;font-weight:700}table{border-collapse:collapse;width:100%;font-size:14px;margin:20px 0}th,td{border-bottom:1px solid var(--line);padding:12px;text-align:left;vertical-align:top}th{background:var(--surface)}footer{border-top:1px solid var(--line);padding-top:22px;font-size:13px;color:var(--muted)}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}dialog{width:min(1480px,95vw);max-height:94vh;padding:18px;border:1px solid var(--line);border-radius:8px;overflow:auto}dialog::backdrop{background:#15191fb0}.dialog-head{display:flex;align-items:center;justify-content:space-between;gap:20px;margin-bottom:18px}.dialog-explanation{min-height:62px;padding:12px;border-left:3px solid var(--accent);margin:20px 0;background:var(--paper)}
.workflow-figure{margin:24px 0}.diagram-container{width:100%;max-width:100%;min-width:0;overflow-x:auto;border:1px solid var(--line)}.workflow-svg{width:100%;min-width:960px;display:block}.workflow-svg a:focus-visible{outline:3px solid var(--accent-ink);outline-offset:3px}@media print{.diagram-container{overflow-x:visible}.workflow-svg{min-width:0}.workflow-figure{break-inside:avoid}}
.zoom-viewport{overflow:auto;max-height:62vh}.zoom-viewport .annotated-image{min-width:1156px}.zoom-help{font-size:13px;color:var(--muted);margin:0 0 12px}
@media(max-width:1150px){.sample-grid{grid-template-columns:minmax(0,1fr)}.explanations{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:960px){.shell{display:block}.toc{position:static;height:auto;border-right:0;border-bottom:1px solid var(--line);padding:18px 20px}.toc strong{font-size:17px}.toc summary{display:block;cursor:pointer;margin:10px 0}.toc details:not([open]) nav{display:none}.toc nav{grid-template-columns:repeat(2,minmax(0,1fr))}main{padding:30px 18px 56px}h1{font-size:29px}.sample{padding:18px}.sample-head{align-items:start}.explanations{grid-template-columns:1fr}.flow-nav{grid-template-columns:repeat(2,minmax(0,1fr))}.scene-list li{grid-template-columns:38px minmax(0,1fr)}.scene-list small{grid-column:2}.diagram-spec{grid-template-columns:42px minmax(0,1fr)}.diagram-spec small{grid-column:2}table{font-size:13px}th,td{padding:8px}}@media print{:root{background:white}body{font-size:11pt}.shell{display:block}.toc,.skip,.plain-button,.flow-nav{display:none}main{padding:0}h1{font-size:24pt}.status{font-size:10pt}.chapter,.sample{break-inside:avoid}.sample-grid{grid-template-columns:1fr}.explanations{grid-template-columns:1fr}.explanation{break-inside:avoid}.annotated-image{width:100%}.scene-list,.diagram-list{break-inside:auto}details.note>*{display:block!important}dialog{display:none!important}a{color:#111;text-decoration:none}.diagram-spec{break-inside:avoid}footer{font-size:9pt}}
</style></head><body><a class="skip" href="#content">본문으로 이동</a><div class="shell"><aside class="toc"><strong>AI 비용 의사결정<br/>사용자 가이드</strong><p>구성·화면 설명의 설계 시안<br/>2026-10-03</p><details open><summary>목차 열기·닫기</summary><nav aria-label="가이드 목차"><a href="#overview" aria-current="location">전체 설계</a><a href="#sample">번호 설명의 대표 시안</a>${chapters.map(({ id, title }) => `<a href="#chapter-${id}">${id} ${escape(title)}</a>`).join('')}<a href="#diagrams">SVG 도식 설계</a><a href="#roles">역할·상태 안내</a></nav></details></aside><main id="content"><header id="overview"><div class="eyebrow">USER GUIDE · DESIGN PREVIEW</div><h1>검토안을 처음 만들고<br/>승인·실적까지 확인한다.</h1><p class="lead">현재 무엇을 작성하는지, 무엇을 비교하고 저장하는지, 다음으로 어떤 행동을 해야 하는지를 화면과 설명으로 안내한다.</p><p class="status"><strong>구조 검토용 시안</strong>본문 전체와 촬영 화면은 제작 예정이다. 실제 캡처 1개의 번호·설명·확대를 먼저 검토한다. 기존 앱의 색상·서체를 적용했으며 전체 흐름의 대표 SVG를 포함했다.</p><div class="metrics"><span>장 8개</span><span>촬영 계획 24개</span><span>도식 설계 6개</span><span>대표 화면 1개 확보</span></div><ol class="flow-nav" aria-label="기본 사용 흐름">${[
  ['01', '검토 홈'],
  ['03', '업무·조건'],
  ['04', '대안 비교'],
  ['05', '비용·개선'],
  ['06', '검토·승인'],
  ['07', '실적·변경'],
]
  .map(
    ([id, title], index) =>
      `<li><a href="#chapter-${id}"><span>STEP ${index + 1}</span>${title}</a></li>`,
  )
  .join(
    '',
  )}</ol></header><section id="sample" class="sample" aria-labelledby="sample-heading"><div class="sample-head"><div><div class="eyebrow">대표 시안 · S04</div><h2 id="sample-heading">화면의 번호와 설명을 연결한다.</h2></div><button type="button" id="open-zoom" class="plain-button">화면 확대</button></div><p>견적 방식과 대상 업무를 선택한 뒤 기간별 인원 기준을 입력하는 초기 화면이다. 원본 화면의 내용을 바꾸지 않고 설명 영역만 표시했다.</p><div class="sample-grid"><figure style="margin:0">${annotatedImage('sample')}<figcaption>실제 앱의 2026-10-03 캡처다. '전사 도입 계획'·'생산성·운영'을 선택했으며 수요는 입력 전이다. 번호를 선택하면 오른쪽 또는 아래의 같은 설명을 강조한다.</figcaption></figure><div class="explanations" aria-label="화면 번호별 설명">${sample.annotations.map(({ number, label, action, expectedResult }) => `<button type="button" class="explanation" data-number="${number}" aria-pressed="${number === 1}"><strong><span class="number">${number}</span>${escape(label)}</strong><span class="action">${escape(action)}</span><span class="result">확인할 결과: ${escape(expectedResult)}</span></button>`).join('')}</div></div><p class="sr-only" role="status" id="annotation-status">1번 견적 방식 설명을 선택했다.</p></section>${chaptersHtml}<section id="diagrams" class="chapter"><div class="eyebrow">도식의 메시지와 범위</div><h2>SVG는 관계·선택·상태를 설명한다.</h2><p>기존 앱의 색상·서체를 적용한 전체 검토 흐름이다. 단계를 선택하면 관련 장으로 이동한다. 작은 화면에서는 도식 영역을 가로로 이동해 전체 내용을 확인한다.</p><figure class="workflow-figure"><div class="diagram-container">${workflowSvg}</div><figcaption>D01 · 현재 대표 화면은 업무·조건이다. 담당 역할과 확인할 결과를 함께 읽는다.</figcaption></figure><div class="diagram-list">${diagrams.map(({ id, title, maxNodes, message }) => `<article class="diagram-spec"><span>${id}</span><div><strong>${escape(title)}</strong><p>${escape(message)}</p></div><small>최대 ${maxNodes}개 노드<br/>${id === 'D01' ? '대표 SVG 작성' : '상세 제작 예정'}</small></article>`).join('')}</div></section><section id="roles" class="chapter"><div class="eyebrow">내용 작성 기준</div><h2>역할과 자료 상태를 함께 설명한다.</h2><p>로그인 여부·현재 조직·역할에 따라 수행할 수 있는 작업이 달라진다. 실적 권한이 없는 편집자에게는 모델·가격·조건의 재검토 경로를 안내한다. 앱이 표시한 미확인 상태를 성공이나 비용 0으로 바꾸어 설명하지 않는다.</p><div style="overflow-x:auto"><table><thead><tr><th>기본 역할</th><th>작성·조회</th><th>승인·실적</th></tr></thead><tbody><tr><td>조회자</td><td>프로젝트·저장 결과 조회</td><td>기본 역할에 승인·실적 조회가 포함되지 않는다.</td></tr><tr><td>편집자</td><td>검토안 작성·개정 저장</td><td>기본 역할에 실적 조회가 포함되지 않는다.</td></tr><tr><td>예산 승인자</td><td>프로젝트·저장 결과 조회</td><td>예산 승인·실적 조회</td></tr><tr><td>조직 관리자</td><td>조직·검토안·자료 준비</td><td>예산 승인·실적 조회/관리</td></tr></tbody></table></div><details class="note"><summary>그래프가 비어 있을 때의 안내</summary><p>업무 수요·양수 혼합 단가·선택 지표·검색 조건을 확인한다. 가격과 성능 자료가 함께 준비되지 않은 후보는 표에서 상태와 다음 행동을 확인한다.</p></details><details class="note"><summary>편집값과 승인 예산이 다른 이유</summary><p>현재 편집 중인 값과 과거에 승인한 저장 실행은 다른 대상이다. 확인한 실행의 보고서를 다시 열고 승인 대상·기간·통화·비용 범위를 대조한다.</p></details><details class="note"><summary>실적 자료가 준비되지 않았을 때의 안내</summary><p>현재 조직·프로젝트·실적 권한·승인 예산·실제 날짜의 기간 대응을 확인한다. 없음·부분·미배분·0·조회 실패를 구분하고 자료 준비 또는 조회 조건을 확인한다.</p></details></section><footer><p>이 파일은 HTML 사용자 가이드의 설계 시안이다. 전체 사용자 가이드 본문·24개 화면 촬영·SVG 도식의 완성본과 구분한다. 이미지와 화면 좌표는 별도 스토리보드에서 관리하며 이 HTML에는 대표 캡처를 포함해 단독으로 열 수 있다.</p><a href="https://ai-cost-dashboard-six.vercel.app/" target="_blank" rel="noopener noreferrer">실제 앱을 별도 창에서 열기</a></footer></main></div><dialog id="zoom-dialog" aria-labelledby="zoom-heading"><div class="dialog-head"><h2 id="zoom-heading" style="margin:0">S04 · 업무와 조건 입력하기</h2><button type="button" id="close-zoom" class="plain-button">확대 닫기</button></div><p class="zoom-help">확대한 화면은 가로·세로로 이동해 확인한다. 번호를 선택하면 아래에 해당 설명이 표시된다.</p><div class="zoom-viewport">${annotatedImage('zoom')}</div><p id="zoom-explanation" class="dialog-explanation"></p></dialog><script>
const explanationData=${JSON.stringify(sample.annotations.map(({ number, label, action, expectedResult }) => ({ number, label, action, expectedResult }))).replaceAll('<', '\\u003c')};const status=document.getElementById('annotation-status');const zoom=document.getElementById('zoom-dialog');const opener=document.getElementById('open-zoom');function selectAnnotation(number){document.querySelectorAll('.annotation,.explanation').forEach(element=>{const selected=Number(element.dataset.number)===number;element.classList.toggle('is-active',selected);element.setAttribute('aria-pressed',String(selected))});const item=explanationData.find(item=>item.number===number);status.textContent=number+'번 '+item.label+' 설명을 선택했다.';document.getElementById('zoom-explanation').textContent=number+'번 '+item.label+' · '+item.action+' 확인할 결과: '+item.expectedResult;}document.querySelectorAll('.annotation,.explanation').forEach(element=>{element.addEventListener('click',()=>selectAnnotation(Number(element.dataset.number)));if(element.classList.contains('annotation'))element.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();selectAnnotation(Number(element.dataset.number))}})});opener.addEventListener('click',()=>{zoom.showModal();document.getElementById('close-zoom').focus()});document.getElementById('close-zoom').addEventListener('click',()=>zoom.close());zoom.addEventListener('close',()=>opener.focus());selectAnnotation(1);const tocDetails=document.querySelector('.toc details');const narrowScreen=matchMedia('(max-width:960px)');const updateToc=()=>{tocDetails.open=!narrowScreen.matches};updateToc();narrowScreen.addEventListener('change',updateToc);const links=Array.from(document.querySelectorAll('.toc nav a'));if('IntersectionObserver'in window){const observer=new IntersectionObserver(entries=>{const visible=entries.filter(entry=>entry.isIntersecting).sort((a,b)=>a.boundingClientRect.top-b.boundingClientRect.top);if(visible.length){const id=visible[0].target.id;links.forEach(link=>{if(link.hash==='#'+id)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current')})}},{rootMargin:'-8% 0px -65% 0px'});document.querySelectorAll('header[id],section[id]').forEach(section=>observer.observe(section));}
</script></body></html>`
writeFileSync(resolve(directory, 'design-preview.html'), html + '\n')
console.log(
  JSON.stringify({
    chapters: chapters.length,
    screenshots: screenshots.length,
    diagrams: diagrams.length,
    sample: sample.id,
    bytes: Buffer.byteLength(html),
  }),
)
