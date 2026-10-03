import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  guideIntroduction,
  chapterContent,
  screenshotContent,
  toolContent,
  terms,
  faq,
  roles,
} from './content.mjs'
import { diagrams } from './diagrams.mjs'

const directory = dirname(fileURLToPath(import.meta.url))
const read = (name) => readFileSync(resolve(directory, name), 'utf8')
const design = JSON.parse(read('storyboard.json'))
const captures = JSON.parse(read('captures.json'))
const preview = read('design-preview.html')
const previewStyle = preview.match(/<style>([\s\S]*?)<\/style>/)[1]
const firstDiagram = preview.match(/<svg\s+class="workflow-svg"[\s\S]*?<\/svg>/)[0]
const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character],
  )
const firstGuideDiagram = {
  title: '전체 검토 흐름',
  caption:
    '검토 홈부터 실적·변경까지 단계별 담당 역할과 확인할 결과를 읽는다. 업무·조건을 대표 시작 단계로 강조했다.',
  svg: firstDiagram,
}
const diagramData = { D01: firstGuideDiagram, ...diagrams }
const shots = design.screenshots.map((definition) => {
  const capture = captures.screenshots.find((item) => item.id === definition.id)
  if (!capture) throw new Error(`${definition.id}의 촬영 화면이 필요하다.`)
  const [purpose, prerequisites, explanations] = screenshotContent[definition.id]
  if (explanations.length !== capture.annotations.length)
    throw new Error(`${definition.id}의 번호와 설명 수가 다르다.`)
  return {
    ...definition,
    status: 'captured',
    purpose,
    prerequisites,
    capture,
    annotations: capture.annotations.map((annotation, index) => ({
      ...annotation,
      action: explanations[index][0],
      expectedResult: explanations[index][1],
    })),
  }
})
const formatDate = (date) =>
  new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    dateStyle: 'short',
    timeStyle: 'short',
    hour12: false,
  }).format(new Date(date))
const rectangleSvg = (number, bounds, width, height) =>
  `<g class="annotation-rect ${number === 1 ? 'is-active' : ''}" data-number="${number}" aria-hidden="true"><rect x="${Math.max(0, bounds.x - 4)}" y="${Math.max(0, bounds.y - 4)}" width="${Math.min(width - Math.max(0, bounds.x - 4), bounds.width + 8)}" height="${Math.min(height - Math.max(0, bounds.y - 4), bounds.height + 8)}" rx="5"/></g>`
const badgeSvg = (number, label, badge) =>
  `<g class="annotation ${number === 1 ? 'is-active' : ''}" data-number="${number}" role="button" tabindex="0" aria-label="${number}번 ${escape(label)} 설명" aria-pressed="${number === 1}"><circle cx="${badge.x}" cy="${badge.y}" r="17"/><text x="${badge.x}" y="${badge.y}" text-anchor="middle" dominant-baseline="central">${number}</text></g>`
const renderImage = (shot) => {
  const picture =
    'data:image/png;base64,' +
    readFileSync(resolve(directory, shot.capture.image)).toString('base64')
  const width = shot.capture.width,
    height = shot.capture.height
  return `<div class="annotated-image"><img src="${picture}" width="${width}" height="${height}" loading="lazy" alt="${escape(shot.title)}. ${escape(shot.capture.inputState)}"/><svg viewBox="0 0 ${width} ${height}" role="group" aria-labelledby="${shot.id}-image-title ${shot.id}-image-desc"><title id="${shot.id}-image-title">${escape(shot.title)}의 번호 설명</title><desc id="${shot.id}-image-desc">${shot.annotations.map(({ number, label }) => `${number}번 ${escape(label)}`).join(', ')}을 같은 번호의 설명과 연결한다.</desc>${shot.annotations.map(({ number, bounds }) => rectangleSvg(number, bounds, width, height)).join('')}${shot.annotations.map(({ number, label, badge }) => badgeSvg(number, label, badge)).join('')}</svg></div>`
}
const renderShot = (shot) =>
  `<article id="${shot.id}" class="sample step-card" data-shot="${shot.id}" aria-labelledby="${shot.id}-heading"><div class="sample-head"><div><div class="eyebrow">${shot.id} · ${escape(shot.title)}</div><h3 id="${shot.id}-heading">${escape(shot.purpose)}</h3></div><button type="button" class="plain-button open-zoom" aria-label="${shot.id} 화면 확대">화면 확대</button></div><p class="prerequisite"><strong>시작 조건</strong> ${escape(shot.prerequisites)}</p><div class="sample-grid"><figure style="margin:0">${renderImage(shot)}<figcaption>${escape(formatDate(shot.capture.capturedAt))} KST · 로컬 시험 화면이다. ${escape(shot.capture.inputState)}</figcaption></figure><div class="explanations" aria-label="${shot.id} 번호별 설명">${shot.annotations.map(({ number, label, action, expectedResult }) => `<button type="button" class="explanation" data-number="${number}" aria-pressed="${number === 1}"><strong><span class="number">${number}</span>${escape(label)}</strong><span class="action">${escape(action)}</span><span class="result">확인할 결과: ${escape(expectedResult)}</span></button>`).join('')}</div></div><p class="sr-only" role="status" aria-live="polite" aria-atomic="true">1번 ${escape(shot.annotations[0].label)} 설명을 선택했다.</p></article>`
const renderDiagram = (id) => {
  const { title, caption, svg } = diagramData[id]
  return `<figure id="${id}" class="workflow-figure"><div class="eyebrow">${id} · ${escape(title)}</div><div class="diagram-container">${svg}</div><figcaption>${escape(caption)}</figcaption></figure>`
}
const introductionHtml = `<div class="guide-introduction"><h3 id="intended-users">사용할 담당자와 주요 작업</h3><div class="table-wrap"><table aria-labelledby="intended-users"><thead><tr><th scope="col">담당자</th><th scope="col">주요 작업</th><th scope="col">읽을 부분</th></tr></thead><tbody>${guideIntroduction.audiences.map(([name, work, chapterId, label]) => `<tr><th scope="row">${escape(name)}</th><td>${escape(work)}</td><td><a href="#chapter-${chapterId}">${escape(label)}</a></td></tr>`).join('')}</tbody></table></div><p class="prerequisite">위의 담당자는 업무 분담을 위한 구분이다. 실제로 사용할 수 있는 기능은 현재 조직의 역할과 권한에 따라 달라지므로 <a href="#roles">역할과 접근 권한</a>을 함께 확인한다.</p><h3 id="review-topics">이 앱으로 검토할 내용</h3><ul class="review-topics">${guideIntroduction.reviews.map(([title, description]) => `<li><strong>${escape(title)}</strong> ${escape(description)}</li>`).join('')}</ul></div>`
const chapterHtml = design.chapters
  .map((chapter) => {
    const content = chapterContent[chapter.id]
    const captured = shots.filter((shot) => shot.chapterId === chapter.id)
    return `<section id="chapter-${chapter.id}" class="chapter" aria-labelledby="chapter-${chapter.id}-heading"><div class="eyebrow">${chapter.id} · ${escape(chapter.audience)}</div><h2 id="chapter-${chapter.id}-heading">${escape(chapter.title)}</h2><p>${escape(content.intro)}</p>${chapter.id === '01' ? introductionHtml : ''}<p class="prerequisite"><strong>준비할 정보</strong> ${escape(content.prerequisites)}</p>${content.diagram ? renderDiagram(content.diagram) : ''}${captured.map(renderShot).join('')}${chapter.id === '08' ? `<h3>분석 도구의 사용 목적</h3><div class="table-wrap"><table><thead><tr><th>도구</th><th>확인할 내용</th></tr></thead><tbody>${toolContent.map(([title, , description]) => `<tr><th scope="row">${escape(title)}</th><td>${escape(description)}</td></tr>`).join('')}</tbody></table></div><div class="troubleshooting"><h3>자주 발생하는 상태와 다음 행동</h3>${faq.map(([title, answer, shotId]) => `<details class="note"><summary>${escape(title)}</summary><p>${escape(answer)} <a href="#${shotId}">관련 화면 ${shotId} 확인</a></p></details>`).join('')}</div>` : ''}<p class="completion"><strong>단계 확인</strong> ${escape(content.completion)}</p>${Number(chapter.id) < 8 ? `<a class="next" href="#chapter-${String(Number(chapter.id) + 1).padStart(2, '0')}">다음 장으로 이동</a>` : '<a class="next" href="#overview">가이드 처음으로 이동</a>'}</section>`
  })
  .join('')

const clientData = shots.map(({ id, title, capture, annotations }) => ({
  id,
  title,
  width: capture.width,
  height: capture.height,
  annotations: annotations.map(({ number, label, action, expectedResult }) => ({
    number,
    label,
    action,
    expectedResult,
  })),
}))
const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><meta name="description" content="AI 비용 의사결정 대시보드에서 업무 입력, 대안 비교, 개선 채택, 저장·승인, 실적 확인을 수행하는 사용자 가이드다."/><link rel="icon" href="data:,"/><title>AI 비용 의사결정 대시보드 · 사용자 가이드</title><style>${previewStyle}
@page{size:A4;margin:12mm}.annotation-rect{cursor:pointer;pointer-events:all}.annotation-rect rect{fill:transparent;stroke:#5f6670;stroke-width:2.5;vector-effect:non-scaling-stroke}.annotation-rect.is-active rect{stroke:var(--accent);stroke-width:3.5;fill:#5847d60d}.step-card{scroll-margin-top:24px;margin:28px 0}.step-card h3{max-width:680px;font-size:21px}.prerequisite{font-size:14px;color:var(--muted)}.prerequisite strong,.completion strong{color:var(--ink)}.completion{padding:16px 20px;border-left:3px solid var(--accent);background:var(--accent-weak);font-size:14px}.next{display:inline-block;margin:12px 0;font-size:15px;color:var(--accent-ink)}.table-wrap{overflow-x:auto}.guide-diagram{width:100%;min-width:960px;display:block}.guide-diagram a:focus-visible{outline:3px solid var(--accent-ink);outline-offset:3px}.role-links{display:flex;flex-wrap:wrap;gap:10px;margin:20px 0}.role-links a{padding:10px 14px;background:var(--surface);border:1px solid var(--line);text-decoration:none;font-size:14px}.guide-introduction{margin:26px 0}.guide-introduction h3{margin-top:26px}.review-topics{padding-left:22px;font-size:15px}.review-topics li{margin:12px 0}.quickstart{padding:24px;border:1px solid var(--line);background:var(--surface);margin:28px 0}.quickstart li{margin:8px 0}.zoom-viewport .annotated-image{min-width:0}.dialog-head h2{font-size:20px}.guide-actions{display:flex;gap:12px;margin:24px 0}.guide-actions a{padding:8px 13px;border:1px solid var(--line);border-radius:6px;background:white;text-decoration:none;font-size:15px}.toc a{font-size:13px}.guide-date{font-size:13px;color:var(--muted)}.toplink{font-size:14px;color:var(--accent-ink)}@media(max-width:960px){.step-card h3{font-size:19px}.role-links a{flex:1 1 150px}.dialog-head{align-items:start}.dialog-head h2{font-size:17px}.quickstart{padding:18px}.sample-head{flex-wrap:wrap}}@media print{.guide-diagram,.workflow-svg{min-width:0}.diagram-container{overflow-x:visible}.step-card{break-inside:auto;page-break-inside:auto}.step-card .sample-head{break-after:avoid}.sample-grid figure{break-inside:avoid}.plain-button,.next,.toplink,.guide-actions,.role-links{display:none}.annotated-image{break-inside:avoid}.explanations{display:block}.explanation{margin:8px 0}.workflow-figure{break-inside:avoid}.chapter{break-inside:auto}.quickstart{break-inside:avoid}details.note{break-inside:avoid}.sr-only{display:none}}
</style></head><body><a class="skip" href="#content">본문으로 이동</a><div class="shell"><aside class="toc"><strong>AI 비용 의사결정<br/>사용자 가이드</strong><p>업무 입력부터 승인·실적 확인까지<br/>2026-10-03</p><details open><summary>목차 열기·닫기</summary><nav aria-label="가이드 목차"><a href="#overview" aria-current="location">앱 목적과 시작 안내</a>${design.chapters.map(({ id, title }) => `<a href="#chapter-${id}">${id} ${escape(title)}</a>`).join('')}<a href="#roles">역할과 권한</a><a href="#terms">용어 설명</a><a href="#document-info">문서 기준</a></nav></details></aside><main id="content"><header id="overview"><div class="eyebrow">AI COST DASHBOARD · USER GUIDE</div><h1>${escape(guideIntroduction.headline).replaceAll('\n', '<br/>')}</h1><p class="lead">${escape(guideIntroduction.lead)}</p><p class="status"><strong>촬영 자료의 범위</strong>화면은 로컬 시험 조직과 예시 입력으로 촬영했다. 모델·가격·금액은 촬영 자료의 값이며 실제 조직의 비용이나 현재 운영 가격을 대신하지 않는다. 화면의 기간·통화·자료 상태를 함께 확인한다.</p><div class="metrics"><span>사용 흐름 8개 장</span><span>번호 설명 화면 ${shots.length}개</span><span>SVG 도식 6개</span><span>이미지가 포함된 단일 HTML</span></div><div class="role-links" aria-label="역할별 시작 위치"><a href="#chapter-03">작성 담당자 · 업무 입력</a><a href="#chapter-06">승인 담당자 · 저장 결과</a><a href="#chapter-07">실적 담당자 · 자료 확인</a><a href="#roles">권한·접근 안내</a></div><div class="quickstart"><h2>처음 검토안을 작성하는 순서</h2><ol><li><a href="#S01">새 검토 시작</a>을 선택하고 견적 방식과 대상 업무를 정한다.</li><li><a href="#S05">수요와 요구 조건</a>을 입력한다. 모든 업무의 대안을 확인한 뒤 <a href="#S07">최초 기준</a>을 설정한다.</li><li><a href="#S08">대안 비교</a>에서 모델·공급 경로·가격을 확인하고 대상 업무에 적용한다.</li><li><a href="#S13">비용과 개선</a>을 확인하고 필요한 개선만 명시적으로 채택한다.</li><li><a href="#S16">프로젝트에 저장</a>한 뒤 저장한 실행을 검토하고 같은 실행으로 예산을 승인한다.</li><li><a href="#S20">실제 기간</a>과 실적 자료를 준비하고 자료 상태를 확인한 뒤 결과를 내려받는다.</li></ol><p>번호나 설명 박스를 선택하면 같은 영역을 함께 강조한다. 화면 확대에서는 원본 크기로 이동하며 번호를 선택할 수 있다. 확대 닫기 또는 Escape로 본문에 복귀한다.</p></div><div class="guide-actions"><button type="button" class="plain-button" id="print-guide">가이드 인쇄</button><a href="https://ai-cost-dashboard-six.vercel.app/" target="_blank" rel="noopener noreferrer">실제 앱 열기</a></div></header>${chapterHtml}<section id="roles" class="chapter"><div class="eyebrow">보충 설명</div><h2>역할과 접근 권한</h2><p>로그인, 현재 조직, 역할을 함께 확인한다. 기본 역할이 여러 개면 각 역할의 권한을 함께 적용한다. 플랫폼 관리자와 가격 발행자 역할은 조직의 검토안 작성·예산 승인·실적 권한과 별도다.</p><div class="table-wrap"><table><thead><tr><th>역할</th><th>주요 작업</th><th>확인할 사항</th></tr></thead><tbody>${roles.map(([role, tasks, note]) => `<tr><th scope="row">${escape(role)}</th><td>${escape(tasks)}</td><td>${escape(note)}</td></tr>`).join('')}</tbody></table></div><p>실적 권한이 없는 편집자는 <a href="#S23">모델·가격·조건 변경</a>에서 검토를 진행한다. 실적 배치 확정과 프로젝트 매핑은 조직 관리자가 준비하며, 저장한 실행의 승인 판단은 승인 권한을 가진 담당자가 수행한다.</p></section><section id="terms" class="chapter"><div class="eyebrow">보충 설명</div><h2>용어와 비교 대상</h2><div class="table-wrap"><table><thead><tr><th>용어</th><th>뜻과 확인 대상</th></tr></thead><tbody>${terms.map(([term, meaning]) => `<tr><th scope="row">${escape(term)}</th><td>${escape(meaning)}</td></tr>`).join('')}</tbody></table></div></section><footer id="document-info"><p><strong>문서 기준</strong> 2026-10-03 한국 시간이다. 앱 코드 ${escape(captures.applicationCommit.slice(0, 7))}의 로컬 실행 화면을 사용했고, 개정·승인·실적 예시를 별도의 시험 DB에서 준비했다. 기존 앱의 밝은 테마와 글꼴 스택을 사용하며 외부 글꼴이나 스크립트 없이 열 수 있다.</p><p>예시 금액은 기능을 설명하기 위한 값이다. 실제 사용에서는 현재 조직의 입력·계약 가격·성능 근거·환율·실적 자료를 확인해야 한다. 화면 낭독과 실제 종이 인쇄의 사용자 검토는 자동 브라우저·인쇄 레이아웃 확인과 구분한다.</p><a class="toplink" href="#overview">처음으로 이동</a></footer></main></div><dialog id="zoom-dialog" aria-labelledby="zoom-heading"><div class="dialog-head"><h2 id="zoom-heading" style="margin:0"></h2><button type="button" id="close-zoom" class="plain-button">확대 닫기</button></div><p class="zoom-help">원본 크기의 화면을 가로·세로로 이동해 확인한다. 번호를 선택하면 아래에 해당 설명이 표시된다.</p><div class="zoom-viewport" id="zoom-viewport"></div><p id="zoom-explanation" class="dialog-explanation" role="status" aria-live="polite"></p></dialog><script>
const shotData=${JSON.stringify(clientData).replaceAll('<', '\\u003c')};
const selectedNumbers=new Map(shotData.map(shot=>[shot.id,1]));const zoom=document.getElementById('zoom-dialog');let activeShot=null;let opener=null;
function selectNumber(id,number){const shot=shotData.find(item=>item.id===id);const item=shot.annotations.find(item=>item.number===number);selectedNumbers.set(id,number);document.querySelectorAll('[data-shot="'+id+'"] .annotation,[data-shot="'+id+'"] .annotation-rect,[data-shot="'+id+'"] .explanation').forEach(element=>{const selected=Number(element.dataset.number)===number;element.classList.toggle('is-active',selected);if(!element.classList.contains('annotation-rect'))element.setAttribute('aria-pressed',String(selected))});const status=document.querySelector('#'+id+' [role="status"]');status.textContent=number+'번 '+item.label+' 설명을 선택했다.';if(activeShot===id)document.getElementById('zoom-explanation').textContent=number+'번 '+item.label+' · '+item.action+' 확인할 결과: '+item.expectedResult;}
document.addEventListener('click',event=>{const control=event.target.closest('.annotation,.annotation-rect,.explanation');if(control){selectNumber(control.closest('[data-shot]').dataset.shot,Number(control.dataset.number));return}const button=event.target.closest('.open-zoom');if(!button)return;opener=button;activeShot=button.closest('[data-shot]').dataset.shot;const shot=shotData.find(item=>item.id===activeShot);const clone=document.querySelector('#'+activeShot+' .annotated-image').cloneNode(true);clone.querySelector('img').loading='eager';const title=clone.querySelector('title'),description=clone.querySelector('desc');title.id='zoom-image-title';description.id='zoom-image-desc';clone.querySelector('svg').setAttribute('aria-labelledby',title.id+' '+description.id);clone.style.width=shot.width+'px';const viewport=document.getElementById('zoom-viewport');viewport.replaceChildren(clone);viewport.dataset.shot=activeShot;document.getElementById('zoom-heading').textContent=shot.id+' · '+shot.title;zoom.showModal();clone.style.width=Math.max(shot.width,viewport.clientWidth)+'px';selectNumber(activeShot,selectedNumbers.get(activeShot));document.getElementById('close-zoom').focus();});
document.addEventListener('keydown',event=>{const annotation=event.target.closest('.annotation');if(annotation&&(event.key==='Enter'||event.key===' ')){event.preventDefault();selectNumber(annotation.closest('[data-shot]').dataset.shot,Number(annotation.dataset.number));}});document.getElementById('close-zoom').addEventListener('click',()=>zoom.close());zoom.addEventListener('close',()=>{activeShot=null;opener?.focus()});
const tocDetails=document.querySelector('.toc details');const narrowScreen=matchMedia('(max-width:960px)');const updateToc=()=>{tocDetails.open=!narrowScreen.matches};updateToc();narrowScreen.addEventListener('change',updateToc);const tocLinks=Array.from(document.querySelectorAll('.toc nav a'));const markCurrent=id=>tocLinks.forEach(link=>{if(link.hash==='#'+id)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current')});const atDocumentEnd=()=>scrollY+innerHeight>=document.documentElement.scrollHeight-8;tocLinks.forEach(link=>link.addEventListener('click',()=>markCurrent(link.hash.slice(1))));window.addEventListener('scroll',()=>{if(atDocumentEnd())markCurrent('document-info')},{passive:true});if('IntersectionObserver'in window){const observer=new IntersectionObserver(entries=>{const visible=entries.filter(entry=>entry.isIntersecting).sort((a,b)=>a.boundingClientRect.top-b.boundingClientRect.top);if(atDocumentEnd())markCurrent('document-info');else if(visible.length)markCurrent(visible[0].target.id);},{rootMargin:'-8% 0px -65% 0px'});document.querySelectorAll('header[id],section[id],footer[id]').forEach(section=>observer.observe(section));}
let printedDetails=[];window.addEventListener('beforeprint',()=>{printedDetails=Array.from(document.querySelectorAll('details.note')).filter(element=>!element.open);printedDetails.forEach(element=>element.open=true)});window.addEventListener('afterprint',()=>printedDetails.forEach(element=>element.open=false));document.getElementById('print-guide').addEventListener('click',async()=>{await Promise.all(Array.from(document.images,image=>{image.loading='eager';return image.decode()}));window.print()});
</script></body></html>`
writeFileSync(resolve(directory, 'AI_비용_대시보드_사용_가이드.html'), html + '\n')
writeFileSync(
  resolve(directory, 'guide-manifest.json'),
  JSON.stringify(
    {
      schemaVersion: 2,
      title: design.title,
      stage: 'authored',
      date: '2026-10-03',
      introduction: guideIntroduction,
      style: design.style,
      applicationCommit: captures.applicationCommit,
      environment: captures.environment,
      chapters: design.chapters.map((chapter) => ({ ...chapter, ...chapterContent[chapter.id] })),
      screenshots: shots,
      diagrams: design.diagrams.map((diagram) => ({ ...diagram, status: 'rendered' })),
      annotationContract: design.annotationContract,
    },
    null,
    2,
  ) + '\n',
)
console.log(
  `사용 가이드 생성 완료: ${design.chapters.length}개 장·${shots.length}개 화면·6개 SVG (${Buffer.byteLength(html)}바이트)`,
)
