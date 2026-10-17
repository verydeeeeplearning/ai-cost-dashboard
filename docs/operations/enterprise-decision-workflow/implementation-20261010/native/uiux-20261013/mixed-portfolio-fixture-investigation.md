# 혼합 조합 fixture의 422 원인 조사

읽기 조사 결과는 **A: 합성 서버의 최소 dependency 조립 누락**입니다. 실제 Next 구성에는 같은 dependency가 있으므로 이 422를 실제 제품의 ‘공급망 평가 혼합 저장 불가’로 일반화할 근거는 없습니다. 실제 Next에서 혼합 저장을 실행하지 않았으며 혼합 저장 PASS를 주장하지 않습니다.

## 관찰과 예외 경로

기존 mixed-portfolio-probe.json은 portfolioCreate가 HTTP422 / ENGINE_VERSION_UNAVAILABLE를 반환했다고 기록합니다. stack trace는 없지만 다음 소스 경로의 dependency 상태와 throw 조건이 일치합니다.

1. test/support/uiux-next-server.ts:82~89의 deps는 projectFixture.deps·EnterpriseUnitOfWork·권리 reader·capabilities를 합칩니다. supplyChainHydrator를 넣지 않습니다. project-http.ts:59~77의 기본 deps에도 해당 dependency가 없습니다.
2. 같은 fixture는 journey.cases[0]의 고정 공급망 평가를 혼합 후보로 넣어 createEnterpriseInvestmentRoutes(deps).portfolioCreate를 호출합니다(:115~140). journey 자체는 token-supply-chain-demo-journey.ts:120~122에서 RegisteredSupplyChainComparisonHydrator를 조립한 별도 enterpriseDependencies로 평가를 만들었습니다. 같은 DB라는 사실은 두 service dependency 객체가 같다는 뜻이 아닙니다.
3. portfolio 쓰기 검사는 investments.ts:306~312에서 loadPortfolioInputs(...,'portfolio.write')를 호출합니다. 이 action은 purpose=process로 해석됩니다(:467~470). 공급망 평가 분기(:493~506)는 EnterpriseDecisions에 같은 deps를 넘겨 readSupplyChainEvaluationInSnapshot을 호출합니다.
4. decisions.ts:1497~1503은 고정 평가의 engineArtifactHash로 resolver를 만들고 supplyChainHydrator가 있을 때만 hydrator를 전달합니다. 이번 최소 fixture에는 없습니다. requireStoredEvaluationAccess(:357~365)는 과거 안건 허용만 켜고 현재 원천의 process 접근 검사는 유지합니다.
5. ResolveSupplyChainAnalysisJob.sourceAccess:335~342는 hydrator가 없고 canonicalInput에 publicEvidence·observationCosts·capacity·contractCash가 있으면 ENGINE_VERSION_UNAVAILABLE를 던집니다. journey의 등록 공급망 시나리오는 capacity 등 추가 원천을 포함합니다. 이 경로는 engine artifact 값의 실제 불일치(:299)와 같은 오류 코드를 사용하지만, 여기서 고정 engineArtifactHash는 문서 값으로 resolver에 전달됩니다. 예외 이름만으로 엔진 archive가 없다고 판단하면 잘못된 원인 설명이 됩니다.

## 실제 Next의 구성

실제 thin Next handler는 enterprise-composition.ts:662~666에서 createEnterpriseInvestmentRoutes(enterpriseDependencies())를 사용합니다. enterpriseDependencies:199는 RegisteredSupplyChainComparisonHydrator({hasher})를 명시적으로 제공합니다. getServerContainer의 routes/identity를 사용한 뒤 composition이 이 dependency를 덧붙입니다. 따라서 정확히 빠진 조립 위치는 server-container 내부가 아니라 최소 합성 server의 deps입니다.

필요한 기반 port도 실제 DrizzleEnterpriseUnitOfWork에 있습니다. readonly snapshot은 enterprise-unit-of-work.ts:165의 registeredPublicSelections와 :193~200의 facts를 제공하며 write snapshot도 :377,388에서 대응 port를 제공합니다. RegisteredSupplyChainComparisonHydrator는 공개 선택의 현재 상태·고정 hash(:24~40), 등록 시나리오(:78 이후), observationCosts의 facts 및 현재 권리(:109 이후)를 대사합니다. 이를 넣는 것은 검증 우회가 아니라 기존 검증 경로의 조립입니다.

다만 실제 제품에서 성공을 보장하지는 않습니다. 선택 원천의 현재 process 권리·상태, scenario/fact hash, document fingerprint, 안건 소속, 기간·통화·portfolio 규칙과 고정 엔진 registry의 재현 가능 여부가 모두 남습니다. 해당 조건을 실제 요청으로 검증하지 않았으므로 B는 ‘동일 dependency 부재가 소스에서 발견되지 않음’까지만 판단합니다.

## 조회와 저장의 의미

새 evaluation-options의 readable은 현재 참조를 읽을 수 있다는 뜻이며 portfolio 쓰기·적격·승인·process 권리를 보증하지 않습니다. 같은 canonicalInput의 추가 원천을 읽을 때도 EnterpriseDecisions의 동일 resolver를 사용하므로 hydrator가 없는 최소 deps는 공급망 자료 내용에 따라 읽기에도 부족할 수 있습니다. 세 형식 readonly 계약 시험에 완성된 dependency를 썼다는 결과와 이 최소 서버의 혼합 저장 결과를 구분해야 합니다.

현재 부모의 서로 다른 legacy 안건 네 후보를 사용하는 J01 create→preview→freeze 대체는 해당 legacy 흐름의 증거입니다. 현대 D02/D03/D04 및 세 형식 readonly 증거가 따로 있더라도 이를 혼합 portfolio 저장 PASS로 합치지 않습니다.

이번 조사는 소스·기존 JSON 읽기만 수행했습니다. 서버62304/3201·DB·시험을 실행하거나 수정하지 않았고 보호 엔진·핀·계산 원문·archive·현재 권리 검사도 변경하지 않았습니다. 정확한 혼합 저장 검증을 다시 진행한다면 승인된 fixture 조립 경계에서 기존 hydrator를 사용하고 실패를 그대로 기록해야 하며, 검사 생략이나 engine pin 변경으로 성공을 만드는 방법은 조사 결론에 포함하지 않습니다.
