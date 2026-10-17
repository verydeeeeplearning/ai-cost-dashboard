# UXA-010·048·063 검증 보강 제안

읽기 전용 조사입니다. acceptance.json의 given/when/then과 acceptance-semantic-review-20261014.md,현행 UIX 시험·실제 seed를 대사했습니다. 한국어 문체 스킬의 의미 보존 기준을 적용했습니다. 제품·시험·fixture·runner177 동결을 유지했으며 QA·서버·build·formatter를 실행하지 않았습니다. 019/035/041은 조사하지 않았습니다.

## UXA-010: 같은 목록의 21+·동률·세 형식

원 기준은 21개 이상·createdAt 동률·세 형식 데이터에서 다음 목록을 끝까지 읽어 안정적인 순서·누락/중복 없음·nextCursor=null을 확인하는 것입니다. 세 형식의 모든 동률 조합은 요구하지 않습니다.

`test/support/uiux-next-server.ts:265~354`는 seedUiFinal의 첫 portfolio choice 평가를 읽고 format=ai-cost-dashboard/decision-evaluation을 확인합니다. production tx.evaluations.insert로 같은 문서의 새 ID 24개를 저장합니다. source 평가·대안 링크의 SQL 해시를 before/after 비교하고 같은 caseRevisionId의 정렬 SQL25행,동일 fingerprint/payload hash,createdAt 한 종류를 assert합니다. ReadDecisionEvaluationOptions는20/5를 읽습니다. 따라서 해당 실제 endpoint seed의25행은 단일 legacy 형식입니다. journey의 supply-chain은 별도 case를 제공하며 그것만으로 이 안건 목록의 세 형식이 충족되지 않습니다.

`test/e2e/uiux/integration.spec.ts`의 J02는 bootstrap.syntheticEdge.caseId를 선택해 evaluation-options HTTP200/no-store/actualNext witness와 option20/5,SQL order 및25고유ID,조회 전후 witness를 확인합니다. 현재 HTTP body의 terminal nextCursor를 browser assertion에서 직접 확인하지 않고 seed의 preflight에서 확인합니다.

가장 좁은 보강은 이미 같은 안건의 세 형식을 production 경로로 만드는 `test/integration/http/enterprise/decision-evaluation-options-api.test.ts:213` describe를 재사용하는 새 직접 조합 시험입니다. createSupplyChainPersistenceFixture→complete/freezeSupplyChainPersistenceJob와 EnterpriseDecisions.preview/freeze가 만든 f.old(workflow),frozen(supply-chain),legacy의 문서를 그대로 사용합니다. f.old의 원 createdAt/document/FP를 보존하여 새 ID22개를 production insert로 복제하면 같은 안건에25행,그중workflow23행의 createdAt 동률,세 형식이 함께 있습니다. 모든 형식의 시간을 사후 변조할 필요가 없습니다. 이 방식은 원 verification ‘실제 격리 SQL’을 직접 충족하는 후보입니다.

추가 필드/관찰은 expectedById(id→format/fingerprint/document hash),exactSqlOrder(createdAt desc,id desc),sourceRowsBefore/After(evaluation+alternative links),pageBodies(items/nextCursor)입니다. 실제 route를 limit20으로 호출하고 받은 nextCursor를 다음 요청에 그대로 넘깁니다.20/5,terminal null,두 페이지의ID가SQL전체순서와동일,고유25,format집합3,각ID의원FP/문서형식/안건명/개정,조회 중 SQL쓰기없음·audit/count불변을 확인합니다. 기존 세 형식3행 시험은 그대로 유지합니다.

실제 Next/browser까지 같은 직접 증거를 추가하려면 위 동일안건 fixture 생성 경로를 uiux-next-server에 재사용하여 별도 mixedEdge bootstrap(caseId/caseRevisionId/exactSqlOrder/expectedById/sourceHashes)을 제공해야 합니다. 기존 syntheticEdge는 J03/J04/복구가 사용하므로 대체하지 않습니다. J02 패턴을 새 mixedEdge에 적용하고 각HTTP body를 읽어 terminal null과format집합3을 추가합니다. 이는 SQL직접조합보다 fixture 연결 범위가 크므로 부모가 원 verification에 필요한 범위로 선택해야 합니다. source caseRevision/권리/FP를 서로 다른 journey 문서에 사후 덧씌우는 방식은 제안하지 않습니다.

## UXA-048: 비활성 사유의 키보드·터치 읽기

원 기준은 title/hover 없이 비활성 버튼 주변에서 이유와 필요한 행동을 읽는 것입니다. disabled 버튼은 Tab 대상이 아니므로 focus 가능하게 바꾸거나 Enter로 실행시켜서는 안 됩니다.

대표 기존 fixture는 `/enterprise/synthetic-server/screens/resources`입니다. server-investment-panel의 자원 이름을 비우면 ‘서버 자원 개정 저장’은disabled이고 visible reason ‘이름을 입력하세요.’가 나타납니다. 실제권리나저장문서수정 없이기존입력초안만사용합니다. ScreenAction은span id를aria-describedby로연결합니다.

새 좁은 browser case는 자원 이름textbox→keyboardControl(Tab/ShiftTab)로 주변 활성control사이를 실제이동한 후,disabled버튼은focus를받지않음·reason이화면내visible·완전한문구·disabledbutton의aria-describedby가그span id를가리킴·title이사유의유일근거가아님을확인합니다. 이름 textbox는 실제getByLabel의현행접근가능이름을읽어 exact지정해야하며임의name을가정하지않습니다. 버튼앞뒤focus 순서는 현재DOM으로확인하고특정Tab횟수로억지맞추지않습니다.

390px touch context(hasTouch/isMobile)를실제로생성해같은route와초안을사용합니다. hover없이사유span을scrollIntoView한뒤touch로사유주변/disabled버튼을탭하고버튼이여전히disabled·저장POST가발생하지않음·SQLwitness/count불변·reason boundingBox가viewport안에서읽힘을확인합니다. 이유를숨기지않은스크린샷과focus순서/aria-describedby/visible문구/터치대상box/저장요청0을attachment로남깁니다. 이는기계적접근성·입력방식관찰이며사람이나스크린리더사용성시험완료로확대하지않습니다.

## UXA-063: Main Dark 실제 공통 행동·레이아웃

현행 `test/e2e/uiux/visual.spec.ts` J10은D03/D04/public/Main을390/1536/2560폭으로실측하지만테마loop를명시하지않습니다. Main은/models입니다. 앞S/D02/X01행렬의dark관찰을Main에대신적용하면안됩니다.

최소diff는J10 routes의기존loop안에light/dark를명시하고현재테마와일치하지않을때실제‘다크 모드’/‘라이트 모드’버튼을click하는것입니다. dataset.theme를정확assert하고기존3폭의overflow측정·capture에theme를파일명/attachment필드로추가합니다. 기존D03/D04명칭·합성주의문구는유지합니다.

대표Main /models와Enterprise의공통shell행동은테마전환버튼의실제Tabfocus→Enter전환→focus유지,다시전환을확인합니다. common theme action의boundingBox와root overflow,computed transform/transitionDuration/animationDuration을light/dark에기록합니다. reducedMotion reduce상태의pointerdown에서도transform none을확인하고mouseup후control이정상활성인지확인합니다. 강제색상·CSS/theme주입이나localStorage만바꾸는방법으로실제버튼행동을대체하지않습니다. 신규패키지없음은기존dependency/cleanup기록과변경manifest로대사하며브라우저캡처만으로증명했다고쓰지않습니다.

위3개는검증제안입니다. 부모가coverage종료후원문보존·필요RED/GREEN순서를결정하고직렬실행해야하며,이번보고서는수용상태/원장status를변경하지않습니다.