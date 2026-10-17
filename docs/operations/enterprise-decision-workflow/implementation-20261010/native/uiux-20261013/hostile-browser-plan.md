# J09 그래프·긴 자료명 강건성 검사 제안

## 실행 준비 정정

아래 초기 조사에서 legacy 고정 평가와 workflow 고정 평가의 조회 경로를 같은 것으로 보았습니다. 실제 `warm-uiux-03`은 legacy 평가로 workspace view를 요청해 404로 종료됐습니다. `ReadDecisionWorkspace.read`는 `readWorkflowEvaluation`을 사용하므로 이 요청은 올바른 workflow 화면 준비가 아닙니다.

현재 `hostile.spec.ts`는 기존 `decisionWorkspaceScreenFixture()`가 workflow 생성기로 만든 표현 시험 DTO를 사용합니다. 기존 Next 화면의 읽기 API에 이 DTO와 일관된 완료 분석 job·검토·모델 선택 응답을 주입합니다. 조직·안건·평가 ID와 지문은 이 fixture 안에서 대사합니다. 새 제품 경로나 계산 엔진 변경은 없습니다.

이는 실제 브라우저에서 원래 그래프 컴포넌트의 표시·터치·키보드를 검증하기 위한 자료입니다. 실제 DB 조회, 사용자 권리 검사, 서버 저장 또는 원래 저장 문서의 해시 검증을 통과했다고 뜻하지 않습니다. 해당 검증은 별도 SQL/HTTP·실제 Next 여정과 구분합니다. 현재 작성 완료이며 실제 실행 결과는 고유 run 기록을 따라야 합니다.

## 브라우저 시험 작성 후 상태

2026-10-14 후속 승인으로 새 `test/e2e/uiux/hostile.spec.ts`와 `test/support/uiux-hostile-fixture.ts`를 작성했습니다. 부모만 실행하는 조건을 유지했으며 아직 통과 결과가 아닙니다. 기존 제품 route·코드·engine·archive·기존 fixture를 수정하지 않았습니다. Graft MCP `graft_file_api`는 그래프 파일에서 ‘no definitions indexed’ 오류를 반환했으므로 실제 소스를 읽어 확인했습니다.

320/390px의2개 시험은 bootstrap의 현재 legacy case/evaluation 참조와 실제 workspace GET을 먼저 확인합니다. workspace의 대안 이름 projection만 표시 stub으로 바꾸고, 기존 generator로 만든 새 합성 sensitivity/cost-graphs를 completed status와 job GET 양쪽에 일관되게 제공합니다. 원래 고정 평가 document를 편집하거나 합성 문서를 실제 서버에 저장하지 않습니다. 대안 display revision projection의 이름/ID는 stub이므로 원래 payload hash가 이 수정 projection을 인증했다고 주장하지 않습니다.

같은 비용의 고유 ID 대안2개와 아주 작은 단가 차이의 근접 대안을 만들었습니다. 두 번째 구간의 세 번째 대안은 기존 fixture가 지원하는 fixedCash=null로 미확인 반례를 만듭니다. names는100자 이하이며 같은 접두사·서로 다른 접미사와 무공백 이름을 포함합니다. 원래 generator 입력의 큰 Decimal·0·미확인·signed waterfall 감소 금액을 그대로 대사합니다.

시험은 overlap SVG 좌표, 가까운 세 번째 점, 표의 고유 대안명+수요 행,44px 양방향 button bounding box와 touch,각 drawer의 정확한 전체 이름·금액·문서fingerprint·point inputManifestHash,닫기 후 focus,SVG Enter/Space·Escape 복귀를 확인합니다. 표·상세·page overflow와 별도 table region 스크롤,실측 viewport도 기록합니다. 그래프 SVG의 실제 role은 `group`이며 점 kind는 `scenario`입니다. 아래의 최초 조사 표에서 role/키를 최초 DOM snapshot으로 확인하라고 한 제안을 현재 source 기준으로 좁혔습니다.

이 시험에는 제품 쓰기를 하지 않는다는 assertion과 `displayStub:true,realServerStored:false,originalEvaluationDocumentModified:false` 첨부가 있습니다. 아직 실제200%/themes·PortfolioScreen 근거 문서명 표 자체·실제 서버 그래프 저장·DB권리 검증은 포함하지 않았습니다. 문자열 name이 길다는 사실만으로 이 별도 문서명 표의 UXA-058을 완료로 바꾸지 않습니다. 부모가 format/typecheck와 실제 legacy API 진입·fixture 계약을 확인해야 하며 준비가 실패하면 약한 대체 화면이나 skip으로 바꾸지 않습니다.

2026-10-14의 제한된 읽기 조사입니다. break-ui의 SKILL.md와 CATALOG.md, 원래 그래프·단위 fixture·실제 Next fixture·공급망 flows를 읽었습니다. 이 보고서만 작성했으며 제품·시험·fixture를 수정하거나 서버·시험·빌드를 실행하지 않았습니다. 아래 경로와 locator는 실행 제안이며 실제 PASS가 아닙니다. UXA-055~060은 모두 실제 브라우저 증거가 더 필요합니다.

## 실제 그래프 경로와 현재 fixture의 공백

`DecisionAnalysisGraphs`는 기존 현대 workspace의 **legacy 평가 분기**에 있는 `DecisionWorkspaceAnalysis`에서 사용합니다. 실제 route는 `/enterprise/{organizationId}/decision-cases/{caseId}/workspace`입니다. query는 `dataMode=demo&evaluationRunId={legacyEvaluationRunId}`이며 `contractVersion=token-supply-chain/1`을 붙이면 다른 공급망 분기로 갑니다. 평가 ID를 생략해도 현재 page는 공급망 분기를 선택하므로 그래프 경로 확인에 적절하지 않습니다.

UIX bootstrap에는 `syntheticEdge.caseId`와 `s.legacyEvaluationRunId`가 있습니다. 기존 안건·고정 legacy 평가를 선택해 이 route의 실제 초기 조회가 가능할 후보입니다. 하지만 `test/support/uiux-next-server.ts`는 cost_graphs/sensitivity 완료 job을 준비하지 않습니다. bootstrap의 세 업무 workspacePath와 `token-supply-chain-ui/flows.spec.ts`도 공급망 비교 중심입니다. **현행 fixture가 overlap 그래프를 실제 서버 결과로 제공한다는 증거는 없습니다.** 먼저 기존 legacy 경로에서 분석 status의 사용 가능 여부와 실제 완료 결과를 확인해야 합니다. 없으면 아래 표시 stub을 별도로 준비하거나 gap으로 남깁니다. 제품에 시험 전용 route·dev toggle을 억지로 추가하지 않습니다.

기존 API는 다음과 같습니다. 모두 실제 `DecisionAnalysisApiClient`를 따릅니다.

- status GET: `/api/organizations/{org}/enterprise/decision-cases/{case}/analysis-jobs?dataMode=demo&evaluationRunId={legacyId}`
- job GET: `/api/organizations/{org}/enterprise/analysis-jobs/{jobId}?dataMode=demo`
- 실제 분석을 요청할 경우 같은 case의 analysis-jobs POST와 job의 `/run` POST를 사용합니다. 현재 검사 계획이 승인하지 않은 새 실행을 이 보고서에서 시작하지 않습니다.

status의 `jobs.cost_graphs` 또는 `jobs.sensitivity`에 completed `DecisionAnalysisJobView`를 전달하면 그 `result.output.document`가 원래 컴포넌트의 costGraphs/sensitivity props에 도달합니다. 이름은 workspace `view.decisionCase.alternatives`의 ID별 name이 `alternativeName(id)`로 전달합니다. 상세 열기 직전에 job GET을 다시 읽어 `result.payloadHash`가 현재 표시 job과 같은지 확인합니다. 따라서 stub을 쓰면 **status와 해당 job GET 모두** 같은 합성 job/document를 일관되게 반환해야 합니다. context의 org/mode/case/evaluation ID도 실제 선택 문맥과 맞춰야 하며 원래 클라이언트 검사를 끄면 안 됩니다.

## 실제 저장 검사와 표시 stub의 경계

실제 서버 저장·권리·고정 hash 검증은 기존 API의 원본 응답으로 수행합니다. 표시 강건성은 동일 workspace route에서 Playwright API 응답 stub 또는 이미 준비된 원컴포넌트 props 경계로 별도 수행할 수 있습니다. 두 종류의 기록에 `realServerStored`와 `displayStub`를 구분합니다.

`test/support/decision-analysis-graphs.ts`의 `decisionAnalysisGraphsFixture()`는 실제 `createDecisionCostGraphs`와 `evaluateDecisionSensitivity`를 사용하여 합성 문서를 생성합니다. 현재 fixture에는 큰 수치·0·미확인·수요 경계가 있으며 jsdom용 재사용 자원입니다. browser harness는 아직 없습니다. 필요한 별도 합성 입력을 generator에 넣어 **새 시험 문서**를 만들 수 있지만 기존 고정 평가의 result·fingerprint·engineArtifactHash를 편집해서 서버 검증을 통과했다고 기록해서는 안 됩니다. stub 응답을 통과시키는 것이 실제 서버 저장 검증은 아닙니다. dev-only toggle보다 시험별 route stub 분리가 현재 범위에 맞으며 제품 UI에 toggle을 노출하지 않습니다.

## 현실적인 데이터와 한도

| 화면 값 | 입력 경계 | 확인한 한도·제안 값 |
| --- | --- | --- |
| 대안·안건 이름 | workspace alternatives.name / case revision.name → alternativeName | `alternative.ts:171`, `decision-case.ts:224`의100자입니다. ‘아시아 고객 상담 품질 검토를 포함한 공동 운영 전환안 — 서울’과 같은 접두사의 ‘— 싱가포르’를 각각100자 이하로 사용합니다. 붙여넣은5000자 이름은 제외합니다. |
| 긴 자료명·설명 | PortfolioScreen의 evidence item.name/detail | 읽은 표시 타입에서 이 필드의 실제 backend 제한을 확인하지 못했습니다. ‘2026년10월아시아고객상담전환비용근거서울센터최종검토본’처럼 현실적인 무공백 문서명을 사용하고 ‘unbounded 확인’으로 확정하지 않습니다. 실제 수입 schema의 한도는 추가 확인 사항입니다. |
| 고정 비용·부분합·축 원값 | cost.amount / knownPartial / sensitivity point.value | Decimal 문자열 최대40자입니다. 기존 fixture `9007199254740993.125`는 JS safe integer를 넘지만 한도 안입니다. `1234567890.125`, `0`, 작은 양수, 미확인을 함께 검사합니다. |
| 음수 | waterfall의 변화 금액·현금 흐름 | `-120000.5`처럼 감소/유입·유출 차이를 뜻하는 합법적인 signed 필드에 넣습니다. 음수가 금지된 총원가 필드를 억지로 음수로 만들지 않습니다. |
| 부분 비용과 미확인 | EnterpriseCostValueDto | calculated 0 / unknown without subtotal / unknown with knownPartial / not_applicable을 분리합니다. 빈 배열과 null도 별도이며 누락을0으로 채우지 않습니다. |
| 점·대안·구간 | sensitivity model의 segments/alternatives와 계산 options | maxEvaluations 상한1024 안에서2~4대안·소수 지점을 사용합니다. 같은 ID나 무효 중복 React key를 만들어 overlap을 재현하지 않습니다. 1000행 부하 시험은 기존 성능 중단 범위에 따라 제외합니다. |
| 단위·통화·기간·시간대 | document policy/source manifest / graph coveredPeriod | KRW·USD, 수요 단위, 관측/전망/예산 구분과 종료 제외 기간을 유지합니다. 표시 이름을 바꾼다고 원래 단위나 금액 기준을 합치지 않습니다. |
| 상세의 원천 ID·hash·고정 참조 | inputManifest.pins·document metadata·pointHash | 원문 전체를 그대로 읽어 대사합니다. 실제 저장 문서와 stub 문서의 provenance를 분리합니다. |

같은 좌표는 **고유한 대안 ID 두 개에 같은 합법적 비용 모델**을 적용하고 같은 수요 지점에서 generator로 계산하도록 제안합니다. 근접점은 비용 차이가 소량인 별도 대안을 사용합니다. 표시 SVG의 cx/cy를 직접 고치지 않습니다. 여러 series의 교차점·boundary_limit와 evaluated 지점이 가까운 경우도 추가할 수 있습니다. 고정 원문 변경이 아닌 새 합성 시험 입력이며 선택한 sourceHash를 따로 보관합니다.

## 정확한 locator와 실측

수요축을 쓰면 다음 locator가 기존 컴포넌트에 대응합니다. multi-axis의 axisLabel이 다르면 그 반환값으로 이름을 바꾸고 임의 ‘수요’로 치환하지 않습니다.

| 대상 | locator 제안 | 확인할 값·행동 |
| --- | --- | --- |
| 표시 전환 | `getByRole('group', {name:'수요별 전환 조건 표시 방식'})` 안의 `getByRole('button', {name:'표로 보기', exact:true})` | title/hover 없이 대체 경로가 보이고 실제 touch로 전환할 수 있어야 합니다. 비용 추이·요인에도 같은 이름 패턴이 있으므로 반드시 해당 group에 한정합니다. |
| SVG 곡선 | `getByRole('img', {name:'수요별 고정 비용 곡선'})` | 실제 role과 accessible name은 최초 DOM snapshot으로 확인합니다. 해당 SVG `g[role="button"]`의 `data-value`, `data-point-kind`, circle cx/cy/r와 getBoundingClientRect를 대사합니다. |
| 특정 점 | `getByRole('button', {name:'{전체 대안명} 수요 {원값의표시} 비용 근거', exact:true})` | Enter/Space와 focus/name/aria-describedby·desc 유지입니다. bounding box의 CSS px와 touch 결과를 기록합니다. SVG r=4만으로 실패/통과를 선언하지 않습니다. |
| 정확한 대안·수요 행 | `getByRole('table', {name:'수요별 고정 비용 표'})`에서 해당 수요와 전체 대안명을 함께 포함하는 `tr`를 선택한 뒤 `getByRole('button',{name:'근거 보기',exact:true})` | 동일 좌표의 A/B 각각을 따로 touch해서 drawer의 title·대안 ID·수요 원값·금액·document hash·pointHash가 목표 행과 일치해야 합니다. 이름만 같은 행이나 `.first()`로 우연히 성공시키지 않습니다. |
| 상세 drawer | `getByRole('dialog', {name:'{대안명} · 수요 {표시값} 근거', exact:true})` | 실제 대안명·원값·단위·고정 metadata를 확인하고 닫은 뒤 초점 복귀를 대사합니다. 원컴포넌트는 상세 전에 접근 callback을 실행합니다. stub 접근 검사를 실제 서버 권리 통과로 기록하지 않습니다. |
| 자료명 표 | `getByRole('table', {name:'{selectedEvidence.name} 근거 자료'})`의 명시 자료명 행 | PortfolioScreen의 원래 표입니다. X01 고정 화면과 이 시연 화면을 합치지 않습니다. 현재 UIX bootstrap은 이 표를 직접 노출하는 경로를 확인해 주지 않아 별도 기존 route/fixture 확인이 필요합니다. |

표 근거 버튼의 **width와 height 둘 다** 실제 CSS px로 측정합니다. `min-height:44px`만으로44×44 목표가 통과하지 않습니다. 좁은 폭에서도 touch 지점이 정확한 button 내부이고 다른 행을 누르지 않는지 확인합니다. 작은/겹친 SVG 점을 모두44px 투명 원으로 확대하는 방식은 제안하지 않습니다. SVG에서 정확한 선택이 불가능하면 기본으로 보이는 명확한 표 대체 경로의 접근·touch 선택을 동등 경로로 기록합니다. 두 점의 중심 거리와 실제 client rect, 찍은 좌표, 열린 대상 ID를 함께 남깁니다.

UXA-058/059는 이름 접미사와 무공백 문서명의 DOM 원문뿐 아니라 실제 줄바꿈·잘림을 캡처로 대사해야 합니다. 큰 값·음수·0·미확인에서는 표시 문자열의 쉼표를 제외한 원값·소수·부호·단위와 detail의 원값을 비교합니다. Canvas/SVG 축 요약 표시와 상세 원값을 혼동하지 않습니다. `9007199254740993.125`가 Number 반올림으로 바뀌지 않는지 필수 반례입니다.

## 환경과 증거 기록

320/390px에서 touch context와 Light/Dark를 사용합니다. SVG `.curve`는 min-width640이므로 전체 페이지가 아닌 해당 `.plotScroll`만 스크롤하는지 측정합니다. 요청 viewport와 실제 innerWidth/clientWidth, 표의 scrollWidth/clientWidth, 페이지의 scrollWidth/clientWidth를 같이 남깁니다.

실제200%는 기존 token-supply-chain-ui flows의 Chrome 확장 `chrome.tabs.setZoom/getZoom` 경로가 재사용 후보입니다. 이 경로는 devicePixelRatio 변화와 CSS zoom 불변을 확인합니다. viewport를 반으로 줄이거나 root font-size만 키워 실제200%라고 기록하지 않습니다. 해당 extension·별도 context를 UIX runner에 연결한 증거가 아직 없으므로 여기서 실행 가능하다고 확정하지 않습니다.

화면 캡처·기하 수치·touch/keyboard 대상 ID·API stub 여부·source hash·실행 UUID를 한 결과에 연결합니다. 이 계획의 단순 CSS/소스 추론을 실측PASS로 변경하지 않습니다. 현재 가장 큰 gap은 **기존 legacy Next 경로에 완료 그래프 job을 제공하는 browser fixture 부재**와 **PortfolioScreen 근거 자료명의 현재 UIX 실제 route 미확인**입니다. 제품 전용 test route를 추가하지 않고 기존 경로의 API stub 표시 검사와 실제 저장 검증을 분리하는 것이 다음 선택입니다.
