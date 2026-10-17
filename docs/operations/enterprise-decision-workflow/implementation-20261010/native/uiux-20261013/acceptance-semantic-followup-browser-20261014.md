# 후속 브라우저 근거의 독립 의미 대사

원 acceptance.json의 UXA-019/035/041/048/063/067/068을 실제 시험 assertion과 완료 결과,JSON 첨부 원문 및 대표 screenshot에 대사했습니다. 한국어 문체 기준을 적용했습니다. 지정 보고서 외 편집·원장 변경·QA·서버·formatter·브라우저 실행은 하지 않았습니다. authoritative62/78·16/26·wholeQuality=false를 보존하며 아래 판정은 부모의 별도 재승격 검토용입니다.

## 실행 범위와 소스

전체 UIX e38b117b-bddd-4b18-ae16-8a1758dca417은24PASS/1FAIL/skip0/flaky0/exit1입니다. 실패는 finish-capture 첫 준비의 investment-revision30초 미발견입니다. 같은 소스의 단일 finish-capture 재실행9ff1fd7f-60bb-4cce-abaf-1938c506f724는1PASS/exit0이며 이것으로 원 실행을25PASS나exit0으로 덮지 않습니다.

원 결과는 각각 `output/playwright/<runID>/uiux/results.json`,command 근거는EVID/run-<runID>입니다. 두 source-manifest의177개 files 배열을 직접 비교하여 동일함을 확인했습니다. 첫manifest SHA256은2bd5f4f43479de7e0996b812626793f6c71f3c290d8701cfd47f72e7d3ed2153입니다. 아래 실제 assertion 파일들의 현재 bytes도 기록 hash와 같습니다.

| 파일 | 실행 source SHA256 |
| --- | --- |
| integration.spec.ts | e225635d508ab2496a79bc9f04d7d46ece3d4fd0fbd3d66e33bddd725209225a |
| names.spec.ts | 5eaf91bd2de463ad97c6755a18c2d0af29de08fffb28867b691f7afa7e055048 |
| visual.spec.ts | 7ea1214a330c9c683810882313070b800e969d6c43b0457b4736644c0fffbb80 |
| native-zoom.spec.ts | 48a3dac9035cbb092e6edd14311157577e515bc1c222fb4413b3751ecf7e64c6 |
| finish-capture.spec.ts | a0a2d1f00ba25a6adcf6a6971f173ec738eb13b5ffca3d92f4e6ff1b512f8939 |

## 기준별 판정

| 기준·원 조건 | 판정 | 실제 assertion 및 첨부 대사 |
| --- | --- | --- |
| 019: 후보0개 조합과4개 이상 후보에서4개를 선택해 저장·미리보기·고정하고UUID/JSON수기없이 정확한고정참조를서버검사 | sufficient | integration J01PASS. stored-reference-proof selected4개는 서로다른caseRevisionId/evaluationRunId/alternativeRevisionId/FP를가집니다. persistedChoices4개에각선택참조가동일하게보존되고UI저장·preview·freeze·재조회와sameDatabase가연결됩니다. decisionsBefore/After는3/3으로고정평가를명시선택승인으로오인하지않습니다. 임의ID붙여넣기나원문변조를시험성공으로기록하지않습니다. |
| 035: 선택·비교평가가다를때각근거가해당고정이름·기간·통화로표시되고혼합되지않음 | sufficient | names의UXA035 actual-distinct-fixed-targets PASS. 실제pair는서울검토/싱가포르검토의서로다른고정revision과FP f84c5f…/d9ec33…입니다. source는APIview.portfolioRevisionId,inputManifest,display.name/period,g08period,choices참조를pin과대사합니다. selected/comparison각drawer는자신FP·기간·통화·후보이름/고정참조를확인하고반대FP·caseRevisionId·caseName이없는지검사합니다. JSON evidence2개와actual-fixed-<evaluationId>.png가각대상을연결하며witness불변입니다. 별도100자displayprojectionstress를실제고정이름증거로대체하지않습니다. |
| 041: 서로다른대안2개의근거보기가개별활성화되고같은projectionHash상세사용 | sufficient | integration J07PASS. 실제supply-chainGET200/no-store와안건/개정/FP를target에대사합니다. projection.rows앞2개의고유alternativeRevisionId/name을assert하고각exact이름버튼으로각dialog를엽니다. 개별checks/reasons/constraints/coststatus·원값표시를검사합니다. 두상세의표·상세projection문구는1aab09…로동일하며receiptProjectionHash와도같습니다. d02-projection-detail-proof의details2개와각d02-basis-ID.png,Escape닫기/원버튼focus,쓰기0/witness불변을연결합니다. |
| 048: 키보드/터치사용자가disabled주변에서title/hover없이사유·필요행동읽기 | sufficient | visual UXA048PASS. 실제자원이름빈값으로disabled저장·aria-describedby-span의‘이름을 입력하세요.’를검사합니다. ShiftTab/Tab은활성조회→원천비용추가→조회로이동하며disabled는focus되지않습니다. keyboard사유box가1440x1000안에있고touch390x844,maxTouchPoints1/coarsePointer=true에서실제tap뒤disabled·사유유지·viewport안bbox를검사합니다. disabled-reason-input-proof writes=[]와before/after audit85/decision3/portfolioeval5/evidence10/capture10불변입니다. disabled-reason-touch.png를직접보아버튼옆설명전체가읽힘을확인했습니다. 실제물리기기/인간독해·스크린리더사용성시험은아닙니다. |
| 063: Main/Enterprise공통토큰의Light/Dark기본행동과불필요모션/패키지/레이아웃변화없음 | sufficient | visual J10PASS common-shell-proof24행=4route×2theme×3폭390/1536/2560입니다. Main6행은각theme를실제로전환하며focus/active와reduce transform:none·transition0s·animation0s를기록합니다. rootWidth=요청폭,scrollWidth375/1521/2545로넘침없음입니다. Main dark390capture를직접보아다크shell/모델성능비교/테마controlfocus가보임을확인했습니다. 패키지부재와공통토큰연결은기존motion-and-css/cleanup소스근거와함께해석하며브라우저만으로dependency부재를입증하지않습니다. 원MainDark직접관찰공백은보강됐습니다. |
| 067: 같은 수정 소스의 Next 합성 DB에서 J01-J10을 수행하고, ‘선택/저장/이동/근거/복구가 실제 HTTP와 일치하고 전체 결과를 기록합니다.’ | sufficient | given/when/then/verification에 맞춰 재판정합니다. 동일한 177개 소스의 전체 UIX 실행에서 J01-J10 기능 자체는 직접 완료했습니다. 실제 HTTP 저장·고정 참조, 명시 선택·이동, 개별 근거, 같은 key/body 재확인과 SQL 무중복, 실제 CAS409 최신 비교, 입력 보존이 각각 assertion·첨부와 연결됩니다. 전체 결과24PASS/1FAIL/skip0/flaky0/exit1도 기록했습니다. 실패는 기능 여정의 assertion이 아닌 finish-capture 첫 준비의 investment-revision 30초 미발견이며, 같은 소스·동일 기준의 capture-only 재실행1PASS/exit0은 별도 기록합니다. capture 실패를 지우거나 전체25PASS로 바꾸지 않습니다. 원 then은 전체 결과의 기록이며 한 번의 전체 exit0을 추가 조건으로 요구하지 않습니다. 계획05의 최종 품질 게이트는 별도입니다. |
| 068:320/390/768/1440/1920·확대·테마에서조건별capture/실측,요청폭과실제화면폭일치및잘림/겹침/focus/동작확인 | sufficient | visual matrix30행=S/D02/X01×5폭×2theme에서viewport/root실측·overflow·axeJSON·capture를연결합니다. 공통24행은다른4route의3폭2theme로별도기록합니다. native-zoom-proof는실제chrome.tabs.setZoom/getZoom factor2,beforewidth1424→CSSwidth712,DPR1→2,CSSzoom1을기록해compositorpageScale와구분합니다. 각S/D02/X01의table630폭과light/dark focusoutline3px실측이있습니다. hostile320/390의표touch44/개별근거/키보드focus복귀와names같은접두사100자suffix표시관찰도같은runPASS입니다. capture재실행은6개fullpage와83391279fixtureprovenance를제공하지만원실패를지우지는않습니다. 자동DOM/실측과대표capture검토의범위이며모든픽셀/전체인간a11y평가를주장하지않습니다. |

## 경계와 남은 공백

J03 transport-denial-proof는kind=transport-fault-only,realDatabaseRightsRevoked=false,faults1입니다. 실제Next화면에서403을주입하여후보이름/cursor/참조제거를검증하지만실제SQL권리회수완료증거가아닙니다. SQL권리회귀는별도actual권리시험으로연결해야합니다. 합성fixture의저장·audit실제동작은고객자료·Clerk로그인·운영DB·실제승인·지급·성과검증을뜻하지않습니다.

UXA-067의 원 조건에 따른 직접 공백은 이번 대사에서 발견하지 않았습니다. finish-capture 첫 30초 미발견 원인은 이번 읽기 검토로 성능 문제/flake 중 하나로 확정하지 않으며, 단일 재실행 성공만으로 안정성을 단정하지 않습니다. 최신 부모 종료 보고에 따르면 서버83391279(PID329700)는 DA의 새 D01 컴파일 중 실제6144MiB heap OOM/exit134로 종료됐고 설정2개는 자동 원문 복원됐습니다. 정상 종료·DBclose1 증거는 없으므로 종료/보존 게이트 충족으로 인용하지 않습니다. 자동화된키보드/emulatedtouch와실제인간/물리기기관찰은구분합니다. 여기서원수용조건외의고객/Clerk조건을추가하지않으며원장재승격은부모에게맡깁니다.

## 원 조건 최소 정정과 게이트 분리

최초 보고서가 UXA-067 then을 ‘전체 결과 통과’로 바꾸어 원문에 없는 한 번의 전체 exit0 조건을 추가했습니다. acceptance.json:1138의 원문 ‘선택/저장/이동/근거/복구가 실제 HTTP와 일치하고 전체 결과를 기록합니다.’로 복원하여 partial→sufficient로 재판정했습니다. 기능 J01-J10의 실제 완료·HTTP/SQL 의미 대사와 전체 FAIL 포함 결과 기록이 근거이며, capture-only ancillary 실패를 면제하거나 PASS로 바꾼 판정이 아닙니다.

계획05-verification-and-acceptance.md:9는 기록 작성 기준과 제품 품질 통과를 구분하고 공통11명령 모두 통과 전 전체 로컬 품질·최종 구현 완료를 보류합니다. 같은 문서 P6은 현재 품질 결과·보존/종료를 별도 다룹니다. 따라서 UXA-067 충분 판정은 wholeQuality=true,최종 구현 인수,11개 품질 PASS 또는 OOM 서버의 정상 종료를 뜻하지 않습니다. authoritative62/78·16/26·wholeQuality=false 및 원장의 상태는 이 보고서에서 변경하지 않습니다. 새 전체 실행을 요구하거나 금지하는 결론도 내리지 않습니다.
