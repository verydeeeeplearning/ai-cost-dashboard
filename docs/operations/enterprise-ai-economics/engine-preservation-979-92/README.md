# TCA979·계획projection92 원문과 유한 복원 엔진 보존

향후 단위·단가 소비 변경 전에 현재 TCA artifact97937767(51개 source)와 계획projection92e21d7b(105개 source)의 manifest·생성기·identity·전체 원문·bridge·독립 실행 bundle을 고정했다. 기존 a57/95fe 파일은 변경하지 않았다. exact artifact를 선택하는 유한 registry를 연결했으며 미등록 버전은 최신 엔진으로 대체하지 않는다. 새 projection strict reader는 원래 고정 artifact로 source 재현과 전체 proof canonical JSON 대사를 수행한다.

TCA979 bundle SHA256은60e81a203c5db8358f17d21ad3fdaf00b2c6b45f3fc2fe866d94444a929fd497, projection92는91de9043d6ba4cf144df34bc21391a748469a0c46a64c4b1c841e26a433e0795다. wrapper의 engine/policy/document 형식 검사, 원래 source manifest SHA, 고정 bundle SHA와 bridge SHA를 모두 유지했다. 원문/source/bundleHash를 함께 위조해도 독립 pinned SHA와 맞지 않아 거부한다. 서버 typed port/strict parser의 Money·Decimal만 해당 보관 엔진 객체로 복원하며 고객 문자열로 객체 유형을 추측하지 않는다.

처음 로컬 prototype은 보관 엔진이 이미 생성한 Money 객체를 다시 평범한 객체로 복제하여 strict build가 실패했다. uncommitted prototype raw metadata/bundle은 .data/decision-source-rights/archive92-first에 보존한 뒤 보관 엔진 자체의 값 객체를 그대로 유지하도록 교정했다. 원래 TC archive의 identity 검사를 제거하는 생성 제안은 자동 승인 검토에서 거부되어 실행하지 않았다. 새 별도 형식에도 같은 세 identity 검사를 명시한 수정안으로 실행했으며 기존 검증기는 그대로다. 첫 import 경로 오류와 실패 시험 로그도 구분해 보존한다.

최종 실제 factory HTTP/정식 migration/PGlite source 저장·복원·TC freeze와8개 무결성 시험은4파일23PASS. 별도 TCA979 전체 고정 golden/replay·미등록 거부·원래95fe/registry 회귀는5파일29PASS. typecheck, scoped ESLint warning0, Prettier, 전체 artifact verifier, architecture PASS. Native JSON/log의 정확 bytes는 artifact-manifest.json으로 대사한다. 고객 관측·운영 DB·배포·Next/browser 완료를 주장하지 않는다. 새 단위 parser/원장 소비는 다음 작업이며 이 보존 commit이 해당 기능 완료를 뜻하지 않는다.
