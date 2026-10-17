# 남은 5개 기준 보완

사용자 지시: CSV 오류·감사·성능을 보완하고 최종 5세션·전체 회귀를 다시 확인합니다. 이전 79/84 확정 원장은 이력으로 보존합니다. 실제 고객 연결·외부 배포·push는 승인하지 않았습니다. 기존 120GB 합집합 상한과 보호 자료를 유지하며 사전 여유를 확인합니다. 현재 코드·검사 도구 원문을 preimages에 보존했습니다.


## 2026-10-17 09:20 KST 진행 상태 — 작업 계속 필요

최신 사용자 요청은 남은 CDA064/065/074/075/076도 해결하고 최종 5세션·전체 회귀 후84개판정을 다시 확인하는 것입니다. 이전79/84보고로끝내지 않습니다. subagent없음, push/deploy/고객연동없음. 실제worktree/Codex/windows-enterprise-integration/HEAD3692d8b4입니다. 원본source26과79/84원장은이력으로보존합니다.

preimages/manifest.json에18개현재원문을추가보존했습니다. source27미작성, 현재원장여전히79/84이며아직미결5개를닫지않았습니다.

실제구현: presentation-upstream.ts(새파일)에서같은AbortSignal/총기한내GET연결실패만1회재시도,POST자동재시도없음,5xx·TypeError fetchfailed를UPSTREAM_UNAVAILABLE로분류합니다. hub-runtime은GETformatcsv를405AllowPOST로거부(권리검사/금액내보내기명령미실행),네트워크503retryable/진짜무결성409/알수없는오류500으로분리합니다. test/support/presentation-hub-handler는CSV를명시적POST action=export-csv+UUID로처리하며기존nativePOST보고권리·감사를유지합니다. native키는요청UUID+plan.key의SHA256로결정해같은명령재시도에감사가늘지않도록했습니다. CSV값투영은같습니다. Hubclient다운로드/인쇄도같은POST로변경했고후속현재JSON재검사는유지합니다. 마지막503안내를권한오류로오인하지않도록exportFailure함수를추가했습니다.

성능: ReadPresentationCases.executeAll은전체60을한번구성하되기존public execute의limit<=50계약은유지합니다. BFF의두번목록호출180targetreads를한번120read로줄입니다. optionalreadMany포트와ExistingPresentationTargetReader.readMany를추가하고DrizzleEnterpriseUnitOfWork.readGroup은중첩읽기를동일한repeatableread/readonly/querysnapshot캐시로공유합니다. 다음묶음에는공유하지않습니다. 쓰기는금지합니다. 목록첫묶음/최종재검사는서로다른그룹이어서현재권리회수를계속검사합니다. 관측은ObservationReadPorts가따로있어measurement/commercial_plan12개는묶음밖에서원래Observations로읽고나머지순서는보존합니다. obs에EnterpriseUow를넣는초기타입오류는고쳤습니다. 새성능아직실측전이며상세2초도아직미해결일수있습니다.

검사: transportred01 missingmodule실패, listred01=1실패13통과, transport-list-green01=3파일24통과(구서식6print포함). read-group-red01=readGroup없어1실패, read-group-green01=3파일19통과(DB실제권한회수/읽기내재사용/쓰기금지포함). types02에서this타입2곳/obsUOW타입1곳실패,수정후types03종료0. output-message-red01=1실패6통과,503안내수정후green01은exec71472실행중.

새build helper: 기존build12의총1732645005B중webpackcache1415225701B였음을읽기실측했습니다. 기존artifact삭제없이새build webpackfilesystemcache=false/최대빌드1GiBhardguard로변경합니다. rootnextconfig는변경없고원래webpackhook도존중합니다. 현재tsconfig는사용자요청한전체품질의서식오류를수정했고JSON의미가같음을assert,원문preimage보존했습니다. profileSHA4b688d...는유지합니다. 기존source26의tsconfig원문hash가달라지는것은새체크포인트에서서식만변경으로명시해야합니다. oldcapture-finalsource.py의tsconfig고정assert를그대로다시쓰지않습니다.

storage-prebuild01=storage-union-b509c497..117225008006+서버1GiB예약+새build1GiB=상한내true,free72164618240. --five-sessions <oldBuild> 옵션으로기존build04의완성DB5개/조직/포트를검사후재사용계획을빌드에고정합니다. 새DB를seed하지않습니다. runtime의readCompleted는현재권리를검사하고이전receipt를읽으며새sourcehash로재seed하지않는기존경로입니다.

build01=c0273890-6e7c-4080-859a-472edf26184b/exec41529는초기타입오류복사본으로실패1/308049192B입니다. 보호실패증거로보존합니다. build02=caf9c620-d639-4427-a6ad-04393307c6f2/exec55385는고친원문으로컴파일중입니다. 단,마지막503문구수정은이복사이후라최종빌드는아닙니다. 이것으로BFF/기본성능을먼저살펴수정이필요한지확인한후최종생산빌드1회+일반uncached빌드를계획합니다. 코드변경완결전무분별한재빌드금지. 120GB상한/16GiB여유/보호artifact삭제금지그대로유지합니다. prototype실측에쓸수있지만최종같은소스5세션근거는아닙니다.

primaryrun2a37989d.../session828ed404.../localhost56632는stop했고runtime-production14.log에CLOSED입니다(기존exec6002). 새ready서버없음. build04기존5세션은primary와648a44e7-cc7a-455e-ba5c-8ce1189257fd(61673/org92269bd8...),5132ec99-b472-441e-98bc-f4c24493e51e(61674/org9babb9b7...),95cd9076-0a19-448d-a5e4-116501fd21d4(61675/org5fce8657...),5b402fdd-1dc2-4ae2-bc9a-0e4a0e54b453(61676/org0a089212...)입니다. 자세한소유는build04 c35a2715.../build-owner.json을읽습니다. 모두기존종료DB입니다.

전체coverage준비: finance관측회귀1건은globaldemo beforeEach후body에서다시customerfixture생성하느라30초를넘었습니다. 각describe의알맞은fixture beforeEach로분리했고동일finance단언은그대로입니다. seedcoordinator의fixture생성은beforeAll/closeafterAll로옮겨실제단계수행시험과분리했습니다. GPUrestore는바꾸지않았습니다. timeout/testIgnore/skip/coverage임계치를늘리거나줄이지않았습니다. fullgates helper coverage는maxWorkers1로바꿨습니다. 현재focused01=gate15e08bb1-80b3-4c8c-b311-afb9fafeec8e/exec87094가실행중(3파일30시험,원래30s/60s). 로그/결과는아직기존verification20261016/gates15e...에생기고최상위로그만remediation에있습니다. 집중검사가끝나도전체coverage를원래임계치로실행해야합니다. fullcoverage아직재실행전입니다.

사용자steering: 실제Clerk환경경로를물으니“vercel에배포되어있는거는있을꺼야”라고답했습니다. VercelreadOnly조회: projectprj_z8LoWSYS4bdlmEnCUVi2k2C3vcsq/team_h4BdLmcvhwOkYkLK6XgMMKPF,alias https://ai-cost-dashboard-six.vercel.app,productiondpl_6vQKxbcXeh5C9x5RNtv8wF8BMFdT/commit512834de4d500df6c71a22ac8a099270d14e1788입니다. 최신배포는로컬미배포소스와다른것으로분리합니다. 공개GET홈/sign-in/health200,비로그인/api/projects401,Clerk개발hostclerk.accounts.dev를확인한vercel-readonly-*.json이있습니다. 외부설정/배포는변경하지않았습니다.

Connectorenvmetadata조회는403forbidden(자동승인거부가아닌API권한)였고도구가허용한CLI동일프로젝트읽기fallback을사용했습니다. .vercel이원래없어서remediation/vercel-link/.vercel/project.json에명시적같은ID만링크했습니다. CLIenvls전체출력은메모리에만받아출력하지않고7개키존재bool만기록했습니다. vercel-env-metadata-cli.json:Clerk공개/비밀키2개는있고PLATFORM_TEST_{ADMIN,EDITOR,APPROVER,VIEWER,OTHER_EDITOR}_EMAIL5개는없습니다. 비밀값을읽어출력/커밋하거나모든productionenv를로컬로pull하지않았습니다. .env.platform.local도없습니다. Vercel있음만으로실제역할로그인전체platformE2E가완료된건아닙니다. 실제시험계정5개를어떻게준비할지아직미결입니다. 사용자의지시를계속진행으로보며독립작업계속해야합니다.

공개rootE2E이전75실패는대부분fixture별프로젝트실행없이3100일반서버한개만쓴문제입니다. 기존각test/support/*playwright.config.ts는별도서버를자동시작하지않습니다. enterprise-ui-v6v7은3192/current-ui-flows, ui-final/server/demo는3188의__ui-fixture/control/bootstrap을원합니다. test/support/enterprise-ui-server.ts는nextdev+진짜fixture를생성하고부팅합니다. 75를그냥ignore하면안되며각원래fixture를준비하고같은모집단의시험을검증해야합니다. 공개E2E준비는아직미완료입니다. package test:e2e=playwright test,test:e2e:platform=playwright.platform.config.ts(Clerk5메일+키,포트3200/DB5434). Secrets·운영DB·실고객권한확대금지,기존rawproof/DB삭제금지.


## 2026-10-17 09:55 KST 추가 진행 — 최종 검증 전

생산 prototype caf9c620 빌드는 종료0/318841690B입니다. 마지막 UI 문구·후속 core 수정 전 복사본이므로 최종 빌드로 집계하지 않습니다. 다만 BFF/native/runtime은 root에서 로드하므로 root 변경을 재시작해 진단했습니다. runtime-prototype01/02와 runtime-profile02/03은 정상 CLOSED입니다. runtime-profile04(exec64404)는 56632에서 실행 중이며 마지막 원장·조합 proof 수정 전 모듈입니다. 처음 목록 묶음은 TcaLedgerCommands.currentAccess가 원본 DB에 연결되어 정체했습니다. scoped factory의 currentAccess도 group.readSnapshot에 연결한 뒤 정체 없이 정상200/60을 확인했습니다. 첫 진단 timeout·실패 로그도 보존합니다.

진단 wrapper 새 파일 presentation-profile.mjs/profile-entry.ts는 OS whitelist env만 쓰며 NODE_OPTIONS 8GiB를 actual tsx child까지 전달합니다. profile01은 이 전달이 없어 메모리 guard에서 거부됐고 profile02부터 정상입니다. readonlyQuerySnapshotDiagnostics와 새 presentationTargetReadDiagnostics.report로 합성 target kind/시간, query hits/misses/reset을 관측합니다. 기본 실행에는 callback이 없어 로그를 추가하지 않습니다.

실제 query profile에서 group당3779miss·7309hit·fixed792miss·897hit와 똑같은 to_regclass 두 테이블 schema probe에 의한280번cache초기화를 확인했습니다. readonly-query-snapshot.key에 매개변수 없는 정확한 고정 schema probe 1개만 허용했습니다. 다른 함수/SET/새scope의 초기화는 유지합니다. schema-cache-red01은 잘못된 project=unit(실제 node/db/dom)으로 시작 실패, red02는12중1실패(예상2calls/실제4)였고 green01은12/12통과입니다. 이후 affected-green01은7파일51시험통과(고정proof/priming/clone/목록/transport/print)입니다. source스키마약화없음. profile03에서reset0, groupmiss1076/fixed159로 줄었습니다. 실제 prototype-timings05=목록5654/5103ms, A02상세4016/1981ms. readMany의readonly 독립 read를최대4개동시로 바꾼 profile04에서도timings06=목록5776/5158ms·상세2798/2151ms로목표미달입니다. 아직p95통과로표시하지않았습니다.

추가로getRevision의순수고정proof를기존memoReadonlyFixedProof에결합했습니다: enterprise-portfolio-repository(revisionProof),tca-ledger-store(ledgerProof),namespaceportfolio/tca_ledger입니다. 같은명시RO범위에서만재사용하고새snapshot/쓰기에는재사용하지않습니다. 현재권한/원천권리검사는기존usecase에서계속수행합니다. 정규화member/choice훼손을다음scope에서잡고반환복제를분리하는 실제DB회귀2개를기존 tca-ledger-repository.test /investment-portfolios.test에추가했습니다. fixed-proofs-db-green01(exec97356)은3파일로실행중입니다. 이변경은아직실서버재시작·실측전입니다. tca패치초기위치가getLedgeridentity에잘못들어간것은즉시원복하고getLedgerRevision정확한위치로옮겼습니다. 해당중간코드는빌드/실행하지않았습니다.

CSV 계약 판단 정정: native tcaExport 등은 기존idempotencyExempt:true로다운로드마다감사합니다. 초기deterministicUUID계산만으로멱등감사가된다는추론은틀려코드/QA를고쳤습니다. native계약은유지하며BFF/클라이언트CSV·인쇄는명시POST action=export-csv, GETcsv는405/AllowPOST입니다. 내보내기에는Idempotency-Key를요구/전달하지않습니다. POST자동재시도없음은transport단위검사로확인합니다. 사용자의반복출력은기존대로다시감사하고업무행은불변인지검사합니다. 새presentation-remediation-qa.mjs는60JSON+60CSVGET거부전후198테이블불변,60실제POSTCSV,3반복POST의CSV값동일/업무행불변/감사증가를검사할준비입니다. 실제60실행은아직하지않았습니다. preimages원문은preserved.

focused01 gate15e08bb1은1465.76초뒤종료1, 3파일중1통과2실패/30시험중19통과7실패4skip입니다. 관측회귀7개beforeEach60초초과, GPUrestorebeforeAll60초초과입니다. 동시에prototypebuild/list/전체lint등이실행되어조건경합이있었습니다. 통과로교체하거나timeout/skip을늘리지않았고전체coverage는아직미실행입니다. 관측finance fixture분리/seedcoordinator beforeAll이동은초기수정그대로이며원래제한시간을유지합니다. fullcoverage는무거운다른일을끝내고단독1worker로실행해야합니다.

light01 gate73fe75cd 종료: typecheck0,lint1(prefer-const1개;enterprise-uowports const로고침),format1(다른reference-data-pipeline-p05새생성JSON2개),arch0,db0,audit0입니다. format기존tsconfig문제는없어졌습니다. 다른작업JSON2개는아직수정하지않았습니다. fulltype/lint/format추가실행필요. 파일내용그대로preimage보존뒤구체파일만서식수정가능하며다른작업생성중이면덮어쓰지않습니다.

사용자가2026-10-17새비동기질문에 '개발용 시험 사용자5개 생성 허용'을명시했습니다. VercelCLIapi의decrypt=false metadata에서Clerk개발/preview키2개와production키2개를구분했고,개발encrypted키2개만개별/v1/projects/.../env/{id}GET으로받았습니다. root.env.platform.local은gitignore됨을확인한뒤wx의미로없을때만7개키작성했습니다. 개발sk_test/pk_testprefix를검사했고값은출력/커밋하지않았습니다. 운영DB/다른secret을pull하지않았고원격Vercel설정도변경하지않았습니다. presentation-clerk-setup.mjs는설치된@clerk/testing이의존하는@clerk/backend3.20.1로정확한5시험주소를조회하고없으면생성합니다. 5개모두정상생성(clerk-test-users.json); ADMIN/EDITOR/APPROVER/VIEWER/OTHER_EDITOR, aicost-20261017-<role>+clerk_test@example.com,강한임의password는저장/출력하지않음,privateMetadata용도지정. 공식Clerktest메일/BAPIcreateUser/Testingdocs를현재조회했습니다. 실제플랫폼E2E는아직실행전입니다. 원래platformconfig는localPG5434memory+실제Clerk키+3200production을사용합니다. 루트에서그대로build하면기존.next-platform/secret환경을읽을수있으므로고정ordinaryworkspace+새별도dist에서같은시험모집단으로실행하는안이필요합니다.

저장:storageprebuild02 union117982002045+1GiB서버+1GiB빌드예약=false. 캐시없는실빌드실측318MB에따라새빌드hardguard/예약을512MiB로낮췄습니다(상한완화가아님). prebuild03 union117984434935+1GiB서버+512MiB빌드예약=true/free70257266688입니다. buildhelperrootnextconfig불변/cachefalse/512MiBmax이며최종production+ordinary각318MB,platform은ordinaryworkspace내새.next출력약88MB만추가하면총예산에들어갑니다. prototype.next87727969/src145011185/test15762605/drizzle67675792B입니다. 플랫폼추가빌드에src/test복사를새로하지않고최종ordinary고정workspace를재사용할수있습니다. distDir는설치Next공식안내상workspace밖금지이며하위새dist를써야합니다. 다음최종build전에소스가안정되고DB회귀/실측을확인합니다. 기존build04의완성5DB재사용옵션은계속유효합니다.

storage-bytesPython최적화시도는정확한Winlongpath처리후318842002B의JS/Python합계일치를확인했지만작은빌드대상에서JS414ms/Python557ms로이득이없어새helper를삭제했습니다(이번에만만든미사용파일). 기존enterprise-test-storage-budget.mjs는preimage만추가보존했고코드를변경하지않았습니다. 바이트검사/한도/삭제금지는그대로입니다. 관련진단로그는보존합니다.

presentation-five-sessions.mjs는preimage뒤검증도구오류를보완했습니다. 서비스ID를descriptor.bootstrap.serviceId로고정하고5개nativeownservice조회로조직·ID를검사합니다. 각before를부하전에파일로보존하고5회간격progress에도before를포함합니다. 전체300응답과25거부+5own검사뒤deepCounts전후를남깁니다. 아직최종같은소스로5세션을실행하지않았습니다. 공개E2E전용fixture준비역시미완료입니다. 개발Clerk외실고객/배포/push/모델호출없습니다. 이전79/84는이력이며새최종판정아직작성전입니다.


## 공통 게이트 실행 현황 (2026-10-17 10:16 KST)

전체 coverage·ordinary 빌드·플랫폼 E2E는 아직 시작하지 않았습니다. 이 채팅에서 최종 ordinary/light/static/coverage/실제 Clerk 플랫폼 E2E를 수행하고 각 코드 지문·모집단·원문 위치를 여기에 남깁니다. 공개 380개 fixture E2E는 같은 폴더에서 진행 중인 P05 작업의 실제 결과와 모집단·소스 지문을 대조해 중복 실행을 피합니다. 공개 E2E를 아직 완료로 집계하지 않습니다. 무거운 DB·부하는 겹치지 않도록 이 현황을 갱신합니다. P05 원문·파일·저장 상한을 보존합니다.

현재 원장·조합17회귀/관련단위51통과/저장 guard13통과입니다. budget helper는생성때전량preflight를항상유지하면서같은runId의manifest초기화만공유하도록바꿨습니다. 4개동시target read는속도이득이없어원래순차방식으로돌렸습니다. full types04는0, types05는실행중입니다. 새시도V8binary proof key는동등복제의표현차이를발견했고21KB실본문에서이득도작아채택하지않았습니다. 새helper·test·benchmark실행코드만제거하고red/green실패·benchmark증거는보존했습니다. 현재 memo key는원래typed canonical key를사용합니다. 실패단위1/8과별도로기존45시험은통과했습니다. 현재소스에는실패한binarykey기능이없습니다.

새 production build03=30986729-1a2b-4a82-babc-9817f0a57e21,code0,총논리322374180B,이전고정입력hardlink229196758B,새추가93177422B입니다. 활성root파일은연결하지않으며이전성공build의입력파일만원문hash가같을때공유하고mutable root config/tsconfig/nextenv는복사합니다. 빌드후이전입력hash도검사했습니다. 논리512MiB/새추가256MiBhardguard를모두유지합니다. sourceTreeHash77f24f9ca6558484a2c1b92f474d16155f1cd2ba31ddb227636ea76e4a97a4d4입니다. latest root와QA보조도구몇개차이가있지만제품src는binary실험을제거해build03과같은핵심수정입니다. 다음최종source대조필요.

primary는runtimeproduction01로한번열고정상종료했습니다(바이너리key실험을아직읽은과도기일수있어최종증거로안씁니다). 지금runtime-profile06(exec84213)은build03/현재원래key/CPU계측wrapper로56632를여는중입니다. 준비후목록1번만호출해CPUprofile을캡처하고닫아진짜병목을확인합니다. callback은첫120target read에서만Profiler.start/stop하고함수·위치만로컬.cpuprofile에남깁니다. 전체coverage·일반빌드를아직겹쳐실행하지않았습니다.

새presentation-platform-qa.mjs는ordinary성공본을검사하고격리memory PGsocket5434/실제개발Clerk로원래platformsuite전체를실행할준비입니다. platform빌드는qualityhelper --source-build <ordinary> --platform 옵션으로OS+필수개발Clerk2키+local시험DB환경만주입하고별도고정workspace를만듭니다. 원래platform테스트파일·프로젝트·retry·worker·timeout은유지하며빌드만미리실행하고PlaywrightwebServer는완료한생산Next를start합니다. 개발키prefix와시험admin주소를확인합니다. 아직platformrunner실행전입니다. 원격Vercel환경·고객/운영DB설정변경없음,키출력/커밋없음. 승인한5Clerk시험사용자는이미만들었습니다.


## 공통 게이트 실행 현황 (2026-10-17 10:40 KST)

현재 ordinary-01.log(exec65800 아님: 실행 로그의ID를확인)의새no-envordinary빌드를시작했습니다. 성공하면별도result·sourceTreeHash를곧기록합니다. 원래P05메시지의QAentry3개도현재source에서복사합니다. 전체coverage와platformE2E는아직미시작입니다. primary56632는runtime-profile08(exec68823)으로새readonlyquery계획코드의실측을준비합니다. 빌드가끝나고DB회귀부하가없을때실측하므로현재는5세션부하·공개E2E의무거운실행을겹치지않습니다. P05기존380ID동일원문은후속실제결과로대조하며우리rootE2E를별도로중복시작하지않습니다.

CPUprofile list-eb4f826d.../cpu-list-summary01에서4.41초중PGliteJS1.09초/WASM0.49초,canonical0.59초,ROclone/key0.46초등을확인했습니다. 바이너리키실험은채택하지않았으며원래canonical키를유지합니다. 현재새구현은로컬시연용PGliteUnitOfWork에만32개SQL씩현재행을묶어서재조회합니다. SQL·params는Drizzle태그로결합하고실제DrizzlePGlite0.45.3parser계약(날짜/일부배열문자열보존)을맞춥니다. 새 readonly-query-batch.ts/presentation-read-unit-of-work.ts,scope+actor+target지문별LRU8queryplan입니다. 응답값이나권한판정을캐시하지않습니다. 이전순수고정proof도이전에사용한모든SQL의행을새ROsnapshot에서대사해SHA가같을때만공유합니다. 새질의·추적밖질의/volatile SQL은재사용을막고권한·현재시간·목적은원래native경로에서계속검사합니다. 다른드라이버/rolePhaseextension에는기본경로를유지합니다. 실패한prefetch는savepointrollback뒤기존native읽기를수행하고카운터에남깁니다.

rawsourcebatch가원래backend를직접쓰던곳도추적모드에서는wrappedDB를써모든의존SQL을수집하게했습니다. 기존primeReadonlyQueries의별칭seed는원래bulk질의로의존성을대사하고seed만존재하며read가없으면다음묶음proof공유를막습니다. SQL조각·Date·배열params도실제SDK공개SQL/Param/Name/StringChunk로복제해이후요청에서원래매개변수를바꿔도이전계획이변하지않으며warm전에key를재검사합니다.

query-plan-green01은6파일중1실패/29중28통과:예상timestamp문자열과기본PGliteDate차이를발견했습니다. 설치Drizzle rawQueryConfig를대조하여그대로문자열보존하는parser를고쳤습니다. green02=6파일29/29통과. SQL/매개변수고정·prime의존성·추적밖SELECT까지추가한green03=7파일39/39통과(현재원문). 금액12345678901234567890.123456789012345678과JSON·배열·날짜·bytes·NULL의드라이버동일,자식행변경/현재시간권리만료/DB역할회수를실제memoryDB에서검사했습니다. 이는아직전체coverage통과가아니며최종5세션p95도아직미측정입니다. types05는CPUprofilewrapper타입1오류였고고쳤으며types07/09는로그상오류가없습니다(종료코드는도구에서추가대조).

.prettierignore는P05가원문SHA를대조한정확한2개계약JSON항목을유지합니다. 우리임시contract-run-*전체glob는보존범위를넓힐필요가없어제거대상이며다른작업변경은보존합니다. 현재파일을다시대조후우리glob만정리할예정입니다. source08새helper검사중인소스를이전build03의최종부하완료로표시하지않습니다.


## 공통 실행 보류 — 2026-10-17 10:49 KST

ordinary01=3d215996-4b68-465c-9f4a-da69e2737d63는빌드종료0이지만최종공통검증본으로확정하지않았습니다. profile08 실제60목록은첫3994ms/다음563·532ms에409 INTEGRITY_VIOLATION을반환했습니다. 실패응답이빨라진것을성능통과로집계하지않습니다. nativeA02상세는200입니다. 새queryplan이이전scope의검증객체를복원하는경로에서다수target이거부되어그객체공유를제거하고SQL·params계획만재사용하며현재행·기존검증을매scope다시수행하는수정중입니다. 타입39회귀통과를실화면통과로확대하지않습니다. ordinary01은이문제수정전source이므로입력검증자료로만보존하며실제380공통E2E·platform·전체coverage는수정후다시고정할최종ordinary를기다립니다. 현재profile08은실행중이고새수정뒤종료/재기동이필요합니다. 실화면/84개판정미완료상태를유지합니다.

## 10:58 KST 수정과 재검증

SQL 묶음의 실제 오류 원인은 boolean 변환입니다. PostgreSQL `boolean::text`는 `true/false`를 반환하지만 PGlite wire parser는 `t/f`를 받습니다. `true`가 `false`로 읽혀 두 번째 목록 검증에서 안건·계약·원장·포트폴리오 무결성을 거부했습니다. profile10의 최초 실패 stack은 decision-case-repository.readAlternativeProof입니다. `query-boolean-red-01.log`는 실제 DB의 원래 드라이버 결과와 묶음 결과 중 truth=true/false 차이로 1실패·2통과했습니다. parser에 wire 표현 변환을 적용한 query-plan-green05는 7파일39시험 통과(32.89초)입니다. scope 간 검증 객체 재사용은 계속 제거한 상태이며 SQL·params 계획만 재사용합니다. profile09/10은 정상 CLOSED입니다.

현재 primary는 runtime-production-02.log(exec93235)로 재개 중입니다. 코드 수정 뒤 실제 60개 목록과 응답 시간을 확인한 후에 새 최종 빌드를 고정합니다. 이전 ordinary01은 최종 공통 검증에 쓰지 않습니다. 전체 coverage·실제 Clerk 플랫폼 E2E·공개380개 E2E는 아직 시작하지 않았습니다. 개발용 Clerk 사용자 5개 생성은 완료했고 원격 환경 설정은 바꾸지 않았습니다. P05 f58f2c60의 원문·서식 보존 변경과 QA 진입점 3개를 보존합니다.

## 11:07 KST 정상 기능 기준선과 공통 검증 준비

query-plan-green06은9파일55시험이통과했습니다(91.89초). boolean수정과함께고정proof재사용조건을재검증했습니다. SQL모든의존행을새snapshot에서재조회해원래드라이버타입으로복원하고SHA256이모두같을때만고정본문·산술proof를재사용합니다. 저장소의해당readonly검증은고정시점자료를검사하고현재actor/권리/목적은usecase가다시확인하는계약입니다. provider저장소의newDate현재확인은writing분기에만있으며readonly는고정권리대사입니다. SQL추적밖읽기·동적질의·불완전계획·다른actor/target/scope·데이터차이는재사용을허용하지않습니다. 실제원장member와조합choice훼손회귀도최적화된readGroup에서cold→warm→DB훼손→거부로확인했습니다. 역할회수·시간만료검사도통과했습니다.

boolean수정만하고proof재사용을끄던runtimeproduction02는실제목록/상세8응답모두200입니다. warm목록약3.9~5.0초/상세약2.3~3.8초이므로성능통과가아닙니다. 같은guard를유지하는위재사용보완후다시실측합니다. production02의HTTP와DB종료는끝나process종료0이지만후검사child의25초deadline이종료되어PRESENTATION_CLOSED표시는없습니다. 기존raw로그를보존하고독립전량후검사/스캐너비교중입니다. 이전profile10은정상CLOSED입니다. 현재ready시연서버는없습니다.

현재새ordinary기준선빌드전전역저장대사를진행중이며통과하면boolean수정/55회귀시점소스를고정해ordinary02를생성합니다. 이고정본으로P05공개380E2E가진행할수있도록빌드ID/지문/부하없는시간대를여기에남길예정입니다. ordinary01은수정전이므로새380/전체완료의근거로쓰지않습니다. 전체coverage·platform은아직미시작입니다.

## 11:09 KST 공통 ordinary02 빌드 시작

9파일55회귀·전체typecheck가통과한소스를ordinary02로고정하는빌드를시작했습니다(ordinary-02.log). 이전ordinary01입력과같은파일만고정workspace끼리hardlink로공유하고바뀐root입력은복사합니다. 새source/기본설정/artifact지문은빌드완료후기록합니다. storageprebuild04=union118178299058B+서버1GiB+새추가256MiB예약으로canStart=true,여유70040444928B입니다. 현재전체light02는type0후lint진행중이고DB/부하/공개E2E/coverage/platform은실행중이아닙니다. ordinary02성공뒤공개380E2E는고정본으로진행할수있으며성능측정과무거운작업은겹치지않도록추가현황을남깁니다.

## 11:18 KST ordinary02 고정 완료 / 공개 E2E 창

ordinary02 a1054d6a-2631-4c7b-8a66-9fe9bed82f0c는종료0입니다. sourceTreeHash=24ee3fe1c64aca0fdbfb9be3c35c982404ab7e37ee792e5e3abeb2ed6f0c7c0b,논리325596201B,공유229413278B,새추가96182923B입니다. runtime=null/platform=false입니다. 현재root의후속성능보완과구분하여P05공개380/19문맥의기능기준선으로사용할수있습니다. 공개E2E의실제성공여부는아직집계하지않았습니다.

primaryproduction03은HTTP/DB/25초후검사를마치고정상CLOSED입니다. 현재시연DB서버·5세션·coverage·platform실행은없습니다. P05공개E2E종료현황이남을때까지이채팅은무거운DB/부하/coverage/platform을겹치지않고독립소스·정적검사를계속합니다.

light02는type/lint/format/db/audit각0이며arch1건만실패했습니다. PGlite개발의존을가진로컬시연parserfactory를src에서test/support로옮겨운영src의dev의존을제거했습니다. 다시실행한architecture03은2665module/15580dependency의위반0입니다. factory계산/parser계약은그대로이며ordinary02에는옮기기전동일계산이있으므로버전차이를기록합니다. 전역저장scanner도ordinary02에는이전Node경로입니다. 이후root는Windows기본전역루트만16디렉터리병렬Python전량검사를사용하며기존작은fixture/다른OS는원래Node검사를사용합니다. Python미설치ENOENT만원래경로로돌아가고다른오류·링크·읽기실패·deadline은거부합니다. 120GB/512MiB/8개/16GiB와25초deadline을유지합니다. 705412파일/113208디렉터리에서원래Node30.4초·Python순차35.2초·Node동기49.9초를확인했고병렬탐색은14.1초입니다(빌드중이라전역최종합계대사는추가필요). 관련guard18개는통과했고production03종료에서도새경로로CLOSED를확인했습니다.

## 11:24 KST 전역 저장 판정 정정 / 추가 실행 보류

공통 guard가 실제로 측정한 경로별 논리 합계는 118,958,256,283B입니다. 필수 서버 예약 1GiB를 더하면 120GB 상한을 31,998,107B 초과합니다. 공개380개 E2E는 브라우저·시험 서버를 시작하기 전에 차단되어 이번 실행은 전부 미실행입니다. 현재 무거운 실행은 없습니다. 사용자에게 공통 로컬 QA 상한만 128GB로 허용할지 확인을 요청했으며 답변 전에는 기존 상한·예약·보존 조건을 유지합니다.

이 채팅의 이전 presentation-storage-survey.py는 hardlink inode를 중복 제거했습니다. 공통 guard의 경로별 논리 합산과 달라 이전 storage-prebuild01~04의 canStart를 승인 상한 충족 근거로 사용하지 않습니다. 원문은 모두 보존합니다. 해당 helper는 원문을 preimage로 보존한 뒤 기존 공통 guard를 직접 호출하도록 고쳤습니다. 35개 전역 루트·15개 등록된 보존 연결·필수 예약을 그대로 확인하며 hardlink의 경로별 크기를 줄이지 않습니다. 다음 빌드 예약도 새 물리 추가분이 아니라 전체 논리 빌드 예약으로 검사해야 합니다.

독립 소스 보완: 단일 target도 매번 새 읽기 범위에서 현재 권리를 검사하는 단위 RED1실패/1통과를 확인한 뒤 기존 readMany 경로를 재사용하도록 연결했습니다. 관측 포트의 재진입은 막습니다. 관련 단위 green01은6파일42시험 통과입니다. 목록이 정상200이지만 quiet 후속 측정에서도약4.3~4.7초/상세2.54초여서 성능은 여전히 미완료입니다. query plan이 어느 행에서 달라 재사용을 중단하는지 확인할 진단 카운터만 추가했으며 실제 새 DB 진단은 저장 승인 전까지 시작하지 않습니다.


## 최신 후보 인계 — 2026-10-17T11:56:25.589366+09:00

현재 제품 소스는 원시 SQL 행을 재변환하지 않습니다. readonly-query-batch는 DB 안에서 행 내용과 열 타입의 SHA256 지문만 계산합니다. 실제 값은 기존 드라이버로 읽으며 금액·날짜·boolean 변환을 따로 구현하지 않습니다. cold 검증을 마친 snapshot에서 의존 SELECT 지문을 저장하고, 다음 scope에서 모든 지문이 같을 때만 고정 본문·산술 proof를 재사용합니다. 현재 권리와 actor 판단은 계속 원래 경로를 실행합니다. 새값 변환기를 주지 않는 RED에서1실패/2통과를 확인했고, 현재 query-native-only-green01은6파일30통과, green02는겹치지않는3파일25통과로 현재 제품 소스의9파일55시험이통과했습니다. 모두 디스크 fixture·웹서버를 만들지 않는 메모리 DB/단위 검사이며 전체 coverage·부하가 아닙니다. 원장 member/조합 choice 훼손과 역할 회수·시간 경과를 포함합니다. 단일 target 경로의 별도 단위2개도 통과했습니다.

types11 종료0, architecture04 종료0(2665modules/15579dependencies)입니다. owned-lint03 로그에 오류가 없고 QA MJS4개의 node --check도 종료0입니다. ordinary02/static02는 후속 DB 지문 방식 전의 고정 소스이며 현재 후보의 최종 build로 확대하지 않습니다. 이전 raw 변환 방식·중간 실패·프로파일과 원문은 보존합니다.

최신 후보: docs/operations/customer-presentation-scenarios/remediation-20261017/source-candidate-942fa67c-03bf-401d-aadf-1b9309f56b67.json / sourceTreeHash=46a669e96bd0a4b858f4e68196492c498975ed67c8cbbf4af31cb5bd7438643a입니다. 보호 schema/Next 원문 해시와 tsconfig JSON 의미는 같습니다. 전체 소스4696파일의 working-tree 후보이며 base HEAD721ad038입니다. finalVerificationComplete=false입니다. README와 acceptance-progress.md/CSV의84기준 ID·순서·기존79확인·미완료5를 검증했고, 기존 근거 경로는 모두 존재합니다. 소스 변경으로 기존79를 이번 최종84완료로 확대하지 않습니다.

공통 QA 상한120GB+서버예약1GiB가 약32MB초과해 무거운 새 실행은 보류합니다.128GB 질문 답변은 아직 없습니다. source-survey와 quality/platform준비는 기존 공통35루트/등록연결15개 guard를 직접 사용하며 hardlink경로를 빼지 않습니다. source-survey의 cap은 여전히120000000000B입니다. quality와platform은 전체논리512MiB빌드예약+서버1GiB를 검사하며 platform은DB서버를띄우기전에검사합니다. 승인 전 상한·예약을 바꾸거나 자료를삭제하지않습니다. 현재5개시연DB와모든빌드는보존했고서버는없습니다. 전체coverage/380E2E/실제Clerk플랫폼/새최종5세션/새60CSV+수치검산은미완료입니다.


## 저장 상한 승인과 배포 오류 수정 — 2026-10-17T03:07:54.875155+00:00

사용자가 공통 로컬 QA 합계128GB를 명시적으로 허용했습니다. presentation-storage-survey.py와 계획06을 반영했으며 원문 보존·논리 경로 합산·연결 비추적·16GiB 여유·fixture8개/각512MiB·서버1GiB 예약은 유지합니다. P05 실행기도 동일 승인으로128GB를 적용했습니다. 운영·push·배포·고객 연결 승인은 아닙니다.

새 요청의 Vercel 로그22c48da는 .vercelignore의 captures/가 중첩 API2개까지 제거해 TS2307로 실패했습니다. .gitignore/.vercelignore/.prettierignore를 /captures/로 한정하고 새로 formatter가 포함하는 API2개의 서식만 정리했습니다. 정확한 NUL 구분 Git ignore 검사로 변경 전2API가 제외됨, 변경 후 제품/시험/스크립트 등4783개 추적 파일이 하나도 제외되지 않으며 루트 캡처2개는 계속 제외됨을 확인했습니다. 원문·전후 규칙·근거는 docs/operations/vercel-build-20261017에 보존합니다. 최신 소스로 ordinary 고정 빌드01을 시작했으며 결과와 ID는 위 경로 ordinary-build-01.log에 기록합니다. 현재는 빌드 중이며 통과 판정 전입니다.


일반 빌드7d0e8b4a는 종료0(325600727B)입니다. retention/expiry 수정의4회귀와 root typecheck도 통과했습니다. primary profile은 구 compiled UI30986729와 최신 root를 사용한 혼합 진단이며 최종 판정이 아닙니다. 다른 검사 종료 후 quiet 목록2회는4997/4496ms, 상세1884/2018ms입니다. 지문 proof 재사용true여도 목록에서1076fresh지문 뒤788native SELECT를 추가 실행합니다. 매번 새 DB 지문이 같은 비어 있지 않은 질의 결과만 원래 드라이버 형태로 재사용하는 보완을 진행하므로7d0e8b4a를 최종 소스로 확정하지 않습니다. 380은 이 후속 보완·영향 회귀와 새 ordinary 빌드 뒤에 시작해야 합니다. 현재 profile을 정상 종료하고 다음 WORKING에 CLOSED를 기록합니다.


profile hash-profile-01은 PRESENTATION_CLOSED와 종료0을 확인했습니다. 같은60개 receipt를 재사용했고 reseed/DB삭제는 없습니다. 목록 quiet4997/4496ms로 성능 보완이 필요합니다. 별도 native-row-reuse RED는1실패/3통과로 현재 같은행을 추가 SELECT하는 문제를 재현했습니다. 기존 드라이버 결과의 숨은 WeakMap은8개 계획 LRU의 생명주기에만 보존하고, 매번 새 snapshot에서1076개 원래 의존 SQL의 DB SHA를 대사한 뒤 같은 비어 있지 않은 행만 복제합니다. 빈 결과·지문 변경은 반드시 원래 드라이버로 읽고 현재 권리/시간 판단을 유지합니다. 별도 원시 파서나 응답 캐시는 없습니다. 현재3파일 영향 회귀를 실행 중입니다. 이 보완의 짧은 실제 계측과 새 ordinary 빌드가 끝나면 P05에 단일 최종 실행 창을 넘깁니다. 이왕 수정한 파일을 포함한 최신 고정 소스에서380을 한 번 검증하도록 아직 최종 검증용 소스를 동결하지 않았습니다.


현재 native-row-reuse-green02는9파일56시험 통과, native-row-types01 종료0입니다. 비어 있지 않은 드라이버 결과를 매번 새 DB SHA로 확인해 재사용하면 quiet목록은2687/2566ms, A02상세1563/1537ms입니다(구 UI와 혼합한 진단). native SELECT는788개에서46개로 줄었고 값/권리 변경·행 훼손·시간·caller배열 변형은 계속 확인했습니다. 숨은 내부 값은 외부에 반환할 때만 복제해 이중 복사를 없애는 마지막 보완2줄을 적용했습니다. 이 내부 값에는 호출자가 접근할 수 없으며 caller 변형 회귀를 다시 확인합니다. 최종 후보의 기능 경계를 늘리지 않고 다음 고정본·전체검증으로 진행합니다.


최종 후보 고정 준비: native-row-profile01은 PRESENTATION_CLOSED/종료0이며 현재 소유 시연 서버가 없습니다. 내부 값을 외부 반환 때만 복제하고, 추적된 원래 드라이버의 일반 값은 프로세스 안의 V8 serialize/deserialize로 복제합니다. Date/Buffer/Uint8Array/큰 정수/JSON 특수 키를 보존하고 사용자 타입·prototype은 기존 복제 함수로 돌아갑니다. 새 의존성·문자열 파서·실제 고객 경로 활성화는 없습니다. native-row-reuse-green04에서 이2개 계약을 추가한9파일58시험을 진행합니다. ordinary-build02를 같은 최신 소스로 시작했으며 로그는 docs/operations/vercel-build-20261017/ordinary-build-02.log입니다. 제품 src/test를 이 후보로 고정해 결과를 확인하고 P05 380→coverage, 이후 우리 platform/light/static/최종시연검증을 직렬로 진행합니다. 앞선 일반 빌드7d0은 배포 제외 수정의 통과 근거로 보존하고 최종 후보의 전체 통과로 확대하지 않습니다.


V8 복제 계약 회귀에서 caller가 돌려받은 Buffer를 바꾸면 복원 입력 buffer도 공유되는 문제를 발견했습니다(green04:1실패/57통과). V8가 복원하는 byte 배열은 입력 바이트를 참조할 수 있으므로 입력Buffer를 복제한 뒤 deserialize하도록 수정했습니다. green05는 같은9파일58시험을 재실행합니다. 이를 제품 Agent 동작 실패로 분류하지 않습니다. 새 일반 build02는 준비 전량검사 동안 이 수정이 저장됐으며, 복사 manifest의 readonly-query-snapshot SHA를 현재와 반드시 대조한 뒤에만 최종본으로 넘깁니다. 아직 통과/현재소스일치 판정 전입니다.


후속 green05는9파일58시험 모두 통과했습니다. build02는 readonly-query-snapshot을Buffer.from수정 전 SHA76b4ddf3로 먼저 복사했고 현재fc0874de와 달라 최종 검증 대상에서 제외합니다. 기존 작업 공간·실패 회귀·빌드는 삭제하지 않습니다. 현재 제품·시험 소스를 더 바꾸지 않고 build03을 새로 만들어 전체 copied manifest를 대조합니다. build02를 최신 수정 통과 근거로 쓰지 않습니다.


독립 재현에서 Buffer.from의 작은 복제본끼리도 Node buffer pool의 backing ArrayBuffer를 공유하는 점을 확인했습니다. 추적 질의의 V8 복원 입력을 new Uint8Array(bytes)로 고정해 pool과도 분리했습니다. 서로 다른 반환 Buffer의 .buffer가 다름을 같은 단위 회귀에 추가했습니다. native-row-reuse-green06을9파일58시험으로 실행합니다. build03은 준비 중이므로 이 마지막2파일의 manifest SHA를 반드시 대조하고, 차이가 있으면 현재 소스 확인에 사용하지 않습니다. 최종 검증 source는 이 상태로 고정합니다.


기존 복제 계약의 마지막 경계로 Array subclass와 추가 속성이 있는 배열도 V8 경로에서 제외했습니다. DriverArray prototype 보존을 기존 사용자 타입 회귀에 추가했습니다. 앞선58통과는직전후보이며 이 최종 조건을 포함한 회귀를 다시 실행합니다. build03도 복사 원문이 이 조건 전이면 최종본에서 제외합니다. 새 빌드 시작 전에 이 회귀와현재 소스해시를 먼저 확정합니다.


최종 복제 조건의 green07은9파일58시험 전부 통과했고 types02도 종료0입니다. native-row-freeze 해시에 현재7개 핵심/보호 파일을 기록했습니다. build03은 이미 옛 소스를 복사했으므로 소유typecheck worker44672를 중단했고 wrapper가 종료1 결과를 보존했습니다. Next34384는 중단 전에 종료했으며 이를 소스 타입 오류로 분류하지 않습니다(ordinary03-interrupted.json). 현재최종소스로 ordinary-build04를 새로 시작했습니다. old UI30986729를 사용한 native-copy-profile01은next-prepare에서Unexpected end of JSON input으로 종료1했지만 DBclose finally가 끝났고 프로세스가 종료됐습니다. 원인을 단정하지 않으며 기존 빌드JSON372개를 읽은 결과 현재손상0입니다. 새 최종runtime빌드에서 초기화·복원을 검증해야 합니다. 과거artifact는 덮어쓰지 않습니다. 제품src/test를 더 바꾸지 않고 build04manifest/전체회귀 경계로 고정합니다.


## 최종 후보 빌드04와 소스 고정

빌드 ID는 `50a34962-a12a-4d86-b6c2-9a15e021987a`입니다. sourceTreeHash는 `5b9a8a0e0adf1d034f0ae784e5bf2b0a9608e9fd26aca028ee46587ebb06cd48`입니다. 복사한7,492개 입력의 SHA를 현재 root와 전부 대조해 차이0개를 확인했습니다(`docs/operations/vercel-build-20261017/ordinary04-source-check.json`). native-row-reuse-green07의9파일58시험과 types02는 같은 최종 복제 조건에서 통과했습니다. 보호한 회사 스키마와 Next 설정의 원문 해시도 같습니다.

현재 소유 profile/runtime 프로세스는 없습니다. 빌드04의 최종 종료 코드를 확인하면 이 고정본을 P05의380개/19문맥 E2E와 root 전체 coverage에 순서대로 사용합니다. 해당 검사가 끝날 때까지 제품src/test와 공통 설정을 변경하거나 별도 무거운DB·플랫폼·5세션 검사를 겹치지 않습니다. sourceTreeHash와 실제 입력 일치를 확인했으나 현재는 전체 품질 완료 판정 전입니다. 저는 이후 같은 소스의 플랫폼/light/static과 최종 시연 빌드·5세션·CSV/수치 대사를 이어 수행합니다.


빌드04는 최종 종료0, 논리 크기325,629,712B입니다. 같은 소스의 후보 기록은`source-candidate-build04-25408374-a049-4003-9ec6-de2bde3ba286.json`이며, 전체 입력 manifest도 별도 원문으로 보존했습니다. 현재 source-check가 모두 일치하고 소유 profile/runtime은 종료됐으므로 이 빌드로 P05 전체 E2E→coverage 실행 창을 넘깁니다. 검사 중 src/test·공통 설정을 변경하지 않습니다. 전체 완료 플래그는 false입니다.


P05에서 최종50a34962 실행 창을 확인했고380/19문맥→root전체coverage를 담당합니다. 같은128GB 정책에 새 QA 기록3폴더도 추가해 총38개 전역 범위를 합산합니다. 기존35범위·strict범위·연결15개는 줄이지 않습니다. 해당 코드의11자가검사가 통과했으며 제품src/test와 공통 설정은 고정합니다. 이번84개 ID·28개 작업·원본 요구문구·기존79/5판정과 증거 경로 전부를 다시 검사했고 누락0입니다. 이는 최종기능 검증의 완료 판정이 아닙니다.


Vercel 원문은Turbopack이고 현재 최종 일반 빌드04는webpack이므로 두 경계를 구분합니다. 현재 고정 source를 유지하며 추가 일반Turbopack 빌드 도구를`.data/enterprise-test-runs/0ac4edba-e4e9-4683-b3c1-8a5aac571d9b/presentation-turbopack-quality.mjs`에 준비했습니다. 기존도구SHA9adf7a06을실행전에검사하고,저장guard·화이트리스트복사·원문SHA·최대512MiB를유지합니다. private빌드의Turbopack filesystemcache만현재Next16.3.8설치문서대로끄며rootNext설정은바꾸지않습니다. runtime/platform옵션은거부합니다. `docs/operations/vercel-build-20261017/turbopack-qa-preparation.json`에변환SHA를기록했고node--check통과,아직실제빌드는실행하지않았습니다. P05 380/coverage가끝난뒤이도구에--source-build50a34962를주어defaultEngine도확인합니다.


P05 현재 결과는 main252/API3 통과, demo18개 중16통과·2환경실패입니다. 원문fixture-demo.log에서 실제200%확대용Chrome의GPUPersistentCache 경로가너무길어기동하지못함을 확인했습니다. Zoom의성공판정이나 UI결함으로 바꾸지 않습니다. 같은workspace 안3문자 artifact디렉터리일 때의 최장Chrome캐시경로 길이를 읽기전용 계산해 Chrome-path진단에 남겼습니다. 파일을 만들거나기존경로를옮기지않았고src/test·시험·확대조건은그대로입니다. P05가 해당실행기의 복구를 담당합니다.


P05의 직전738726f7은279통과/3환경실패/98미실행으로 중단했습니다. Chrome 프로필2건과 PyMuPDF1건 모두 Windows 긴 경로 문제입니다. 동일한70,322B PDF를169자 경로로 복사해 SHA일치·3페이지 추출을 확인했고 짧은 경로에서 실제Chrome200%/DPR2도 확인했습니다. evidence 서버는 journal_written→next_closed→fixture_budget_closed→normal_exit(exit0/signalnull)로 종료됐고7,492개 입력은 고정본과 같습니다. 제품·시험 원문을 바꾸지 않고 서버는 고정workspace, 브라우저는 같은SHA의 원래root에서 짧은 출력을 사용하도록 QA 도구를 보완했습니다. 전체380재실행은 ea0358f1-9568-4247-a1cd-430253279db1/세션38667이며 최종 판정 전입니다.
