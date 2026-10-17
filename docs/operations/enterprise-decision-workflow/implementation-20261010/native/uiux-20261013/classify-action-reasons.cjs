const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const ts = require('typescript')
const root = process.cwd()
const evidence = __dirname
const entries = JSON.parse(fs.readFileSync(path.join(evidence, 'action-callers-unclassified.json'), 'utf8'))
const files = [...new Set(entries.map(x => x.file))].filter(x => !x.endsWith('/investment-fields-editor.tsx'))
const normalize = x => x.replace(/\s+/g, ' ').trim()
const labels = {
  state: '현재 준비 상태', comparison: '청구 비교 결과', current: '현재 고정 기록', preview: '현재 미리보기',
  base: '기준 청구 자료', scope: '자료 범위', allocation: '공유 배부 결과', budgetState: '현재 예산',
  authorization: '투자 한도 승인', baselineId: '고정 예산 기준안', mapping: '경제성 연결 자료',
  run: '고정 계산', boundary: '비용 경계', periodIds: '평가 기간', saved: '저장한 고정 기록',
  tcPreview: '제공 원가 미리보기', fixed: '고정 매출 자료', list: '현재 목록', dataset: '고정 관측 dataset',
  selection: '계산에 사용할 공급 자료', selectedRef: '선택한 공급 참조', view: '현재 자료',
  native: 'native 원장', tcView: '제공 원가 결과', previewCurrent: '현재 입력과 일치하는 미리보기',
  runId: '고정 계산 ID', text: '자료 본문', source: '자료 출처', missing: '누락 자료 설명',
  boundaryId: '고정 비용 경계 참조',
  reason: '변경 이유', reserveAmount: '예산 예약 금액', mappingId: '경제성 연결 ID', sourceLineKey: '원천 행 참조',
  amount: '금액', unit: '단위', evidenceValid: '근거 참조', valid: '입력과 고정 참조',
  canMap: '기준안과 경제성 연결 조건', eligible: '현재 승인 가능 조건', approvalAmountReady: '승인 금액과 통화',
  validAssignment: '현재 선택 가능한 담당과 역할', validReason: '변경 이유', canEvaluate: '분석에 필요한 입력과 허용 조건',
  firstCheck: '첫 확인 시점', ownerRole: '확인 담당 역할', thresholdsValid: '유효한 측정 기준',
  undoAvailable: '되돌릴 이전 변경', replace: '현재 자료 정정 선택', head: '현재 고정 자료',
}
const message = (expr, file) => {
  const x = normalize(expr)
  if (x === 'blocked' && file.endsWith('decision-workspace-review-requests.tsx')) return '현재 권한과 변경된 검토 요청을 다시 확인하세요.'
  if (['busy','command.busy','parentBusy','blocked','busy !== null','code === \'K02\''].includes(x)) return '요청을 처리하고 있습니다.'
  if (x === 'store.saving') return '브라우저 자료를 저장하고 있습니다.'
  if (x === 'store.loading') return '브라우저 저장 자료를 조회하고 있습니다.'
  if (x === 'uncertain') return '처리 결과를 확인하지 못했습니다. 같은 요청으로 다시 확인하세요.'
  if (x === 'saved' || x === '!!saved') return '이미 고정한 기록입니다. 현재 기록을 다시 확인하세요.'
  if (x === '!store.storageConnected') return '브라우저 저장 기능이 연결되지 않았습니다.'
  if (x === '!store.state' || x === '!store?.state') return '브라우저 저장 자료를 먼저 조회하세요.'
  if (x === '!onReviseDefinition') return '업무 정의 수정 기능이 연결되지 않았습니다.'
  if (x === '!Object.values(drafts).some((x) => x.trim())') return '준비할 자료 내용을 입력하세요.'
  if (x.includes("Object.values(drafts).some((x) => x.mode !== 'keep')")) return '변경할 자료를 먼저 선택하세요.'
  if (x.includes('Object.values(drafts).some') && x.includes('draftReferences')) return '교체할 자료의 고정 참조를 입력하세요.'
  if (x.includes("['providerKey', 'providerName', 'region', 'sku', 'gpuModel'].some")) return '공급업체·지역·SKU·GPU의 필수 정보를 입력하세요.'
  if (x === 'publicReferences === null') return '현재 권한으로 공개 근거를 먼저 조회하세요.'
  if (x === '!fixtures.length') return '연결할 청구 자료를 먼저 조회하세요.'
  if (x === '!dependency.addedChoiceIds.length') return '추가할 후보를 먼저 선택하세요.'
  if (x === '!head.revisionId') return '자료의 현재 고정 개정을 먼저 확인하세요.'
  if (x === '!draft.lines.length') return '원장 비용 항목을 하나 이상 추가하세요.'
  if (x === '!examples') return '같은 문맥의 측정 예제를 먼저 조회하세요.'
  if (x === "kind === 'labor'") return '공수 자료는 해당 공수 고정 경로를 이용하세요.'
  if (x === '!!selectedBudgetLink') return '이미 연결한 예산 예약이 있습니다. 현재 연결을 확인하세요.'
  if (x === '!selectedBudgetLink') return '예산 예약을 먼저 선택하세요.'
  if (x === "selectedBudgetLink.status !== 'reserved'") return '예약 상태의 예산 연결이 필요합니다.'
  if (x.includes("['reserved', 'linked'].includes(selectedBudgetLink.status)")) return '예약 또는 연결 상태의 예산을 선택하세요.'
  if (x === 'mapping.id !== mappingId' || x === 'mapping.baselineId !== baselineId' || x === 'mapping.projectId !== projectId') return '경제성 연결의 ID·기준안·프로젝트가 현재 선택과 일치해야 합니다.'
  if (x === '!scope' || x === '!counterDraft.enabled') return x === '!scope' ? '자료 범위를 먼저 고정하세요.' : '비교할 대체 시나리오를 먼저 설정하세요.'
  if (x.startsWith('billingCounterfactualDraftIssue')) return '대체 시나리오의 입력 조건을 수정하세요.'
  if (x === '!mapping?.revision.economicEvaluation') return '고정한 경제성 평가 연결이 필요합니다.'
  if (x === '!view?.document' || x === '!tcView?.document') return '읽을 수 있는 고정 문서를 먼저 조회하세요.'
  if (x === "tcView.access !== 'available'" || x === "view.access !== 'available'") return '현재 권한으로 고정 자료를 확인할 수 없습니다.'
  if (x === "imported?.import.state !== 'preview'" || x === "imported.import.status !== 'previewed'" || x === "importView?.state !== 'preview'") return '자료 미리보기를 먼저 준비하세요.'
  if (x === "imported?.import.state !== 'validated'" || x === "importView?.state !== 'validated'" || x === '!importView?.validationHash') return '자료 검증과 검증 참조를 먼저 확인하세요.'
  if (x === '!!importView?.errors.length') return '자료의 입력 오류를 먼저 수정하세요.'
  if (x === '!importView' || x.includes("['preview', 'validated'].includes(importView.state)")) return '취소할 자료의 미리보기 또는 검증 상태를 확인하세요.'
  if (x === "frozen?.input.purpose !== 'calculation_input'") return '계산 입력으로 고정한 공급 자료를 선택하세요.'
  if (x === "commercial?.revision.recordKind !== 'commercial_plan'") return '상업 계획으로 고정한 계약 자료를 선택하세요.'
  if (x === '!editorNonNegative(amount)') return '금액은 0 이상의 올바른 수로 입력하세요.'
  if (x === '!/^[A-Z]{3}$/.test(priceCurrency)') return '통화는 세 자리 영문 대문자 코드로 입력하세요.'
  if (x === "(completeness === 'partial' && !missing.trim())") return '부분 자료의 누락 범위를 입력하세요.'
  if (x === "(applicationStatus !== 'unknown' && !evidenceValid)") return '적용 상태를 확인할 고정 근거를 입력하세요.'
  if (x === '!shareId') return '고정 공유 참조를 먼저 조회하세요.'
  if (x === '!receipt' || x === '!view?.receipt') return '저장 출력의 고정 receipt를 먼저 조회하세요.'
  if (x === '!!view.share.revokedAt' || x === '!!view?.share.revokedAt') return '취소한 공유 참조입니다. 현재 공유 상태를 확인하세요.'
  if (x === 'Boolean(head && !replace)') return '기존 자료를 정정할지 먼저 선택하세요.'
  const key = x.match(/^!([A-Za-z]+)(?:\.trim\(\))?$/)?.[1]
  if (key && labels[key]) return `${labels[key]}를 먼저 확인하세요.`
  unresolved.push(`${file}: ${x}`)
  return 'UNCLASSIFIED'
}
const unresolved = []
const classify = (expr, file, sf) => {
  if (ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.BarBarToken)
    return [...classify(expr.left,file,sf), ...classify(expr.right,file,sf)]
  const text = expr.getText(sf)
  if (text === "(dialog === 'ledger' ? !previewCurrent : !current || !tcPreview)")
    return [["dialog === 'ledger' && !previewCurrent", '현재 입력과 일치하는 원장 미리보기가 필요합니다.'],
      ["dialog !== 'ledger' && !current", '현재 고정 원장을 먼저 조회하세요.'],
      ["dialog !== 'ledger' && !tcPreview", '제공 원가 미리보기를 먼저 확인하세요.']]
  if (text === 'locked' && file.endsWith('decision-workspace-labor.tsx'))
    return ['busy','uncertain','saved','!canEvaluate'].map(x => [x,message(x,file)])
  if (text === 'unavailable' && file.endsWith('decision-workspace-review-requests.tsx'))
    return ['busy','blocked','uncertain','!list','!validReason'].map(x => [x,message(x,file)])
  if (text === 'unavailable' && file.endsWith('product-revenue-panel.tsx'))
    return ['store.loading','store.saving','!store.state'].map(x => [x,message(x,file)])
  return [[text,message(text,file)]]
}
const plans = []
for (const file of files) {
  const text = fs.readFileSync(path.join(root,file),'utf8')
  const sf = ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX)
  const changes = []
  function visit(node) {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(sf) === 'ScreenAction') {
      const attrs = node.attributes.properties
      const disabled = attrs.find(x => ts.isJsxAttribute(x) && x.name.getText(sf) === 'unavailable')
      const reason = attrs.find(x => ts.isJsxAttribute(x) && x.name.getText(sf) === 'unavailableReason')
      if (disabled && !reason) {
        let clauses
        if (!disabled.initializer) {
          const label = node.parent.getText(sf)
          const reason = label.includes('투자 한도 승인') ? '품질·자료·현재 권한을 확인한 별도 승인이 필요합니다.'
            : label.includes('프로젝트 예산') ? '프로젝트 예산 연결 기능이 연결되지 않았습니다.'
              : '실행 뒤 계약 집행·자원 배정·실제 성과 자료가 필요합니다.'
          clauses = [['true',reason]]
        } else clauses = classify(disabled.initializer.expression,file,sf)
        const priority = condition => /^(busy|command\.busy|parentBusy|busy !== null|code ===)/.test(condition) ? 0 : condition === 'store.saving' ? 1 : condition === 'store.loading' ? 2 : 3
        clauses.sort((a,b)=>priority(a[0])-priority(b[0]))
        clauses = clauses.map(([condition,reason])=>[condition.replace(/store\.(saving|loading)/g,'store?.$1'),reason])
        const fallback = JSON.stringify(clauses[clauses.length-1][1])
        const expression = clauses.slice(0,-1).reduceRight((acc,[condition,reason]) => `(${condition}) ? ${JSON.stringify(reason)} : ${acc}`,fallback)
        changes.push({position:disabled.end,insert:` unavailableReason={${expression}}`,condition:disabled.getText(sf),clauses})
      }
    }
    ts.forEachChild(node,visit)
  }
  visit(sf)
  plans.push({file,text,changes})
}
if (unresolved.length) { console.log(JSON.stringify(unresolved,null,2)); process.exit(1) }
fs.writeFileSync(path.join(evidence,'action-reason-classification.json'), JSON.stringify(plans.map(({file,changes})=>({file,changes})),null,2)+'\n')
if (process.argv.includes('--write')) {
  for (const plan of plans) {
    if (!plan.changes.length) continue
    const absolute = path.join(root,plan.file)
    const bytes = fs.readFileSync(absolute)
    const hash = crypto.createHash('sha256').update(bytes).digest('hex')
    const before = path.join(evidence,hash+'.before')
    if (!fs.existsSync(before)) fs.writeFileSync(before,bytes)
    let text = plan.text
    for (const change of plan.changes.sort((a,b)=>b.position-a.position)) text=text.slice(0,change.position)+change.insert+text.slice(change.position)
    fs.writeFileSync(absolute,text)
  }
  const ownedPath = path.join(evidence,'ui-owned-files.json')
  const owned = JSON.parse(fs.readFileSync(ownedPath,'utf8'))
  fs.writeFileSync(ownedPath,JSON.stringify([...new Set([...owned,...plans.filter(x=>x.changes.length).map(x=>x.file)])].sort(),null,2)+'\n')
}
console.log(JSON.stringify({files:plans.filter(x=>x.changes.length).length,callers:plans.reduce((sum,x)=>sum+x.changes.length,0),written:process.argv.includes('--write')}))
