import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const base = `Use case: ui-mockup. Produce a high-fidelity Korean enterprise decision-support WEB APP DESIGN, not a marketing site, illustration or poster. Render only the UI edge-to-edge. The reference image is the approved visual system: preserve its navy #0b2a4f navigation, blue #0052a4 active controls, cool gray #f2f4f7 ground, white surfaces, Pretendard-like Korean sans, fine borders, compact clear table hierarchy and standard web controls. Adapt composition to the screen's job below; do not repeat the reference's content or giant dashboard number. No photography, ornamental imagery, new logo, glass, gradients, neon or promotional claims. Product name: 'AI 비용 의사결정 대시보드'. Six navigation areas: 전사 현황 / 업무·안건 / 대안·비용 / 자원·계약 / 투자·승인 / 실적·근거. Always show a readable badge '합성 시연 데이터'. Every value is a synthetic design example. Show source assumptions and missing data honestly. Unknown is '미확인' or '미산정', never zero. Display KRW as comma-formatted numbers with 원 consistently. Distinguish draft, frozen review, selection and actual approval. Do not invent verified ROI, executed payment, observed savings, customer names/logos or actual contract facts. No unrequested data or percentages. Standard labeled buttons, filters, tabs, tables and accessible state text. Primary action clear and singular; secondary actions visually quieter. Crisp alignment, generous grouping space, readable Korean body at about16 CSS px, table text at least14px. All source/evidence text is explicitly synthetic; no fake PDFs shown as real evidence. Use the exact numbers and status meanings provided below. Preserve the screen title and key status text accurately.`

const definitions = [
  [
    'S01',
    '전사 현황',
    '전사 현황',
    '2026년 4분기 · 초기 실증 투자',
    `This is the review-work landing screen. A restrained header and a dominant TABLE of decisions needing attention, not KPI cards. Filters for 검토 상태, 담당 역할 and 기한 directly above the table. One main row '초기 실증 투자 묶음' with current B+C+S, 11,000,000원, 150시간, status '예산 1,000,000원 초과', action '투자 검토 열기'. Budget context 10,000,000원 and engineer capacity160시간. Candidate count: 실증 후보3건, 공통 기반1건; not4 independent business projects. Below, two concise follow-up rows 'B 품질 기준 정의' and '공통 기반 용량 자료 연결', both 미확인. Right-hand narrow detail of the selected investment bundle: 검토 중 / 승인 전 / 품질 자료 확인 필요. No overall enterprise ROI.`,
    '투자 검토 열기',
    'DEMO-PF-Q4-r1',
    'S08·S10',
  ],
  [
    'S02',
    '업무 상세',
    '업무·안건',
    '2026년 4분기 · B 초기 실증',
    `Title '사내 문서 검색'. Service detail, not an investment matrix. Use a clear two-column workspace: left two-thirds is purpose, owner role '업무 책임자', work definition and linked decision list; right one-third is scope and dependencies. Purpose '사내 문서를 찾아 근거와 함께 답변합니다'. Definition status '완료·품질 기준 정의 필요'. Linked decision 'B 초기 실증 검토'. Planned direct additional cash5,000,000원, engineer80시간. Dependency '공통 평가 기반 S 필요' with S3,000,000원/40시간 shown as separately shared, not included in B's5,000,000원. Tabs 개요 / 업무 단계 / 연결 안건 / 자원·계약. Primary '안건 열기', secondary '업무 매핑 확인'. Show mapping status '연결 범위 확인 필요' and current operation '관측 자료 미입수'.`,
    '안건 열기',
    'DEMO-PF-Q4-r1',
    'S03·S05·S06·S07',
  ],
  [
    'S03',
    '안건 비교',
    '대안·비용',
    '2026년 4분기 · 신규 실증의 추가 현금',
    `Title '사내 문서 검색 실증 대안 비교'. Two wide aligned comparison columns '보류' and 'B 실증 + 공통 기반 S'. Left baseline: 신규 실증 지출0원, 기존 업무 원가 미확인. Right: B direct5,000,000원 + S shared3,000,000원 = 추가 현금8,000,000원; engineer120시간. Do not call this total TCA or cash savings. Rows: 적용 범위, 초기 추가 현금, 엔지니어 시간, 품질 기준, 공통 기반, 확인할 자료. Quality definition is 미확인 for the pilot. A muted warning '기존 업무 원가와 품질이 확인되지 않아 전체 경제성 결론은 보류합니다'. Bottom condition summary and source drawer trigger. Primary '비교안 미리보기', return '투자 조합으로 돌아가기'. State '현재 편집값'; frozen portfolio is not changed automatically.`,
    '비교안 미리보기',
    'DEMO-PF-Q4-r1',
    'S04·S05·S07·S08',
  ],
  [
    'S04',
    '비용과 결과',
    '대안·비용',
    '2026년 4분기 · B 직접 현금 계획',
    `Title 'B 실증 비용 명세'. A practical cost-ledger workspace. Top segmented selector 현금 / 기간 원가, 현금 selected. Table: 초기 설정2,000,000원; Q4 서비스3,000,000원; 직접 현금 합계5,000,000원. Separate muted row '공유 기반 S3,000,000원 · 별도 원천 · 배부 미정'. Right source inspector shows '가상 지급 일정', dates2026-10 through2026-12, all 합성 가정. A lower distinct section '아직 계산할 수 없는 항목': 인력 원가 미확인 / 기간 원가 미산정 / 전체 TCA 미산정 / 결과당 비용 미산정. Engineer80시간 is a quantity only, not a paid cost. Primary '근거 열기'. No assertion that5million is complete TCA.`,
    '근거 열기',
    'DEMO-B-CASH-r1',
    'S03·S07·S08',
  ],
  [
    'S05',
    '업무 운영',
    '업무·안건',
    '월간 문의 초안 운영 · 별도 범위',
    `Title '문의 초안 업무 운영'. Prominent inline scope notice '초기 투자와 별도의 월간 운영 예시입니다'. Workflow step TABLE: 기존 직접 처리8분/건; AI 초안 검토3분/건; 채택 후 수정3분/건; 미채택 직접 처리8분/건. Input above: 고유 문의20,000건, 재시도10%, API호출22,000회, 초안 채택률70%, 추가 운영80시간. Side-by-side compact outcomes: 기존2,666.7시간 / 변경2,580시간 / 순시간86.7시간 확보. Direct note '현금 절감이 아닙니다. 품질 동일성은 가정입니다.' Sensitivity row '채택률60%이면80시간 증가'. Lower tabs 업무 단계 / 수요 정책 / 재투입 계획. Show demand-limit handling choices 대기·대체 and redeployment '계획만 작성 · 실행 미확인'. Primary '변경안 미리보기'. Do not sum these monthly hours into the Q4 investment horizon.`,
    '변경안 미리보기',
    'DEMO-OPS-MONTH-r1',
    'S02·S03·S10',
  ],
  [
    'S06',
    '공유 자원',
    '자원·계약',
    '2026년 4분기 · 공통 기반 S',
    `Title '공통 평가 기반 S'. Resource and allocation workspace. Source strip: 초기 추가 현금3,000,000원 / 엔지니어40시간 / 한 번만 구축. Simple semantic dependency relationship from B 사내 문서 검색 and C 개발 업무 지원 to one S, not an elaborate network illustration. Main table consuming services B and C: 사용량 미입수, 배부 기준 미정, 배부액 미산정. Summary '원천 비용3,000,000원 · 배부 미정' not an arbitrary50/50 split. Right constraint panel '운영 용량 확인 필요', '배부 변경은 전사 지출 감소가 아닙니다'. Lower compare area 공통 유지 / 일부 전용 / 종료 영향, values unknown unless supplied. Primary '영향 비교', related links 비용 명세 / 계약 조건 / 투자 조합.`,
    '영향 비교',
    'DEMO-PF-Q4-r1',
    'S04·S07·S08',
  ],
  [
    'S07',
    '계약과 현금',
    '자원·계약',
    '2026년 10월~12월 · B 가상 지급 조건',
    `Title 'B 실증 계약·현금 계획'. Status '계약 가정 · 체결 전'. Main horizontal cash timeline and aligned table: 10월 초기설정2,000,000원 + 서비스1,000,000원 =3,000,000원; 11월 서비스1,000,000원; 12월 서비스1,000,000원; Q4 계획 지급 합계5,000,000원. S shared construction is explicitly excluded. Right terms panel: 계약 기간2026-10-01~2027-01-01, 해지 조건 미확인, 갱신 조건 미확인, 잔여 의무 확정 불가. Selector '전환 시점' and button '전환 시점 비교'; current scene shows no confident savings. A separate row '기간 원가: 정책 확인 필요'. Bottom follow-up checklist '해지 조건 확인', '중복 운영 기간 확인'. No actual paid stamp.`,
    '전환 시점 비교',
    'DEMO-B-CASH-r1',
    'S04·S08·S09',
  ],
  [
    'S08',
    '투자 조합',
    '투자·승인',
    '2026년 4분기 · 초기 실증 투자',
    `Title 'AI 투자 배분 검토'. Reproduce approved constraints-first layout. Candidate table A 상담 초안 실증4,000,000원60시간 unselected; B 사내 문서 검색5,000,000원80시간 selected; C 개발 업무 지원3,000,000원30시간 selected; S 공통 평가 기반3,000,000원40시간 selected exactly once, B and C depend onS. Current total11,000,000원/150시간. Budget10,000,000원, capacity160시간, warning '예산1,000,000원 초과'. Saved A+C+S10,000,000원/130시간. Quality status '품질 자료 확인 필요'. Primary '검토안 고정'.`,
    '검토안 고정',
    'DEMO-PF-Q4-r1',
    'S03·S04·S06·S07·S09',
  ],
  [
    'S09',
    '검토와 승인',
    '투자·승인',
    '2026년 4분기 · 고정 조합 A+C+S',
    `Title '고정 투자안 검토'. Review a SAVED alternative A+C+S, not the current B+C+S. Cash10,000,000원 / engineer130시간; budget10,000,000원 /160시간. State '고정 검토 · 선택 초안 · 승인 전'. Main column has selection rationale textarea and selected items A/C/S with respective4m/3m/3m and60/30/40h; a clear note '품질 미확인 · 프로젝트 예산 미연결'. Right column separate actions: 조합 선택 이유 기록 (primary), 투자 한도 승인 (disabled with '승인 조건 확인 필요'), 프로젝트 예산 연결 (secondary), 가치 확인 (separate unavailable state). Include subtle alert '조합을 고정해도 예산 승인·자원 배정은 실행되지 않습니다'. No approved tick/stamp. Return '편집 조합과 차이 보기'.`,
    '조합 선택 이유 기록',
    'DEMO-PF-Q4-r1',
    'S08·S10',
  ],
  [
    'S10',
    '실적과 후속',
    '실적·근거',
    '2026년 4분기 · B 계획과 자료 준비',
    `Title '실적 자료와 후속 검토'. Status '실행 전 · 자료 미입수'. Tabs 청구 / 공수 / 품질 / 가치 / 후속 확인. Main readiness table: B 현금 계획5,000,000원 versus 실제 청구 미입수 and 차이 미산정; engineer 계획80시간 versus 관측 미입수. Do not show zero actuals or5million savings. Right measurement plan: 품질 정의 필요, 자료 담당 역할 재무·업무 담당, 첫 확인일 미정. Central empty-data region with primary '자료 등록' and secondary '측정 계획 작성'. Below a meaningful review-condition list for 기한 도래, 품질 기준, 자료 정정, states 판단 자료 필요. Follow-up action '새 평가 만들기' clearly does not overwrite original fixed review.`,
    '자료 등록',
    'DEMO-B-CASH-r1',
    'S01·S03·S08·S09',
  ],
  [
    'S11',
    '고객 제공 조건',
    '업무·안건',
    '고객 AI 상품 예시 · 별도 서비스 기간',
    `Title 'AI 상품 제공 조건'. Visible scope note '초기 실증 투자와 별도의 상품 경제성 예시입니다'. Left labeled form: 고객군 예시 고객군, 제공 단위 유효 완료1건, 가상 가격600원/건, 예상 유효 완료30,000건, 지원·환불 조건 미확인. Main comparison: 전체 서비스 비용9,000,000원, 결과당 비용300원, 예상 수익18,000,000원, 범위 내 차액9,000,000원. Never call this operating profit or realized ROI. Right state '수요·가격 모두 합성 가정 · 실매출 없음'. Tabs 요금·한도 / 원가·지원 / 품질 조건. Primary '제공 조건 비교', quiet links 비용 명세 / 계약 조건 / 안건으로 돌아가기.`,
    '제공 조건 비교',
    'DEMO-P-PRODUCT-r1',
    'S03·S04·S07',
  ],
]

const stateDefinitions = [
  [
    'K01',
    '빈 상태',
    'S01',
    '전사 현황',
    `Title '전사 투자 검토'. No investment bundle has been created. Retain the normal product shell, organization scope and synthetic badge. Main meaningful empty area: '검토할 투자 묶음이 없습니다', explanatory sentence '기간과 한도를 정하고 투자 후보를 추가합니다'. Primary '새 투자 묶음 만들기', secondary text action '합성 예시로 둘러보기'. Do not fill dashboard with0원 cards or invented projects. Include a short three-item preview of what users will enter: 검토 기간 / 예산·인력 한도 / 투자 후보. No illustrations.`,
  ],
  [
    'K02',
    '불러오기와 평가 처리',
    'S08',
    '투자·승인',
    `Use the approved portfolio shell, but current evaluation is processing. Retain organization and Q4 scope. Candidate table has stable skeleton rows and label '투자 조합을 평가하고 있습니다'. Button '검토안 고정' disabled with '평가 완료 후 사용할 수 있습니다'. A clearly separated prior-results disclosure says '직전 고정 검토' with A+C+S10,000,000원/130시간 and date2026-10-06. Do not present prior results as the current calculation, and no fake success badge.`,
  ],
  [
    'K03',
    '부분 자료와 미확인',
    'S04',
    '대안·비용',
    `Title 'B 실증 비용 명세'. Show known cash plan initial settings2,000,000원 plus Q4 service3,000,000원, known subtotal5,000,000원. Separate rows 운영 인건비 미확인, 보안 검토 비용 미확인. Engineer80시간 is present but rate missing. Prominent contextual text '확인된 현금 계획5,000,000원 · 전체 TCA 미산정'. Outcome denominator missing and '결과당 비용 미산정'. Right needed-data list 담당 역할 / 필요 자료 / 확인 상태. Primary '필요 자료 확인'. Unknown never0 and no complete total/savings claim.`,
  ],
  [
    'K04',
    '권한 부족',
    'S09',
    '투자·승인',
    `Title '고정 투자안 검토'. Render a genuine least-privilege view, not a disabled overlay over visible sensitive numbers. Hide all amounts, ratios, rankings, and contract evidence from content. Allowed metadata only: 투자 검토안 / 고정 검토 / 조직 내부 자료. Central text '비용·계약 상세를 조회할 권한이 없습니다' and '예산 또는 자료 담당자에게 접근 범위를 확인해 주세요'. Primary '필요한 권한 확인'. Approval control unavailable with exact '승인 권한이 없습니다'. No hidden-looking but readable currency values, no blur that leaves digits visible, no user/person names.`,
  ],
  [
    'K05',
    '정정되거나 철회된 근거',
    'S04',
    '대안·비용',
    `Title '고정 검토의 근거 확인'. Saved B direct cash plan5,000,000원 remains displayed under '저장 당시 합성 가정 · 2026-10-06'. Current warning '참조한 근거가 철회되었습니다 · 2026-10-07'. Two concise evidence timeline rows 저장 당시 사용 / 현재 신규 사용 제한. Explain '기존 검토 금액은 유지됩니다. 새 판단에는 근거를 다시 확인합니다'. Primary '새 평가 만들기', secondary '저장 당시 근거 보기'. Do not automatically change historical sum or revoke a prior decision. The whole case is a synthetic state example.`,
  ],
  [
    'K06',
    '비교 조건 불일치',
    'S03',
    '대안·비용',
    `Title '대안 비교 범위 확인'. Two aligned alternatives: B 초기 실증 with2026-10~12 (3개월), 추가 현금8,000,000원 including S, versus 장기 운영안2027-01~12 (12개월), 비용 미산정. Rows highlight 기간 다름, 품질 정의 미확인, 비용 포함 범위 다름. Prominent '같은 조건의 비교가 아닙니다'. Primary '비교 범위 맞추기', secondary '참고로 보기'. No cheapest ranking, savings percentage or green winner. Reference vs comparable status must be readable.`,
  ],
  [
    'K07',
    '저장 충돌',
    'S08',
    '투자·승인',
    `Portfolio screen with a focused, accessible conflict dialog. Title '다른 검토자가 먼저 저장했습니다'. Text '작성한 값은 보존했습니다. 변경 내용을 확인한 뒤 새 검토안으로 저장합니다'. Comparison inside dialog: 내 편집 A+C+S10,000,000원/130시간 vs 저장된 최신 B+C+S11,000,000원/150시간. Primary '변경 비교', secondary '초안으로 보관'. No overwrite-by-default button and no success toast. Background is the same portfolio screen, modest dimming, controls clear. Synthetic badge visible in context.`,
  ],
  [
    'K08',
    '합성 예시에서 고객 검토로',
    'S01',
    '전사 현황',
    `Title '예시에서 새 검토 시작'. Product shell and '합성 시연 데이터' badge. A clear setup panel lists what will transfer: 검토 구조 and 이용 가능한 공개 참조 selected; 합성 내부 비용·공수 and 합성 실적·가치 excluded. Explain '고객 자료는 새로 등록합니다. 합성 값을 실제 자료로 바꾸지 않습니다'. Primary '빈 고객 검토 만들기', secondary '예시 계속 보기'. Show future workspace status '고객 자료 미입수'. No fabricated customer-specific savings or automatic confirmed state.`,
  ],
  [
    'K09',
    '수집 실패와 복구',
    'S10',
    '실적·근거',
    `Title '청구 자료 확인'. Error state '청구 자료를 불러오지 못했습니다'. Clarify '조회 실패이며 실제 청구가0원이라는 뜻은 아닙니다'. Preserve B plan scope Q4, planned5,000,000원, actual 미입수 and comparison 미산정. Primary '다시 시도', secondary '이전 고정 검토 보기'. Show no raw API error, key or personal info. Keep a separate non-blocked '측정 계획 작성' section available. Avoid destructive reset and do not clear draft mapping fields.`,
  ],
]

const jobs = []
for (const [id, title, nav, scope, content, action, dataset, links] of definitions) {
  for (const device of ['desktop', 'mobile']) {
    const layout =
      device === 'desktop'
        ? 'Desktop landscape composition at1536x1024. Navy left navigation about14% width, restrained header, scoped filters above the content they control. Main content must implement the task-specific structure below, not reuse the portfolio candidate table everywhere. Show a first viewport and a modest continuation hint.'
        : 'Mobile responsive composition: render a tall narrow phone web viewport, approximately390x844 CSS pixels, at high resolution in a9:19.5 portrait ratio. NO device bezel or browser frame. Use a compact navy top bar with labeled menu, a visible back action and screen title. DO NOT shrink desktop columns or keep a full desktop sidebar. Stack scope, one primary task, summaries and row details at comfortable16 CSS px equivalent. Tables become row detail lists or two-column key/value groups. Primary action near the relevant content. Keep the synthetic badge, scope, selected context and a clear route back. Show enough scroll continuation to indicate further details.'
    const job = {
      id: `${id}-${device}`,
      screen: id,
      title,
      device,
      nav,
      scope,
      action,
      dataset,
      links,
      synthetic: true,
      reuse: id === 'S08' && device === 'desktop',
      path: `screens/${device}/${id}.png`,
      prompt:
        layout +
        '\n' +
        base +
        `\nACTIVE NAV: ${nav}. SCOPE TEXT: '${scope}'. SCREEN CONTENT AND BEHAVIOR: ` +
        content,
    }
    jobs.push(job)
  }
}
for (const [id, title, screen, nav, content] of stateDefinitions)
  jobs.push({
    id,
    screen,
    title,
    device: 'state',
    nav,
    scope: '합성 상태 예시',
    synthetic: true,
    path: `screens/states/${id}.png`,
    prompt:
      'Desktop landscape product screen1536x1024. This is a precise alternate interaction STATE of the approved app, not an additional product or visual direction.\n' +
      base +
      `\nACTIVE NAV: ${nav}. The required state is ${title}. ` +
      content,
  })
jobs.push({
  id: 'P01',
  screen: 'S09',
  title: '고정 검토 보고서',
  device: 'print',
  scope: '2026년 4분기 · 고정 조합 A+C+S',
  synthetic: true,
  path: 'screens/print/P01.png',
  prompt: `Create a clean landscape A4-style printable Korean investment review REPORT, edge-to-edge white page with no app sidebar, browser frame or device. Use the reference's Korean sans, navy headings, blue accents and fine aligned table lines; this is a print adaptation of the selected UI, not another visual identity. Title 'AI 투자 검토서'. Clearly mark '합성 시연 데이터 · 고정 검토 예시'. Scope2026년4분기 초기 실증, 현금 기준, KRW, 고정 조합 A+C+S. Table: A 상담 초안 실증4,000,000원60시간, C 개발 업무 지원3,000,000원30시간, S 공통 평가 기반3,000,000원40시간; 합계10,000,000원130시간. Budget10,000,000원 and capacity160시간, note '확인한 예산·인력 제약 범위 내'. Quality 미확인, project budgets 미연결, investment authorization 승인 전. Sections 비교 범위 / 선택 조합 / 선택 이유 / 미확인과 다음 행동 / 승인 범위. Say '초기 현금 계획이며 전체 TCA·실현 성과가 아닙니다'. No signature, approval stamp, financial compliance seal or fabricated author. Footer2026-10-07, page1. All body copy readable at normal report scale.`,
})

fs.mkdirSync(path.join(root, 'screens/prompts'), { recursive: true })
for (const kind of ['desktop', 'mobile', 'states', 'print'])
  fs.mkdirSync(path.join(root, 'screens', kind), { recursive: true })
for (const job of jobs) {
  const metadataPath = path.join(root, job.path + '.json')
  job.initialDesignPrompt = job.prompt
  if (fs.existsSync(metadataPath)) {
    const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8').replace(/^\uFEFF/, ''))
    if (metadata.prompt) job.prompt = metadata.prompt
    job.generationMetadata = job.path + '.json'
    job.reuse = false
  }
  if (job.id === 'S08-mobile') job.action = '변경안 미리보기'
  fs.writeFileSync(path.join(root, 'screens/prompts', job.id + '.txt'), job.prompt + '\n')
}
fs.writeFileSync(
  path.join(root, 'screens/manifest.json'),
  JSON.stringify(
    {
      schemaVersion: 1,
      scope: 'static_uiux_design',
      approvedReference: '.impeccable/mocks/decision/constraints-first.png',
      jobs,
    },
    null,
    2,
  ) + '\n',
)
// 이미 검토·수정한 시안은 초기 방향 이미지로 덮어쓰지 않습니다.
if (!fs.existsSync(path.join(root, 'screens/desktop/S08.png'))) {
  fs.copyFileSync(
    path.join(root, '.impeccable/mocks/decision/constraints-first.png'),
    path.join(root, 'screens/desktop/S08.png'),
  )
  fs.writeFileSync(
    path.join(root, 'screens/desktop/S08.png.json'),
    JSON.stringify(
      {
        source: '.impeccable/mocks/decision/constraints-first.png',
        origin: '사용자가 승인한 생성 시안 사본',
        approvedDirection: true,
        synthetic: true,
      },
      null,
      2,
    ) + '\n',
  )
}
console.log(
  JSON.stringify({
    screens: definitions.length,
    artifacts: jobs.length,
    toGenerate: jobs.filter((j) => !fs.existsSync(path.join(root, j.path))).length,
  }),
)
