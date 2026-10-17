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
