# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: enterprise-ui-server\server.spec.ts >> Economic1 동일 명령 replay·process 회수403·복원 후 고정 동일 결과
- Location: test\e2e\enterprise-ui-server\server.spec.ts:252:5

# Error details

```
Error: expect(locator).toBeEnabled() failed

Locator: getByRole('button', { name: '서버 TC 미리보기', exact: true })
Expected: enabled
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeEnabled" getByRole('button', { name: '서버 TC 미리보기', exact: true }) with timeout 5000ms
  - waiting for getByRole('button', { name: '서버 TC 미리보기', exact: true })

```

```yaml
- link "본문으로 이동":
  - /url: "#main-content"
- navigation "전사 의사결정 메뉴":
  - text: AI 비용 의사결정 대시보드
  - link "전사 현황":
    - /url: /enterprise/demo
  - link "업무·안건":
    - /url: /enterprise/demo/services/support
  - link "대안·비용":
    - /url: /enterprise/demo/decision-cases/assist
  - link "자원·계약":
    - /url: /enterprise/demo/resources/shared-eval
  - link "투자·승인":
    - /url: /enterprise/demo/portfolios/q4-review
  - link "실적·근거":
    - /url: /enterprise/demo/services/support/actuals
  - button "메뉴 접기" [expanded]
- banner:
  - heading "합성 서버 검토 공간" [level=1]
  - text: 합성 시연 데이터
  - paragraph: 고정 원장 · 실적 · 현재 권한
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
  - text: 각 검토의 서버 저장 버튼을 이용합니다.
- main:
  - heading "합성 서버 검토 공간" [level=1]
  - strong: 전용 로컬 HTTP·격리 DB
  - text: 기존 typed handler와 현재 DB 권한을 사용하는 합성 시험입니다. 실제 고객 연동·Clerk 로그인·운영 DB 검증은 포함하지 않습니다.
  - link "11개 합성 시연 화면 열기":
    - /url: /enterprise/demo
  - alert: 이 합성 검증 공간은 지정한 전용 localhost 시험 서버에서 실행합니다.
  - button "같은 서버 요청 재시도"
  - region "서버 상태 복구":
    - alert:
      - region "자료 처리를 완료하지 못했습니다":
        - heading "자료 처리를 완료하지 못했습니다" [level=2]
        - paragraph: 요청 처리에 실패했습니다. 입력을 보존했습니다. 현재 조회와 같은 요청 재시도를 구분해 사용해 주세요.
    - button "현재 권한으로 기록 다시 확인"
    - button "같은 요청 재시도 · 입력 유지"
  - tablist "서버 검토":
    - tab "TC 고정" [selected]
    - tab "실적·경제성"
  - tabpanel "TC 고정"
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
  1   | import { test, expect, type APIRequestContext, type Page } from '@playwright/test'
  2   | import { randomUUID } from 'node:crypto'
  3   | import { readFile, mkdir, writeFile } from 'node:fs/promises'
  4   | const headers = { Authorization: 'Bearer synthetic-session' },
  5   |   syntheticOrigin = `http://127.0.0.1:${process.env.ENTERPRISE_UI_SERVER_PORT ?? '3188'}`,
  6   |   root = '/enterprise/synthetic-server',
  7   |   org = '00000000-0000-4000-8000-000000000201',
  8   |   base = `/api/organizations/${org}/enterprise`
  9   | const control = async (request: APIRequestContext, body: unknown) => {
  10  |   const r = await request.post('/__ui-fixture/control', { headers, data: body })
> 11  |   expect(r.status(), await r.text()).toBe(200)
      |                                      ^ Error: <!DOCTYPE html><html lang="ko" class="__variable_fde3a9"><head><meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><link rel="stylesheet" href="/_next/static/css/549c009f510480a0.css" data-precedence="next"/><link rel="stylesheet" href="/_next/static/css/7af143a1cc9f7ab0.css" data-precedence="next"/><link rel="stylesheet" href="/_next/static/css/e847b1517a7a3970.css" data-precedence="next"/><link rel="stylesheet" href="/_next/static/css/80b0af1d7d752de6.css" data-precedence="next"/><link rel="preload" as="script" fetchPriority="low" href="/_next/static/chunks/webpack-c81d9bc11d18cf99.js"/><script src="/_next/static/chunks/2ac1d58c-ef53281264afd5f9.js" async=""></script><script src="/_next/static/chunks/7613-73a88824039f39b7.js" async=""></script><script src="/_next/static/chunks/main-app-e6aaeec99c60cb3b.js" async=""></script><script src="/_next/static/chunks/7940-056e864870a9c902.js" async=""></script><script src="/_next/static/chunks/2518-2f0d7cc2d46f2c35.js" async=""></script><script src="/_next/static/chunks/5108-a00beee377c3a563.js" async=""></script><script src="/_next/static/chunks/5471-da437ea97f402ade.js" async=""></script><script src="/_next/static/chunks/7501-28f1121422ee1de0.js" async=""></script><script src="/_next/static/chunks/4781-ba8b6b3144f1f784.js" async=""></script><script src="/_next/static/chunks/9545-fd90dcafbb32589a.js" async=""></script><script src="/_next/static/chunks/9329-3e79cf495094e34c.js" async=""></script><script src="/_next/static/chunks/9894-32ee516eccccc436.js" async=""></script><script src="/_next/static/chunks/6168-d135792b531ba294.js" async=""></script><script src="/_next/static/chunks/app/layout-ba60bfd68681de0d.js" async=""></script><script src="/_next/static/chunks/app/not-found-3a681fdead753428.js" async=""></script><meta name="robots" content="noindex"/><title>AI 비용 의사결정 대시보드</title><meta name="description" content="업무별 조건을 충족하는 AI 배포 방식을 비교하고, 비용 근거를 확인한다."/><link rel="icon" href="/icon.svg?b029c6fa81b46cee" type="image/svg+xml" sizes="any"/><script src="/_next/static/chunks/polyfills-42372ed130431b0a.js" noModule=""></script></head><body><div hidden=""><!--$--><!--/$--></div><!--$!--><template data-dgst="BAILOUT_TO_CLIENT_SIDE_RENDERING"></template><!--/$--><div class="app-shell_shell__RFxxb"><a href="#main-content" class="app-shell_skipLink__qEfOD">본문으로 이동</a><div class="app-shell_navColumn__EEZ_Q"><div class="app-shell_nav__3TftR"><nav aria-label="화면" class="nav-rail_rail__yMBOB"><span class="nav-rail_brand__GaGzz">AI 비용 의사결정 대시보드</span><div class="nav-rail_flow__Izh5t" data-testid="nav-flow"><ul class="nav-rail_route__KzXCR" aria-label="검토 흐름"><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/"><span class="nav-rail_marker__U7KyV" aria-hidden="true">1</span><span class="nav-rail_stationName__6oCrp">검토 홈</span></a></li><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/workloads"><span class="nav-rail_marker__U7KyV" aria-hidden="true">2</span><span class="nav-rail_stationName__6oCrp">업무·조건</span></a></li><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/models"><span class="nav-rail_marker__U7KyV" aria-hidden="true">3</span><span class="nav-rail_stationName__6oCrp">대안 비교</span></a></li><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/mix"><span class="nav-rail_marker__U7KyV" aria-hidden="true">4</span><span class="nav-rail_stationName__6oCrp">비용·개선</span></a></li><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/report/brief"><span class="nav-rail_marker__U7KyV" aria-hidden="true">5</span><span class="nav-rail_stationName__6oCrp">검토·승인</span></a></li><li class="nav-rail_stop__ez_Ai" data-state="next"><a class="nav-rail_station__vvYf_" data-state="next" href="/projects"><span class="nav-rail_marker__U7KyV" aria-hidden="true">6</span><span class="nav-rail_stationName__6oCrp">실적·변경</span></a></li></ul></div><details class="nav-rail_detailLinks__2kBVv"><summary>분석 도구</summary><ul class="nav-rail_list__ehmRo" aria-label="분석 도구"><li><a class="nav-rail_link__IN0LA" href="/crossover">전환 지점</a></li><li><a class="nav-rail_link__IN0LA" href="/hardware">GPU 하드웨어 비교</a></li><li><a class="nav-rail_link__IN0LA" href="/experiments">비용 절감 실험</a></li><li><a class="nav-rail_link__IN0LA" href="/catalog">모델·가격 목록</a></li><li><a class="nav-rail_link__IN0LA" href="/report">검토 보고서</a></li></ul></details><div role="group" aria-label="전사 검토 시연" class="nav-rail_management__JuGj2"><span class="nav-rail_groupTitle__3SIA_">전사 검토 시연</span><a class="nav-rail_link__IN0LA" href="/enterprise/demo">전사 투자·예산 시연</a></div><div class="nav-rail_management__JuGj2"><ul class="nav-rail_list__ehmRo"><li><a class="nav-rail_link__IN0LA" href="/privacy">개인정보 처리 안내</a></li></ul></div></nav></div></div><div class="app-shell_column__yFWte"><header aria-label="시나리오 정보" class="context-bar_bar__9qAyL"><p class="context-bar_placeholder__8YQhO" data-testid="context-basis">시나리오를 불러오는 중이다.</p><div class="context-bar_trail__73wL8" data-testid="context-trail"></div></header><main id="main-content" tabindex="-1" class="app-shell_main___gaj9"><section class="not-found-screen_screen__PId9h"><h1 class="not-found-screen_title__K3eRP">요청한 화면을 찾을 수 없다</h1><p>주소가 바뀌었거나 없는 화면이다. 이동 막대에서 화면을 선택하거나 의사결정 요약으로 이동한다.</p><p>프로젝트, 계정, 조직 설정 화면은 로그인 기능을 설정한 배포에서만 사용할 수 있다. 조회 화면은 로그인 없이 사용할 수 있다.</p><p><a class="not-found-screen_home__87R_V" href="/">의사결정 요약으로 이동</a></p></section><!--$--><!--/$--></main></div></div><script src="/_next/static/chunks/webpack-c81d9bc11d18cf99.js" id="_R_" async=""></script><script>(self.__next_f=self.__next_f||[]).push([0])</script><script>self.__next_f.push([1,"1:\"$Sreact.fragment\"\n2:I[28943,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"2518\",\"static/chunks/2518-2f0d7cc2d46f2c35.js\",\"5108\",\"static/chunks/5108-a00beee377c3a563.js\",\"5471\",\"static/chunks/5471-da437ea97f402ade.js\",\"7501\",\"static/chunks/7501-28f1121422ee1de0.js\",\"4781\",\"static/chunks/4781-ba8b6b3144f1f784.js\",\"9545\",\"static/chunks/9545-fd90dcafbb32589a.js\",\"9329\",\"static/chunks/9329-3e79cf495094e34c.js\",\"9894\",\"static/chunks/9894-32ee516eccccc436.js\",\"6168\",\"static/chunks/6168-d135792b531ba294.js\",\"7177\",\"static/chunks/app/layout-ba60bfd68681de0d.js\"],\"ScenarioStoreClient\"]\n3:I[1125,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"2518\",\"static/chunks/2518-2f0d7cc2d46f2c35.js\",\"5108\",\"static/chunks/5108-a00beee377c3a563.js\",\"5471\",\"static/chunks/5471-da437ea97f402ade.js\",\"7501\",\"static/chunks/7501-28f1121422ee1de0.js\",\"4781\",\"static/chunks/4781-ba8b6b3144f1f784.js\",\"9545\",\"static/chunks/9545-fd90dcafbb32589a.js\",\"9329\",\"static/chunks/9329-3e79cf495094e34c.js\",\"9894\",\"static/chunks/9894-32ee516eccccc436.js\",\"6168\",\"static/chunks/6168-d135792b531ba294.js\",\"7177\",\"static/chunks/app/layout-ba60bfd68681de0d.js\"],\"RouteShellClient\"]\n4:I[7671,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"2518\",\"static/chunks/2518-2f0d7cc2d46f2c35.js\",\"5108\",\"static/chunks/5108-a00beee377c3a563.js\",\"5471\",\"static/chunks/5471-da437ea97f402ade.js\",\"7501\",\"static/chunks/7501-28f1121422ee1de0.js\",\"4781\",\"static/chunks/4781-ba8b6b3144f1f784.js\",\"9545\",\"static/chunks/9545-fd90dcafbb32589a.js\",\"9329\",\"static/chunks/9329-3e79cf495094e34c.js\",\"9894\",\"static/chunks/9894-32ee516eccccc436.js\",\"6168\",\"static/chunks/6168-d135792b531ba294.js\",\"7177\",\"static/chunks/app/layout-ba60bfd68681de0d.js\"],\"NavRailClient\"]\n5:I[7671,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"2518\",\"static/chunks/2518-2f0d7cc2d46f2c35.js\",\"5108\",\"static/chunks/5108-a00beee377c3a563.js\",\"5471\",\"static/chunks/5471-da437ea97f402ade.js\",\"7501\",\"static/chunks/7501-28f1121422ee1de0.js\",\"4781\",\"static/chunks/4781-ba8b6b3144f1f784.js\",\"9545\",\"static/chunks/9545-fd90dcafbb32589a.js\",\"9329\",\"static/chunks/9329-3e79cf495094e34c.js\",\"9894\",\"static/chunks/9894-32ee516eccccc436.js\",\"6168\",\"static/chunks/6168-d135792b531ba294.js\",\"7177\",\"static/chunks/app/layout-ba60bfd68681de0d.js\"],\"ContextBarClient\"]\n6:I[7671,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"2518\",\"static/chunks/2518-2f0d7cc2d46f2c35.js\",\"5108\",\"static/chunks/5108-a00beee377c3a563.js\",\"5471\",\"static/chunks/5471-da437ea97f402ade.js\",\"7501\",\"static/chunks/7501-28f1121422ee1de0.js\",\"4781\",\"static/chunks/4781-ba8b6b3144f1f784.js\",\"9545\",\"static/chunks/9545-fd90dcafbb32589a.js\",\"9329\",\"static/chunks/9329-3e79cf495094e34c.js\",\"9894\",\"static/chunks/9894-32ee516eccccc436.js\",\"6168\",\"static/chunks/6168-d135792b531ba294.js\",\"7177\",\"static/chunks/app/layout-ba60bfd68681de0d.js\"],\"NextStepClient\"]\n7:I[15681,[],\"\"]\n8:I[53749,[],\"\"]\n9:I[87940,[\"7940\",\"static/chunks/7940-056e864870a9c902.js\",\"4345\",\"static/chunks/app/not-found-3a681fdead753428.js\"],\"\"]\na:I[36916,[],\"OutletBoundary\"]\nb:\"$Sreact.suspense\"\ne:I[36916,[],\"ViewportBoundary\"]\n10:I[36916,[],\"MetadataBoundary\"]\n12:I[61619,[],\"default\",1]\n:HL[\"/_next/static/css/549c009f510480a0.css\",\"style\"]\n:HL[\"/_next/static/css/7af143a1cc9f7ab0.css\",\"style\"]\n:HL[\"/_next/static/css/e847b1517a7a3970.css\",\"style\"]\n:HL[\"/_next/static/css/80b0af1d7d752de6.css\",\"style\"]\nd:X\n0:{\"P\":null,\"c\":[\"\",\"_not-found\"],\"q\":\"\",\"i\":false,\"f\":[[[\"\",{\"children\":[\"_not-found\",{\"children\":[\"__PAGE__\",{},\"$undefined\",\"$undefined\",4608]},\"$undefined\",\"$undefined\",4608]},\"$undefined\",\"$undefined\",4624],[[\"$\",\"$1\",\"c\",{\"children\":[[[\"$\",\"link\",\"0\",{\"rel\":\"stylesheet\",\"href\":\"/_next/static/css/549c009f510480a0.css\",\"precedence\":\"next\",\"crossOrigin\":\"$undefined\",\"nonce\":\"$undefined\"}],[\"$\",\"link\",\"1\",{\"rel\":\"stylesheet\",\"href\":\"/_next/static/css/7af143a1cc9f7ab0.css\",\"precedence\":\"next\",\"crossOrigin\":\"$undefined\",\"nonce\":\"$undefined\"}],[\"$\",\"link\",\"2\",{\"rel\":\"stylesheet\",\"href\":\"/_next/static/css/e847b1517a7a3970.css\",\"precedence\":\"next\",\"crossOrigin\":\"$undefined\",\"nonce\":\"$undefined\"}]],[\"$\",\"html\",null,{\"lang\":\"ko\",\"className\":\"__variable_fde3a9\",\"children\":[\"$\",\"body\",null,{\"children\":[\"$\",\"$L2\",null,{\"authEnabled\":false,\"children\":[\"$\",\"$L3\",null,{\"nav\":[\"$\",\"$L4\",null,{\"authEnabled\":false}],\"bar\":[\"$\",\"$L5\",null,{\"authEnabled\":false}],\"next\":[\"$\",\"$L6\",null,{}],\"children\":[\"$\",\"$L7\",null,{\"parallelRouterKey\":\"children\",\"error\":\"$undefined\",\"errorStyles\":\"$undefined\",\"errorScripts\":\"$undefined\",\"template\":[\"$\",\"$L8\",null,{}],\"templateStyles\":\"$undefined\",\"templateScripts\":\"$undefined\",\"notFound\":[[\"$\",\"section\",null,{\"className\":\"not-found-screen_screen__PId9h\",\"children\":[[\"$\",\"h1\",null,{\"className\":\"not-found-screen_title__K3eRP\",\"children\":\"요청한 화면을 찾을 수 없다\"}],[\"$\",\"p\",null,{\"children\":\"주소가 바뀌었거나 없는 화면이다. 이동 막대에서 화면을 선택하거나 의사결정 요약으로 이동한다.\"}],[\"$\",\"p\",null,{\"children\":\"프로젝트, 계정, 조직 설정 화면은 로그인 기능을 설정한 배포에서만 사용할 수 있다. 조회 화면은 로그인 없이 사용할 수 있다.\"}],[\"$\",\"p\",null,{\"children\":[\"$\",\"$L9\",null,{\"href\":\"/\",\"className\":\"not-found-screen_home__87R_V\",\"children\":\"의사결정 요약으로 이동\"}]}]]}],[[\"$\",\"link\",\"0\",{\"rel\":\"stylesheet\",\"href\":\"/_next/static/css/80b0af1d7d752de6.css\",\"precedence\":\"next\",\"crossOrigin\":\"$undefined\",\"nonce\":\"$undefined\"}]]],\"forbidden\":\"$undefined\",\"unauthorized\":\"$undefined\"}]}]}]}]}]]}],{\"children\":[[\"$\",\"$1\",\"c\",{\"children\":[null,[\"$\",\"$L7\",null,{\"parallelRouterKey\":\"children\",\"error\":\"$undefined\",\"errorStyles\":\"$undefined\",\"errorScripts\":\"$undefined\",\"template\":[\"$\",\"$L8\",null,{}],\"templateStyles\":\"$undefined\",\"templateScripts\":\"$undefined\",\"notFound\":\"$undefined\",\"forbidden\":\"$undefined\",\"unauthorized\":\"$undefined\"}]]}],{\"children\":[[\"$\",\"$1\",\"c\",{\"children\":[[\"$\",\"section\",null,{\"className\":\"not-found-screen_screen__PId9h\",\"children\":[[\"$\",\"h1\",null,{\"className\":\"not-found-screen_title__K3eRP\",\"children\":\"요청한 화면을 찾을 수 없다\"}],[\"$\",\"p\",null,{\"children\":\"주소가 바뀌었거나 없는 화면이다. 이동 막대에서 화면을 선택하거나 의사결정 요약으로 이동한다.\"}],[\"$\",\"p\",null,{\"children\":\"프로젝트, 계정, 조직 설정 화면은 로그인 기능을 설정한 배포에서만 사용할 수 있다. 조회 화면은 로그인 없이 사용할 수 있다.\"}],[\"$\",\"p\",null,{\"children\":[\"$\",\"$L9\",null,{\"href\":\"/\",\"className\":\"not-found-screen_home__87R_V\",\"children\":\"의사결정 요약으로 이동\"}]}]]}],[[\"$\",\"link\",\"0\",{\"rel\":\"stylesheet\",\"href\":\"/_next/static/css/80b0af1d7d752de6.css\",\"precedence\":\"next\",\"crossOrigin\":\"$undefined\",\"nonce\":\"$undefined\"}]],[\"$\",\"$La\",null,{\"children\":[\"$\",\"$b\",null,{\"name\":\"Next.MetadataOutlet\",\"children\":\"$@c\"}]}]]}],{},null,false,null]},null,false,\"$d\"]},null,false,null],[\"$\",\"$1\",\"h\",{\"children\":[[\"$\",\"meta\",null,{\"name\":\"robots\",\"content\":\"noindex\"}],[\"$\",\"$Le\",null,{\"children\":\"$Lf\"}],[\"$\",\"div\",null,{\"hidden\":true,\"children\":[\"$\",\"$L10\",null,{\"children\":[\"$\",\"$b\",null,{\"name\":\"Next.Metadata\",\"children\":\"$L11\"}]}]}],null]}],false]],\"m\":\"$undefined\",\"G\":[\"$12\",[]],\"S\":true,\"h\":null,\"r\":\"$undefined\",\"s\":\"$undefined\",\"a\":\"$undefined\",\"l\":\"$undefined\",\"p\":\"$undefined\",\"d\":\"$undefined\",\"b\":\"p6a6WXbbvp7sroT86bygP\"}\nd:C\nf:[[\"$\",\"meta\",\"0\",{\"charSet\":\"utf-8\"}],[\"$\",\"meta\",\"1\",{\"name\":\"viewport\",\"content\":\"width=device-width, initial-scale=1\"}]]\n13:I[5621,[],\"IconMark\"]\nc:null\n11:[[\"$\",\"title\",\"0\",{\"children\":\"AI 비용 의사결정 대시보드\"}],[\"$\",\"meta\",\"1\",{\"name\":\"description\",\"content\":\"업무별 조건을 충족하는 AI 배포 방식을 비교하고, 비용 근거를 확인한다.\"}],[\"$\",\"link\",\"2\",{\"rel\":\"icon\",\"href\":\"/icon.svg?b029c6fa81b46cee\",\"type\":\"image/svg+xml\",\"sizes\":\"any\"}],[\"$\",\"$L13\",\"3\",{}]]\n"])</script></body></html>
  12  | }
  13  | const stats = async (request: APIRequestContext) => {
  14  |   const r = await request.get('/__ui-fixture/stats', { headers })
  15  |   expect(r.status()).toBe(200)
  16  |   return r.json()
  17  | }
  18  | async function evidence(page: Page, request: APIRequestContext, name: string) {
  19  |   await mkdir('output/enterprise-ui-server/evidence', { recursive: true })
  20  |   await page.screenshot({
  21  |     path: `output/enterprise-ui-server/evidence/${name}.png`,
  22  |     fullPage: true,
  23  |   })
  24  |   await writeFile(
  25  |     `output/enterprise-ui-server/evidence/${name}.json`,
  26  |     JSON.stringify(await stats(request), null, 2),
  27  |   )
  28  | }
  29  | async function ready(page: Page, url = root) {
  30  |   await page.goto(url)
  31  |   await expect(page.getByRole('button', { name: '서버 TC 미리보기', exact: true })).toBeEnabled()
  32  | }
  33  | async function upload(page: Page, request: APIRequestContext, name: string, status = 'accepted') {
  34  |   const s = await stats(request),
  35  |     rows = JSON.parse(s.bootstrap.measurement.sourceText)
  36  |   name += '-' + randomUUID()
  37  |   const cohortField = page.getByLabel('실적 코호트 ID')
  38  |   if (await cohortField.isEnabled()) await cohortField.fill('ui-cohort-' + randomUUID())
  39  |   rows[0].sourceRecordKey = name
  40  |   rows[0].outcomeId = name
  41  |   rows[0].status = status
  42  |   await page.getByLabel('합성 실적 파일').setInputFiles({
  43  |     name: name + '.json',
  44  |     mimeType: 'application/json',
  45  |     buffer: Buffer.from(JSON.stringify(rows)),
  46  |   })
  47  |   await expect(page.getByText('선택 파일: ' + name + '.json', { exact: false })).toBeVisible()
  48  | }
  49  | async function previewValidate(page: Page) {
  50  |   await page.getByRole('button', { name: '서버 실적 미리보기 저장', exact: true }).click()
  51  |   await expect(page.getByRole('button', { name: '서버 실적 검증', exact: true })).toBeEnabled()
  52  |   await page.getByRole('button', { name: '서버 실적 검증', exact: true }).click()
  53  |   await expect(page.getByRole('button', { name: '서버 실적 확정 확인', exact: true })).toBeEnabled()
  54  | }
  55  | async function confirm(page: Page) {
  56  |   await page.getByRole('button', { name: '서버 실적 확정 확인', exact: true }).click()
  57  |   await page.getByRole('button', { name: '실적 확정 저장', exact: true }).click()
  58  |   await expect(page.getByRole('region', { name: '서버 확정 실적', exact: true })).toBeVisible()
  59  | }
  60  | test.describe.configure({ mode: 'default' })
  61  | test.afterEach(async ({ request }) => {
  62  |   await control(request, {
  63  |     role: 'admin',
  64  |     memberStatus: 'active',
  65  |     permissions: { read: 'allowed', process: 'allowed', internal_report: 'allowed' },
  66  |     failure: false,
  67  |     auditFailure: false,
  68  |   })
  69  | })
  70  | test('TC 실제 HTTP·DB 저장·취소·반복 클릭·재방문·CSV와 화면 고정 지문', async ({
  71  |   page,
  72  |   request,
  73  | }) => {
  74  |   await page.setViewportSize({ width: 390, height: 844 })
  75  |   await ready(page)
  76  |   const before = (await stats(request)).counts
  77  |   await page.getByLabel('TC 검토 이름').fill('UI-TCA-fixed')
  78  |   await page.getByRole('button', { name: '서버 TC 미리보기', exact: true }).click()
  79  |   await expect(page.getByRole('button', { name: '서버 TC 고정 저장', exact: true })).toBeEnabled()
  80  |   expect((await stats(request)).counts).toEqual(before)
  81  |   await page.getByRole('button', { name: '서버 TC 고정 저장', exact: true }).click()
  82  |   await page.keyboard.press('Escape')
  83  |   await expect(page.getByRole('dialog')).not.toBeVisible()
  84  |   expect((await stats(request)).counts).toEqual(before)
  85  |   await page.getByRole('button', { name: '서버 TC 고정 저장', exact: true }).click()
  86  |   await page
  87  |     .getByRole('button', { name: '고정 저장 확인', exact: true })
  88  |     .evaluate((button: HTMLButtonElement) => {
  89  |       button.click()
  90  |       button.click()
  91  |     })
  92  |   await expect(page.getByRole('region', { name: '서버 고정 TC 결과' })).toContainText(
  93  |     'UI-TCA-fixed',
  94  |   )
  95  |   expect((await stats(request)).counts.tca).toBe(before.tca + 1)
  96  |   const fingerprint = await page.getByTestId('tca-fingerprint').innerText(),
  97  |     url = page.url(),
  98  |     runId = new URL(url).searchParams.get('tcaRun')!
  99  |   const result = await request.get(`${base}/tca-evaluations/${runId}?dataMode=demo`, { headers }),
  100 |     document = (await result.json()).document
  101 |   expect(document.fingerprint).toBe(fingerprint)
  102 |   const downloading = page.waitForEvent('download')
  103 |   await page.getByRole('button', { name: '서버 전체 CSV 받기', exact: true }).click()
  104 |   const download = await downloading
  105 |   const csv = await readFile((await download.path())!, 'utf8')
  106 |   expect(csv).toContain(fingerprint)
  107 |   for (const row of document.result.rows) {
  108 |     expect(csv).toContain(row.lineRevisionId)
  109 |     if (row.cost.status === 'calculated') expect(csv).toContain(row.cost.value.amount)
  110 |   }
  111 |   expect(await page.getByLabel('서버 CSV 본문').inputValue()).toBe(csv.replaceAll('\r\n', '\n'))
```