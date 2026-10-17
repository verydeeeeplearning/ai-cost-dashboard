# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-v6v7\boundaries.spec.ts >> V6 TC: 키보드 취소·한 번 저장·재방문·비용 입력 오류·빈/부분/전체 행동 원래 oracle
- Location: test\e2e\enterprise-ui-v6v7\boundaries.spec.ts:241:5

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { level: 2 }).first()
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('heading', { level: 2 }).first() with timeout 5000ms
  - waiting for getByRole('heading', { level: 2 }).first()

```

```yaml
- link "본문으로 이동":
  - /url: "#main-content"
- navigation "전사 의사결정 메뉴":
  - text: AI 비용 의사결정 대시보드
  - link "전사 현황":
    - /url: /enterprise/synthetic-server/screens/overview
  - link "업무·안건":
    - /url: /enterprise/synthetic-server/screens/service
  - link "대안·비용":
    - /url: /enterprise/synthetic-server/screens/comparison
  - link "자원·계약":
    - /url: /enterprise/synthetic-server/screens/resources
  - link "투자·승인":
    - /url: /enterprise/synthetic-server/screens/portfolio
  - link "실적·근거":
    - /url: /enterprise/synthetic-server/screens/actuals
  - button "메뉴 접기" [expanded]
- banner:
  - heading "비용·경제성" [level=1]
  - text: 합성 시연 데이터
  - paragraph: 합성 자료 · 로컬 서버 고정 개정
  - text: 금액 기준
  - combobox "금액 기준" [disabled]:
    - option "기준 미확인" [selected]
    - option "현금 기준"
    - option "기간 비용 기준"
  - text: 비용 화면에서 경계 개정 후 전환 표시 통화
  - combobox "표시 통화" [disabled]:
    - option "통화 미확인" [selected]
  - text: 편집 중
  - button "검토안 고정" [disabled]
  - text: 화면별 서버 저장 버튼을 이용합니다.
- main:
  - strong: 전용 로컬 서버 저장
  - text: 합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는 별도입니다.
  - navigation "서버 11개 화면":
    - link "업무·검토 요약":
      - /url: /enterprise/synthetic-server/screens/overview
    - link "대안 비교":
      - /url: /enterprise/synthetic-server/screens/comparison
    - link "업무 정의·요구 조건":
      - /url: /enterprise/synthetic-server/screens/service
    - link "비용·경제성":
      - /url: /enterprise/synthetic-server/screens/economics
    - link "운영 공수·수요·재투입":
      - /url: /enterprise/synthetic-server/screens/operations
    - link "공유 자원":
      - /url: /enterprise/synthetic-server/screens/resources
    - link "계약 조건":
      - /url: /enterprise/synthetic-server/screens/contracts
    - link "투자 조합":
      - /url: /enterprise/synthetic-server/screens/portfolio
    - link "고정 검토·선택":
      - /url: /enterprise/synthetic-server/screens/reviews
    - link "실적 정정":
      - /url: /enterprise/synthetic-server/screens/actuals
    - link "상품 조건":
      - /url: /enterprise/synthetic-server/screens/product
  - alert: 지정한 전용 localhost 합성 서버가 필요합니다.
- alert
```

```
Error: <!DOCTYPE html><html lang="ko" class="__variable_fde3a9"><head><meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><link rel="stylesheet" href="/_next/static/css/549c009f510480a0.css" data-precedence="next"/><link rel="stylesheet" href="/_next/static/css/7af143a1cc9f7ab0.css" data-precedence="next"/><link rel="stylesheet" href="/_next/static/css/e847b1517a7a3970.css" data-precedence="next"/><link rel="stylesheet" href="/_next/static/css/80b0af1d7d752de6.css" data-precedence="next"/><link rel="preload" as="script" fetchPriority="low" href="/_next/static/chunks/webpack-c81d9bc11d18cf99.js"/><script src="/_next/static/chunks/2ac1d58c-ef53281264afd5f9.js" async=""></script><script src="/_next/static/chunks/7613-73a88824039f39b7.js" async=""></script><script src="/_next/static/chunks/main-app-e6aaeec99c60cb3b.js" async=""></script><script src="/_next/static/chunks/7940-056e864870a9c902.js" async=""></script><script src="/_next/static/chunks/2518-2f0d7cc2d46f2c35.js" async=""></script><script src="/_next/static/chunks/5108-a00beee377c3a563.js" async=""></script><script src="/_next/static/chunks/5471-da437ea97f402ade.js" async=""></script><script src="/_next/static/chunks/7501-28f1121422ee1de0.js" async=""></script><script src="/_next/static/chunks/4781-ba8b6b3144f1f784.js" async=""></script><script src="/_next/static/chunks/9545-fd90dcafbb32589a.js" async=""></script><script src="/_next/static/chunks/9329-3e79cf495094e34c.js" async=""></script><script src="/_next/static/chunks/9894-32ee516eccccc436.js" async=""></script><script src="/_next/static/chunks/6168-d135792b531ba294.js" async=""></script><script src="/_next/static/chunks/app/layout-ba60bfd68681de0d.js" async=""></script><script src="/_next/static/chunks/app/not-found-3a681fdead753428.js" async=""></script><meta name="robots" content="noindex"/><title>AI 비용 의사결정 대시보드</title><meta name="description" content="업무별 조건을 충족하는 AI 배포 방식을 비교하고, 비용 근거를 확인한다."/><link rel="icon" href="/icon.svg?b029c6fa81b46cee" type="image/svg+xml" sizes="any"/><script src="/_next/static/chunks/polyfills-42372ed130431b0a.js" noModule=""></script></head><body><div hidden=""><!--$--><!--/$--></div><!--$!--><template data-dgst="BAILOUT_TO_CLIENT_SIDE_RENDERING"></template><!--/$--><div class="app-shell_shell__RFxxb"><a href="#main-content" class="app-shell_skipLink__qEfOD">본문으로 이동</a><div class="app-shell_navColumn__EEZ_Q"><div class="app-shell_nav__3TftR"><nav aria-label="화면" class="nav-rail_rail__yMBOB"><span class="nav-rail_brand__GaGzz">AI 비용 의사결정 대시보드</span><div class="nav-rail_flow__Izh5t" data-testid="nav-flow"><ul class="nav-rail_route__KzXCR" aria-label="검토 흐름"><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/"><span class="nav-rail_marker__U7KyV" aria-hidden="true">1</span><span class="nav-rail_stationName__6oCrp">검토 홈</span></a></li><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/workloads"><span class="nav-rail_marker__U7KyV" aria-hidden="true">2</span><span class="nav-rail_stationName__6oCrp">업무·조건</span></a></li><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/models"><span class="nav-rail_marker__U7KyV" aria-hidden="true">3</span><span class="nav-rail_stationName__6oCrp">대안 비교</span></a></li><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/mix"><span class="nav-rail_marker__U7KyV" aria-hidden="true">4</span><span class="nav-rail_stationName__6oCrp">비용·개선</span></a></li><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/report/brief"><span class="nav-rail_marker__U7KyV" aria-hidden="true">5</span><span class="nav-rail_stationName__6oCrp">검토·승인</span></a></li><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/projects"><span class="nav-rail_marker__U7KyV" aria-hidden="true">6</span><span class="nav-rail_stationName__6oCrp">실적·변경</span></a></li></ul></div><details class="nav-rail_detailLinks__2kBVv"><summary>분석 도구</summary><ul class="nav-rail_list__ehmRo" aria-label="분석 도구"><li><a class="nav-rail_link__IN0LA" href="/crossover">전환 지점</a></li><li><a class="nav-rail_link__IN0LA" href="/hardware">GPU 하드웨어 비교</a></li><li><a class="nav-rail_link__IN0LA" href="/experiments">비용 절감 실험</a></li><li><a class="nav-rail_link__IN0LA" href="/catalog">모델·가격 목록</a></li><li><a class="nav-rail_link__IN0LA" href="/report">검토 보고서</a></li></ul></details><div role="group" aria-label="전사 검토 시연" class="nav-rail_management__JuGj2"><span class="nav-rail_groupTitle__3SIA_">전사 검토 시연</span><a class="nav-rail_link__IN0LA" href="/enterprise/demo">전사 투자·예산 시연</a></div><div class="nav-rail_management__JuGj2"><ul class="nav-rail_list__ehmRo"><li><a class="nav-rail_link__IN0LA" href="/privacy">개인정보 처리 안내</a></li></ul></div></nav></div></div><div class="app-shell_column__yFWte"><header aria-label="시나리오 정보" class="context-bar_bar__9qAyL"><p class="context-bar_placeholder__8YQhO" data-testid="context-basis">시나리오를 불러오는 중이다.</p><div class="context-bar_trail__73wL8" data-testid="context-trail"></div></header><main id="main-content" tabindex="-1" class="app-shell_main___gaj9"><section class="not-found-screen_screen__PId9h"><h1 class="not-found-screen_title__K3eRP">요청한 화면을 찾을 수 없다</h1><p>주소가 바뀌었거나 없는 화면이다. 이동 막대에서 화면을 선택하거나 의사결정 요약으로 이동한다.</p><p>프로젝트, 계정, 조직 설정 화면은 로그인 기능을 설정한 배포에서만 사용할 수 있다. 조회 화면은 로그인 없이 사용할 수 있다.</p><p><a class="not-found-screen_home__87R_V" href="/">의사결정 요약으로 이동</a></p></section><!--$--><!--/$--></main></div></div><script src="/_next/static/chunks/webpack-c81d9bc11d18cf99.js" id="_R_" async=""></script><script>(self.__next_f=self.__next_f||[]).push([0])</script><script>self.__next_f.push([1,"1:\"$Sreact.fragment\"\n2:I[28943,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"2518\",\"static/chunks/2518-2f0d7cc2d46f2c35.js\",\"5108\",\"static/chunks/5108-a00beee377c3a563.js\",\"5471\",\"static/chunks/5471-da437ea97f402ade.js\",\"7501\",\"static/chunks/7501-28f1121422ee1de0.js\",\"4781\",\"static/chunks/4781-ba8b6b3144f1f784.js\",\"9545\",\"static/chunks/9545-fd90dcafbb32589a.js\",\"9329\",\"static/chunks/9329-3e79cf495094e34c.js\",\"9894\",\"static/chunks/9894-32ee516eccccc436.js\",\"6168\",\"static/chunks/6168-d135792b531ba294.js\",\"7177\",\"static/chunks/app/layout-ba60bfd68681de0d.js\"],\"ScenarioStoreClient\"]\n3:I[1125,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"2518\",\"static/chunks/2518-2f0d7cc2d46f2c35.js\",\"5108\",\"static/chunks/5108-a00beee377c3a563.js\",\"5471\",\"static/chunks/5471-da437ea97f402ade.js\",\"7501\",\"static/chunks/7501-28f1121422ee1de0.js\",\"4781\",\"static/chunks/4781-ba8b6b3144f1f784.js\",\"9545\",\"static/chunks/9545-fd90dcafbb32589a.js\",\"9329\",\"static/chunks/9329-3e79cf495094e34c.js\",\"9894\",\"static/chunks/9894-32ee516eccccc436.js\",\"6168\",\"static/chunks/6168-d135792b531ba294.js\",\"7177\",\"static/chunks/app/layout-ba60bfd68681de0d.js\"],\"RouteShellClient\"]\n4:I[7671,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"2518\",\"static/chunks/2518-2f0d7cc2d46f2c35.js\",\"5108\",\"static/chunks/5108-a00beee377c3a563.js\",\"5471\",\"static/chunks/5471-da437ea97f402ade.js\",\"7501\",\"static/chunks/7501-28f1121422ee1de0.js\",\"4781\",\"static/chunks/4781-ba8b6b3144f1f784.js\",\"9545\",\"static/chunks/9545-fd90dcafbb32589a.js\",\"9329\",\"static/chunks/9329-3e79cf495094e34c.js\",\"9894\",\"static/chunks/9894-32ee516eccccc436.js\",\"6168\",\"static/chunks/6168-d135792b531ba294.js\",\"7177\",\"static/chunks/app/layout-ba60bfd68681de0d.js\"],\"NavRailClient\"]\n5:I[7671,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"2518\",\"static/chunks/2518-2f0d7cc2d46f2c35.js\",\"5108\",\"static/chunks/5108-a00beee377c3a563.js\",\"5471\",\"static/chunks/5471-da437ea97f402ade.js\",\"7501\",\"static/chunks/7501-28f1121422ee1de0.js\",\"4781\",\"static/chunks/4781-ba8b6b3144f1f784.js\",\"9545\",\"static/chunks/9545-fd90dcafbb32589a.js\",\"9329\",\"static/chunks/9329-3e79cf495094e34c.js\",\"9894\",\"static/chunks/9894-32ee516eccccc436.js\",\"6168\",\"static/chunks/6168-d135792b531ba294.js\",\"7177\",\"static/chunks/app/layout-ba60bfd68681de0d.js\"],\"ContextBarClient\"]\n6:I[7671,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"2518\",\"static/chunks/2518-2f0d7cc2d46f2c35.js\",\"5108\",\"static/chunks/5108-a00beee377c3a563.js\",\"5471\",\"static/chunks/5471-da437ea97f402ade.js\",\"7501\",\"static/chunks/7501-28f1121422ee1de0.js\",\"4781\",\"static/chunks/4781-ba8b6b3144f1f784.js\",\"9545\",\"static/chunks/9545-fd90dcafbb32589a.js\",\"9329\",\"static/chunks/9329-3e79cf495094e34c.js\",\"9894\",\"static/chunks/9894-32ee516eccccc436.js\",\"6168\",\"static/chunks/6168-d135792b531ba294.js\",\"7177\",\"static/chunks/app/layout-ba60bfd68681de0d.js\"],\"NextStepClient\"]\n7:I[15681,[],\"\"]\n8:I[53749,[],\"\"]\n9:I[87940,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"4345\",\"static/chunks/app/not-found-3a681fdead753428.js\"],\"\"]\na:I[36916,[],\"OutletBoundary\"]\nb:\"$Sreact.suspense\"\ne:I[36916,[],\"ViewportBoundary\"]\n10:I[36916,[],\"MetadataBoundary\"]\n12:I[61619,[],\"default\",1]\n:HL[\"/_next/static/css/549c009f510480a0.css\",\"style\"]\n:HL[\"/_next/static/css/7af143a1cc9f7ab0.css\",\"style\"]\n:HL[\"/_next/static/css/e847b1517a7a3970.css\",\"style\"]\n:HL[\"/_next/static/css/80b0af1d7d752de6.css\",\"style\"]\nd:X\n0:{\"P\":null,\"c\":[\"\",\"_not-found\"],\"q\":\"\",\"i\":false,\"f\":[[[\"\",{\"children\":[\"_not-found\",{\"children\":[\"__PAGE__\",{},\"$undefined\",\"$undefined\",4608]},\"$undefined\",\"$undefined\",4608]},\"$undefined\",\"$undefined\",4624],[[\"$\",\"$1\",\"c\",{\"children\":[[[\"$\",\"link\",\"0\",{\"rel\":\"stylesheet\",\"href\":\"/_next/static/css/549c009f510480a0.css\",\"precedence\":\"next\",\"crossOrigin\":\"$undefined\",\"nonce\":\"$undefined\"}],[\"$\",\"link\",\"1\",{\"rel\":\"stylesheet\",\"href\":\"/_next/static/css/7af143a1cc9f7ab0.css\",\"precedence\":\"next\",\"crossOrigin\":\"$undefined\",\"nonce\":\"$undefined\"}],[\"$\",\"link\",\"2\",{\"rel\":\"stylesheet\",\"href\":\"/_next/static/css/e847b1517a7a3970.css\",\"precedence\":\"next\",\"crossOrigin\":\"$undefined\",\"nonce\":\"$undefined\"}]],[\"$\",\"html\",null,{\"lang\":\"ko\",\"className\":\"__variable_fde3a9\",\"children\":[\"$\",\"body\",null,{\"children\":[\"$\",\"$L2\",null,{\"authEnabled\":false,\"children\":[\"$\",\"$L3\",null,{\"nav\":[\"$\",\"$L4\",null,{\"authEnabled\":false}],\"bar\":[\"$\",\"$L5\",null,{\"authEnabled\":false}],\"next\":[\"$\",\"$L6\",null,{}],\"children\":[\"$\",\"$L7\",null,{\"parallelRouterKey\":\"children\",\"error\":\"$undefined\",\"errorStyles\":\"$undefined\",\"errorScripts\":\"$undefined\",\"template\":[\"$\",\"$L8\",null,{}],\"templateStyles\":\"$undefined\",\"templateScripts\":\"$undefined\",\"notFound\":[[\"$\",\"section\",null,{\"className\":\"not-found-screen_screen__PId9h\",\"children\":[[\"$\",\"h1\",null,{\"className\":\"not-found-screen_title__K3eRP\",\"children\":\"요청한 화면을 찾을 수 없다\"}],[\"$\",\"p\",null,{\"children\":\"주소가 바뀌었거나 없는 화면이다. 이동 막대에서 화면을 선택하거나 의사결정 요약으로 이동한다.\"}],[\"$\",\"p\",null,{\"children\":\"프로젝트, 계정, 조직 설정 화면은 로그인 기능을 설정한 배포에서만 사용할 수 있다. 조회 화면은 로그인 없이 사용할 수 있다.\"}],[\"$\",\"p\",null,{\"children\":[\"$\",\"$L9\",null,{\"href\":\"/\",\"className\":\"not-found-screen_home__87R_V\",\"children\":\"의사결정 요약으로 이동\"}]}]]}],[[\"$\",\"link\",\"0\",{\"rel\":\"stylesheet\",\"href\":\"/_next/static/css/80b0af1d7d752de6.css\",\"precedence\":\"next\",\"crossOrigin\":\"$undefined\",\"nonce\":\"$undefined\"}]]],\"forbidden\":\"$undefined\",\"unauthorized\":\"$undefined\"}]}]}]}]}]]}],{\"children\":[[\"$\",\"$1\",\"c\",{\"children\":[null,[\"$\",\"$L7\",null,{\"parallelRouterKey\":\"children\",\"error\":\"$undefined\",\"errorStyles\":\"$undefined\",\"errorScripts\":\"$undefined\",\"template\":[\"$\",\"$L8\",null,{}],\"templateStyles\":\"$undefined\",\"templateScripts\":\"$undefined\",\"notFound\":\"$undefined\",\"forbidden\":\"$undefined\",\"unauthorized\":\"$undefined\"}]]}],{\"children\":[[\"$\",\"$1\",\"c\",{\"children\":[[\"$\",\"section\",null,{\"className\":\"not-found-screen_screen__PId9h\",\"children\":[[\"$\",\"h1\",null,{\"className\":\"not-found-screen_title__K3eRP\",\"children\":\"요청한 화면을 찾을 수 없다\"}],[\"$\",\"p\",null,{\"children\":\"주소가 바뀌었거나 없는 화면이다. 이동 막대에서 화면을 선택하거나 의사결정 요약으로 이동한다.\"}],[\"$\",\"p\",null,{\"children\":\"프로젝트, 계정, 조직 설정 화면은 로그인 기능을 설정한 배포에서만 사용할 수 있다. 조회 화면은 로그인 없이 사용할 수 있다.\"}],[\"$\",\"p\",null,{\"children\":[\"$\",\"$L9\",null,{\"href\":\"/\",\"className\":\"not-found-screen_home__87R_V\",\"children\":\"의사결정 요약으로 이동\"}]}]]}],[[\"$\",\"link\",\"0\",{\"rel\":\"stylesheet\",\"href\":\"/_next/static/css/80b0af1d7d752de6.css\",\"precedence\":\"next\",\"crossOrigin\":\"$undefined\",\"nonce\":\"$undefined\"}]],[\"$\",\"$La\",null,{\"children\":[\"$\",\"$b\",null,{\"name\":\"Next.MetadataOutlet\",\"children\":\"$@c\"}]}]]}],{},null,false,null]},null,false,\"$d\"]},null,false,null],[\"$\",\"$1\",\"h\",{\"children\":[[\"$\",\"meta\",null,{\"name\":\"robots\",\"content\":\"noindex\"}],[\"$\",\"$Le\",null,{\"children\":\"$Lf\"}],[\"$\",\"div\",null,{\"hidden\":true,\"children\":[\"$\",\"$L10\",null,{\"children\":[\"$\",\"$b\",null,{\"name\":\"Next.Metadata\",\"children\":\"$L11\"}]}]}],null]}],false]],\"m\":\"$undefined\",\"G\":[\"$12\",[]],\"S\":true,\"h\":null,\"r\":\"$undefined\",\"s\":\"$undefined\",\"a\":\"$undefined\",\"l\":\"$undefined\",\"p\":\"$undefined\",\"d\":\"$undefined\",\"b\":\"p6a6WXbbvp7sroT86bygP\"}\nd:C\nf:[[\"$\",\"meta\",\"0\",{\"charSet\":\"utf-8\"}],[\"$\",\"meta\",\"1\",{\"name\":\"viewport\",\"content\":\"width=device-width, initial-scale=1\"}]]\n13:I[5621,[],\"IconMark\"]\nc:null\n11:[[\"$\",\"title\",\"0\",{\"children\":\"AI 비용 의사결정 대시보드\"}],[\"$\",\"meta\",\"1\",{\"name\":\"description\",\"content\":\"업무별 조건을 충족하는 AI 배포 방식을 비교하고, 비용 근거를 확인한다.\"}],[\"$\",\"link\",\"2\",{\"rel\":\"icon\",\"href\":\"/icon.svg?b029c6fa81b46cee\",\"type\":\"image/svg+xml\",\"sizes\":\"any\"}],[\"$\",\"$L13\",\"3\",{}]]\n"])</script></body></html>

expect(received).toBe(expected) // Object.is equality

Expected: 200
Received: 404
```

# Test source

```ts
  1   | import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
  2   | import { mkdir, writeFile } from 'node:fs/promises'
  3   | import type { ServerWorkspaceBootstrap } from '@/app/enterprise/server/server-workspace-types'
  4   | const headers = { Authorization: 'Bearer synthetic-session' }
  5   | const org = '00000000-0000-4000-8000-000000000201'
  6   | const base = `/api/organizations/${org}/enterprise`
  7   | const root = '/enterprise/synthetic-server/screens'
  8   | const output = `${process.env.ENTERPRISE_UI_REPAIR_OUTPUT ?? 'output/enterprise-ui-v6v7/final'}/evidence`
  9   | const screens = [
  10  |   'overview',
  11  |   'comparison',
  12  |   'service',
  13  |   'economics',
  14  |   'operations',
  15  |   'resources',
  16  |   'contracts',
  17  |   'portfolio',
  18  |   'reviews',
  19  |   'actuals',
  20  |   'product',
  21  | ] as const
  22  | interface Journal {
  23  |   method: string
  24  |   path: string
  25  |   query: string
  26  |   status: number
  27  |   key: string | null
  28  |   bodyHash: string
  29  |   responseHash: string
  30  | }
  31  | interface Stats {
  32  |   counts: Record<string, number>
  33  |   journal: Journal[]
  34  |   bootstrap: ServerWorkspaceBootstrap
  35  |   initialRunId: string
  36  |   dataDirectory: string
  37  | }
  38  | async function stats(request: APIRequestContext): Promise<Stats> {
  39  |   const r = await request.get('/__ui-fixture/stats', { headers })
  40  |   expect(r.status()).toBe(200)
  41  |   return r.json()
  42  | }
  43  | async function control(request: APIRequestContext, data: unknown) {
  44  |   const r = await request.post('/__ui-fixture/control', { headers, data })
> 45  |   expect(r.status(), await r.text()).toBe(200)
      |                                      ^ Error: <!DOCTYPE html><html lang="ko" class="__variable_fde3a9"><head><meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><link rel="stylesheet" href="/_next/static/css/549c009f510480a0.css" data-precedence="next"/><link rel="stylesheet" href="/_next/static/css/7af143a1cc9f7ab0.css" data-precedence="next"/><link rel="stylesheet" href="/_next/static/css/e847b1517a7a3970.css" data-precedence="next"/><link rel="stylesheet" href="/_next/static/css/80b0af1d7d752de6.css" data-precedence="next"/><link rel="preload" as="script" fetchPriority="low" href="/_next/static/chunks/webpack-c81d9bc11d18cf99.js"/><script src="/_next/static/chunks/2ac1d58c-ef53281264afd5f9.js" async=""></script><script src="/_next/static/chunks/7613-73a88824039f39b7.js" async=""></script><script src="/_next/static/chunks/main-app-e6aaeec99c60cb3b.js" async=""></script><script src="/_next/static/chunks/7940-056e864870a9c902.js" async=""></script><script src="/_next/static/chunks/2518-2f0d7cc2d46f2c35.js" async=""></script><script src="/_next/static/chunks/5108-a00beee377c3a563.js" async=""></script><script src="/_next/static/chunks/5471-da437ea97f402ade.js" async=""></script><script src="/_next/static/chunks/7501-28f1121422ee1de0.js" async=""></script><script src="/_next/static/chunks/4781-ba8b6b3144f1f784.js" async=""></script><script src="/_next/static/chunks/9545-fd90dcafbb32589a.js" async=""></script><script src="/_next/static/chunks/9329-3e79cf495094e34c.js" async=""></script><script src="/_next/static/chunks/9894-32ee516eccccc436.js" async=""></script><script src="/_next/static/chunks/6168-d135792b531ba294.js" async=""></script><script src="/_next/static/chunks/app/layout-ba60bfd68681de0d.js" async=""></script><script src="/_next/static/chunks/app/not-found-3a681fdead753428.js" async=""></script><meta name="robots" content="noindex"/><title>AI 비용 의사결정 대시보드</title><meta name="description" content="업무별 조건을 충족하는 AI 배포 방식을 비교하고, 비용 근거를 확인한다."/><link rel="icon" href="/icon.svg?b029c6fa81b46cee" type="image/svg+xml" sizes="any"/><script src="/_next/static/chunks/polyfills-42372ed130431b0a.js" noModule=""></script></head><body><div hidden=""><!--$--><!--/$--></div><!--$!--><template data-dgst="BAILOUT_TO_CLIENT_SIDE_RENDERING"></template><!--/$--><div class="app-shell_shell__RFxxb"><a href="#main-content" class="app-shell_skipLink__qEfOD">본문으로 이동</a><div class="app-shell_navColumn__EEZ_Q"><div class="app-shell_nav__3TftR"><nav aria-label="화면" class="nav-rail_rail__yMBOB"><span class="nav-rail_brand__GaGzz">AI 비용 의사결정 대시보드</span><div class="nav-rail_flow__Izh5t" data-testid="nav-flow"><ul class="nav-rail_route__KzXCR" aria-label="검토 흐름"><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/"><span class="nav-rail_marker__U7KyV" aria-hidden="true">1</span><span class="nav-rail_stationName__6oCrp">검토 홈</span></a></li><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/workloads"><span class="nav-rail_marker__U7KyV" aria-hidden="true">2</span><span class="nav-rail_stationName__6oCrp">업무·조건</span></a></li><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/models"><span class="nav-rail_marker__U7KyV" aria-hidden="true">3</span><span class="nav-rail_stationName__6oCrp">대안 비교</span></a></li><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/mix"><span class="nav-rail_marker__U7KyV" aria-hidden="true">4</span><span class="nav-rail_stationName__6oCrp">비용·개선</span></a></li><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/report/brief"><span class="nav-rail_marker__U7KyV" aria-hidden="true">5</span><span class="nav-rail_stationName__6oCrp">검토·승인</span></a></li><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/projects"><span class="nav-rail_marker__U7KyV" aria-hidden="true">6</span><span class="nav-rail_stationName__6oCrp">실적·변경</span></a></li></ul></div><details class="nav-rail_detailLinks__2kBVv"><summary>분석 도구</summary><ul class="nav-rail_list__ehmRo" aria-label="분석 도구"><li><a class="nav-rail_link__IN0LA" href="/crossover">전환 지점</a></li><li><a class="nav-rail_link__IN0LA" href="/hardware">GPU 하드웨어 비교</a></li><li><a class="nav-rail_link__IN0LA" href="/experiments">비용 절감 실험</a></li><li><a class="nav-rail_link__IN0LA" href="/catalog">모델·가격 목록</a></li><li><a class="nav-rail_link__IN0LA" href="/report">검토 보고서</a></li></ul></details><div role="group" aria-label="전사 검토 시연" class="nav-rail_management__JuGj2"><span class="nav-rail_groupTitle__3SIA_">전사 검토 시연</span><a class="nav-rail_link__IN0LA" href="/enterprise/demo">전사 투자·예산 시연</a></div><div class="nav-rail_management__JuGj2"><ul class="nav-rail_list__ehmRo"><li><a class="nav-rail_link__IN0LA" href="/privacy">개인정보 처리 안내</a></li></ul></div></nav></div></div><div class="app-shell_column__yFWte"><header aria-label="시나리오 정보" class="context-bar_bar__9qAyL"><p class="context-bar_placeholder__8YQhO" data-testid="context-basis">시나리오를 불러오는 중이다.</p><div class="context-bar_trail__73wL8" data-testid="context-trail"></div></header><main id="main-content" tabindex="-1" class="app-shell_main___gaj9"><section class="not-found-screen_screen__PId9h"><h1 class="not-found-screen_title__K3eRP">요청한 화면을 찾을 수 없다</h1><p>주소가 바뀌었거나 없는 화면이다. 이동 막대에서 화면을 선택하거나 의사결정 요약으로 이동한다.</p><p>프로젝트, 계정, 조직 설정 화면은 로그인 기능을 설정한 배포에서만 사용할 수 있다. 조회 화면은 로그인 없이 사용할 수 있다.</p><p><a class="not-found-screen_home__87R_V" href="/">의사결정 요약으로 이동</a></p></section><!--$--><!--/$--></main></div></div><script src="/_next/static/chunks/webpack-c81d9bc11d18cf99.js" id="_R_" async=""></script><script>(self.__next_f=self.__next_f||[]).push([0])</script><script>self.__next_f.push([1,"1:\"$Sreact.fragment\"\n2:I[28943,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"2518\",\"static/chunks/2518-2f0d7cc2d46f2c35.js\",\"5108\",\"static/chunks/5108-a00beee377c3a563.js\",\"5471\",\"static/chunks/5471-da437ea97f402ade.js\",\"7501\",\"static/chunks/7501-28f1121422ee1de0.js\",\"4781\",\"static/chunks/4781-ba8b6b3144f1f784.js\",\"9545\",\"static/chunks/9545-fd90dcafbb32589a.js\",\"9329\",\"static/chunks/9329-3e79cf495094e34c.js\",\"9894\",\"static/chunks/9894-32ee516eccccc436.js\",\"6168\",\"static/chunks/6168-d135792b531ba294.js\",\"7177\",\"static/chunks/app/layout-ba60bfd68681de0d.js\"],\"ScenarioStoreClient\"]\n3:I[1125,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"2518\",\"static/chunks/2518-2f0d7cc2d46f2c35.js\",\"5108\",\"static/chunks/5108-a00beee377c3a563.js\",\"5471\",\"static/chunks/5471-da437ea97f402ade.js\",\"7501\",\"static/chunks/7501-28f1121422ee1de0.js\",\"4781\",\"static/chunks/4781-ba8b6b3144f1f784.js\",\"9545\",\"static/chunks/9545-fd90dcafbb32589a.js\",\"9329\",\"static/chunks/9329-3e79cf495094e34c.js\",\"9894\",\"static/chunks/9894-32ee516eccccc436.js\",\"6168\",\"static/chunks/6168-d135792b531ba294.js\",\"7177\",\"static/chunks/app/layout-ba60bfd68681de0d.js\"],\"RouteShellClient\"]\n4:I[7671,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"2518\",\"static/chunks/2518-2f0d7cc2d46f2c35.js\",\"5108\",\"static/chunks/5108-a00beee377c3a563.js\",\"5471\",\"static/chunks/5471-da437ea97f402ade.js\",\"7501\",\"static/chunks/7501-28f1121422ee1de0.js\",\"4781\",\"static/chunks/4781-ba8b6b3144f1f784.js\",\"9545\",\"static/chunks/9545-fd90dcafbb32589a.js\",\"9329\",\"static/chunks/9329-3e79cf495094e34c.js\",\"9894\",\"static/chunks/9894-32ee516eccccc436.js\",\"6168\",\"static/chunks/6168-d135792b531ba294.js\",\"7177\",\"static/chunks/app/layout-ba60bfd68681de0d.js\"],\"NavRailClient\"]\n5:I[7671,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"2518\",\"static/chunks/2518-2f0d7cc2d46f2c35.js\",\"5108\",\"static/chunks/5108-a00beee377c3a563.js\",\"5471\",\"static/chunks/5471-da437ea97f402ade.js\",\"7501\",\"static/chunks/7501-28f1121422ee1de0.js\",\"4781\",\"static/chunks/4781-ba8b6b3144f1f784.js\",\"9545\",\"static/chunks/9545-fd90dcafbb32589a.js\",\"9329\",\"static/chunks/9329-3e79cf495094e34c.js\",\"9894\",\"static/chunks/9894-32ee516eccccc436.js\",\"6168\",\"static/chunks/6168-d135792b531ba294.js\",\"7177\",\"static/chunks/app/layout-ba60bfd68681de0d.js\"],\"ContextBarClient\"]\n6:I[7671,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"2518\",\"static/chunks/2518-2f0d7cc2d46f2c35.js\",\"5108\",\"static/chunks/5108-a00beee377c3a563.js\",\"5471\",\"static/chunks/5471-da437ea97f402ade.js\",\"7501\",\"static/chunks/7501-28f1121422ee1de0.js\",\"4781\",\"static/chunks/4781-ba8b6b3144f1f784.js\",\"9545\",\"static/chunks/9545-fd90dcafbb32589a.js\",\"9329\",\"static/chunks/9329-3e79cf495094e34c.js\",\"9894\",\"static/chunks/9894-32ee516eccccc436.js\",\"6168\",\"static/chunks/6168-d135792b531ba294.js\",\"7177\",\"static/chunks/app/layout-ba60bfd68681de0d.js\"],\"NextStepClient\"]\n7:I[15681,[],\"\"]\n8:I[53749,[],\"\"]\n9:I[87940,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"4345\",\"static/chunks/app/not-found-3a681fdead753428.js\"],\"\"]\na:I[36916,[],\"OutletBoundary\"]\nb:\"$Sreact.suspense\"\ne:I[36916,[],\"ViewportBoundary\"]\n10:I[36916,[],\"MetadataBoundary\"]\n12:I[61619,[],\"default\",1]\n:HL[\"/_next/static/css/549c009f510480a0.css\",\"style\"]\n:HL[\"/_next/static/css/7af143a1cc9f7ab0.css\",\"style\"]\n:HL[\"/_next/static/css/e847b1517a7a3970.css\",\"style\"]\n:HL[\"/_next/static/css/80b0af1d7d752de6.css\",\"style\"]\nd:X\n0:{\"P\":null,\"c\":[\"\",\"_not-found\"],\"q\":\"\",\"i\":false,\"f\":[[[\"\",{\"children\":[\"_not-found\",{\"children\":[\"__PAGE__\",{},\"$undefined\",\"$undefined\",4608]},\"$undefined\",\"$undefined\",4608]},\"$undefined\",\"$undefined\",4624],[[\"$\",\"$1\",\"c\",{\"children\":[[[\"$\",\"link\",\"0\",{\"rel\":\"stylesheet\",\"href\":\"/_next/static/css/549c009f510480a0.css\",\"precedence\":\"next\",\"crossOrigin\":\"$undefined\",\"nonce\":\"$undefined\"}],[\"$\",\"link\",\"1\",{\"rel\":\"stylesheet\",\"href\":\"/_next/static/css/7af143a1cc9f7ab0.css\",\"precedence\":\"next\",\"crossOrigin\":\"$undefined\",\"nonce\":\"$undefined\"}],[\"$\",\"link\",\"2\",{\"rel\":\"stylesheet\",\"href\":\"/_next/static/css/e847b1517a7a3970.css\",\"precedence\":\"next\",\"crossOrigin\":\"$undefined\",\"nonce\":\"$undefined\"}]],[\"$\",\"html\",null,{\"lang\":\"ko\",\"className\":\"__variable_fde3a9\",\"children\":[\"$\",\"body\",null,{\"children\":[\"$\",\"$L2\",null,{\"authEnabled\":false,\"children\":[\"$\",\"$L3\",null,{\"nav\":[\"$\",\"$L4\",null,{\"authEnabled\":false}],\"bar\":[\"$\",\"$L5\",null,{\"authEnabled\":false}],\"next\":[\"$\",\"$L6\",null,{}],\"children\":[\"$\",\"$L7\",null,{\"parallelRouterKey\":\"children\",\"error\":\"$undefined\",\"errorStyles\":\"$undefined\",\"errorScripts\":\"$undefined\",\"template\":[\"$\",\"$L8\",null,{}],\"templateStyles\":\"$undefined\",\"templateScripts\":\"$undefined\",\"notFound\":[[\"$\",\"section\",null,{\"className\":\"not-found-screen_screen__PId9h\",\"children\":[[\"$\",\"h1\",null,{\"className\":\"not-found-screen_title__K3eRP\",\"children\":\"요청한 화면을 찾을 수 없다\"}],[\"$\",\"p\",null,{\"children\":\"주소가 바뀌었거나 없는 화면이다. 이동 막대에서 화면을 선택하거나 의사결정 요약으로 이동한다.\"}],[\"$\",\"p\",null,{\"children\":\"프로젝트, 계정, 조직 설정 화면은 로그인 기능을 설정한 배포에서만 사용할 수 있다. 조회 화면은 로그인 없이 사용할 수 있다.\"}],[\"$\",\"p\",null,{\"children\":[\"$\",\"$L9\",null,{\"href\":\"/\",\"className\":\"not-found-screen_home__87R_V\",\"children\":\"의사결정 요약으로 이동\"}]}]]}],[[\"$\",\"link\",\"0\",{\"rel\":\"stylesheet\",\"href\":\"/_next/static/css/80b0af1d7d752de6.css\",\"precedence\":\"next\",\"crossOrigin\":\"$undefined\",\"nonce\":\"$undefined\"}]]],\"forbidden\":\"$undefined\",\"unauthorized\":\"$undefined\"}]}]}]}]}]]}],{\"children\":[[\"$\",\"$1\",\"c\",{\"children\":[null,[\"$\",\"$L7\",null,{\"parallelRouterKey\":\"children\",\"error\":\"$undefined\",\"errorStyles\":\"$undefined\",\"errorScripts\":\"$undefined\",\"template\":[\"$\",\"$L8\",null,{}],\"templateStyles\":\"$undefined\",\"templateScripts\":\"$undefined\",\"notFound\":\"$undefined\",\"forbidden\":\"$undefined\",\"unauthorized\":\"$undefined\"}]]}],{\"children\":[[\"$\",\"$1\",\"c\",{\"children\":[[\"$\",\"section\",null,{\"className\":\"not-found-screen_screen__PId9h\",\"children\":[[\"$\",\"h1\",null,{\"className\":\"not-found-screen_title__K3eRP\",\"children\":\"요청한 화면을 찾을 수 없다\"}],[\"$\",\"p\",null,{\"children\":\"주소가 바뀌었거나 없는 화면이다. 이동 막대에서 화면을 선택하거나 의사결정 요약으로 이동한다.\"}],[\"$\",\"p\",null,{\"children\":\"프로젝트, 계정, 조직 설정 화면은 로그인 기능을 설정한 배포에서만 사용할 수 있다. 조회 화면은 로그인 없이 사용할 수 있다.\"}],[\"$\",\"p\",null,{\"children\":[\"$\",\"$L9\",null,{\"href\":\"/\",\"className\":\"not-found-screen_home__87R_V\",\"children\":\"의사결정 요약으로 이동\"}]}]]}],[[\"$\",\"link\",\"0\",{\"rel\":\"stylesheet\",\"href\":\"/_next/static/css/80b0af1d7d752de6.css\",\"precedence\":\"next\",\"crossOrigin\":\"$undefined\",\"nonce\":\"$undefined\"}]],[\"$\",\"$La\",null,{\"children\":[\"$\",\"$b\",null,{\"name\":\"Next.MetadataOutlet\",\"children\":\"$@c\"}]}]]}],{},null,false,null]},null,false,\"$d\"]},null,false,null],[\"$\",\"$1\",\"h\",{\"children\":[[\"$\",\"meta\",null,{\"name\":\"robots\",\"content\":\"noindex\"}],[\"$\",\"$Le\",null,{\"children\":\"$Lf\"}],[\"$\",\"div\",null,{\"hidden\":true,\"children\":[\"$\",\"$L10\",null,{\"children\":[\"$\",\"$b\",null,{\"name\":\"Next.Metadata\",\"children\":\"$L11\"}]}]}],null]}],false]],\"m\":\"$undefined\",\"G\":[\"$12\",[]],\"S\":true,\"h\":null,\"r\":\"$undefined\",\"s\":\"$undefined\",\"a\":\"$undefined\",\"l\":\"$undefined\",\"p\":\"$undefined\",\"d\":\"$undefined\",\"b\":\"p6a6WXbbvp7sroT86bygP\"}\nd:C\nf:[[\"$\",\"meta\",\"0\",{\"charSet\":\"utf-8\"}],[\"$\",\"meta\",\"1\",{\"name\":\"viewport\",\"content\":\"width=device-width, initial-scale=1\"}]]\n13:I[5621,[],\"IconMark\"]\nc:null\n11:[[\"$\",\"title\",\"0\",{\"children\":\"AI 비용 의사결정 대시보드\"}],[\"$\",\"meta\",\"1\",{\"name\":\"description\",\"content\":\"업무별 조건을 충족하는 AI 배포 방식을 비교하고, 비용 근거를 확인한다.\"}],[\"$\",\"link\",\"2\",{\"rel\":\"icon\",\"href\":\"/icon.svg?b029c6fa81b46cee\",\"type\":\"image/svg+xml\",\"sizes\":\"any\"}],[\"$\",\"$L13\",\"3\",{}]]\n"])</script></body></html>
  46  | }
  47  | async function ready(page: Page, screen: string, query = '') {
  48  |   await page.goto(`${root}/${screen}${query}`)
  49  |   await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  50  |   await expect(page.getByRole('status').filter({ hasText: '서버 고정 참조 확인 중' })).toHaveCount(
  51  |     0,
  52  |   )
  53  |   await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible()
  54  | }
  55  | async function evidence(
  56  |   page: Page,
  57  |   request: APIRequestContext,
  58  |   name: string,
  59  |   details: unknown = null,
  60  | ) {
  61  |   await mkdir(output, { recursive: true })
  62  |   const s = await stats(request)
  63  |   await page.screenshot({ path: `${output}/${name}.png`, fullPage: true })
  64  |   await writeFile(
  65  |     `${output}/${name}.json`,
  66  |     JSON.stringify(
  67  |       {
  68  |         baseline: '999283eca01c348a1128c31aa399008a3f7a1b0b',
  69  |         mode: 'synthetic',
  70  |         url: page.url(),
  71  |         viewport: page.viewportSize(),
  72  |         body: await page.locator('body').innerText(),
  73  |         controls: await page
  74  |           .locator('button,input,select,textarea,a[aria-current]')
  75  |           .evaluateAll((elements) =>
  76  |             elements.map((el) => ({
  77  |               tag: el.tagName,
  78  |               text: el.textContent,
  79  |               label: el.getAttribute('aria-label'),
  80  |               expanded: el.getAttribute('aria-expanded'),
  81  |               disabled: el.hasAttribute('disabled'),
  82  |               value:
  83  |                 el instanceof HTMLInputElement ||
  84  |                 el instanceof HTMLSelectElement ||
  85  |                 el instanceof HTMLTextAreaElement
  86  |                   ? el.value
  87  |                   : null,
  88  |             })),
  89  |           ),
  90  |         counts: s.counts,
  91  |         journal: s.journal,
  92  |         dataDirectory: s.dataDirectory,
  93  |         details,
  94  |       },
  95  |       null,
  96  |       2,
  97  |     ),
  98  |   )
  99  | }
  100 | async function fact(page: Page, id: string, name: string, pass: boolean, details: unknown) {
  101 |   await mkdir(output, { recursive: true })
  102 |   await writeFile(
  103 |     `${output}/${name}-assertion.json`,
  104 |     JSON.stringify({ id, pass, details, url: page.url() }, null, 2),
  105 |   )
  106 |   expect.soft(pass, `${id}: ${name}`).toBe(true)
  107 | }
  108 | test.afterEach(async ({ request }) => {
  109 |   await control(request, {
  110 |     role: 'admin',
  111 |     memberStatus: 'active',
  112 |     permissions: { read: 'allowed', process: 'allowed', internal_report: 'allowed' },
  113 |     failure: false,
  114 |   })
  115 | })
  116 | 
  117 | test('V6 U01: 11 실제 화면을 다섯 viewport로 읽고 본문 넘침을 계측한다', async ({
  118 |   page,
  119 |   request,
  120 | }) => {
  121 |   test.setTimeout(600000)
  122 |   const rows = []
  123 |   for (const width of [320, 390, 768, 1440, 1920]) {
  124 |     await page.setViewportSize({ width, height: 900 })
  125 |     for (const screen of screens) {
  126 |       await ready(page, screen)
  127 |       const dimensions = await page.evaluate(() => ({
  128 |         width: innerWidth,
  129 |         body: document.body.scrollWidth,
  130 |         document: document.documentElement.scrollWidth,
  131 |       }))
  132 |       rows.push({ screen, ...dimensions })
  133 |       await fact(
  134 |         page,
  135 |         'U01',
  136 |         `layout-${width}-${screen}`,
  137 |         dimensions.document <= width && dimensions.body <= width,
  138 |         dimensions,
  139 |       )
  140 |       await evidence(page, request, `layout-${width}-${screen}`, dimensions)
  141 |     }
  142 |   }
  143 |   await writeFile(`${output}/layout-matrix.json`, JSON.stringify(rows, null, 2))
  144 | })
  145 | 
```