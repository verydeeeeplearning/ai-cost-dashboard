# 2C Private Blob 설치 안내

**확인일**: 2026-09-29. 이 문서는 2C 단계 2의 DEP06·D6 준비 안내다. 설치·연결은 미완료이며, 단계 1의 운영 확인과 설정 변경 승인을 받은 뒤 진행한다. 근거와 고객 청구 원문은 비공개 저장소에 보관한다.

## 생성할 저장소와 연결 범위

| 권장 이름                     | 접근 방식 | 연결 프로젝트       | 연결 환경            |
| ----------------------------- | --------- | ------------------- | -------------------- |
| `ai-cost-evidence-production` | Private   | `ai-cost-dashboard` | Production           |
| `ai-cost-evidence-preview`    | Private   | `ai-cost-dashboard` | Preview, Development |

두 저장소의 구분은 2C 계획의 환경 분리 정책이다. 실제 생성한 이름과 지역, 연결 환경을 기록한다. 로컬 개발은 미리보기 시험 자료를 사용하며, 운영 자료를 로컬 시험 입력으로 사용하지 않는다.

## 화면에서 수행할 순서

1. Vercel에서 `ai-cost-dashboard` 프로젝트의 Storage를 연다.
2. Create Storage에서 Blob을 선택하고, Continue를 선택한다.
3. 접근 방식을 Private으로 설정하고, 첫 번째 저장소를 생성한다.
4. 프로젝트 연결 화면에서 Production을 대상으로 지정한다.
5. 두 번째 저장소도 Private으로 생성하고, Preview·Development를 대상으로 지정한다.
6. 두 저장소의 접근 방식과 프로젝트 연결 환경을 확인한다. 약관 동의·계정·결제 화면이 있으면 사용자가 직접 처리한다.

Storage에서 Blob을 생성하고, Private을 선택하는 절차는 [공식 Private Blob 안내](https://vercel.com/docs/vercel-blob/private-storage)를 따른다. 생성·프로젝트 연결 화면의 위치나 선택 항목이 다르면 해당 설정 화면을 확인한다. 키·토큰 값이 포함된 화면은 확인 자료로 전달하지 않는다.

## 인증과 환경 변수 확인

현재 공식 문서는 Vercel 배포에서 OIDC와 `BLOB_STORE_ID`를 기본 인증으로 안내하고, 외부 실행에는 `BLOB_READ_WRITE_TOKEN`도 지원한다. 계획의 장기 토큰 방식과 실제 연결 화면을 대조해 지원하는 SDK·변수 이름을 확인한다. 이름과 대상 환경만 기록하며, `VERCEL_OIDC_TOKEN`이나 장기 토큰의 값을 출력하지 않는다. [Private Blob 인증](https://vercel.com/docs/vercel-blob/private-storage)

서버는 해당 환경에 연결한 Private 저장소만 사용해야 한다. 사용자에게는 근거 ID를 반환하고, 앱의 권한 확인을 거친 파일 응답은 no-store로 제공한다. 실제 익명 접근 거부·서버 읽기·다른 조직 차단은 단계 2 구현 뒤에 시험하며, 설치 화면만으로 통과 처리하지 않는다.

## Hobby 사용량과 비용

2026-09-29에 확인한 Hobby 제공량은 저장 용량 1GB/month, Simple Operations 10,000회, Advanced Operations 2,000회, Blob Data Transfer 10GB다. Hobby 제공량 안에서는 무료이며, 한도를 초과하면 추가 비용 청구 대신 Blob 접근이 중단된다. 저장소 2개를 생성해도 사용량 제공량이 2배가 되는 것으로 해석하지 않는다. 실제 팀의 사용량·지역·요금 안내는 설치 화면에서 확인한다. [Blob 요금과 사용량](https://vercel.com/docs/vercel-blob/usage-and-pricing)

Private 파일 전달은 함수에서 저장소를 읽고, 사용자에게 파일을 반환하는 경로를 사용하므로, 함수·전송 사용량도 함께 확인한다. 가격·계약·청구 원문은 내부 파일·조직 한도를 적용한다. 요금제 변경과 미사용 파일의 영구 삭제는 사용자가 결정하며, 발행·확정에 연결한 근거는 보존한다. [Private 전달 비용](https://vercel.com/docs/vercel-blob/usage-and-pricing)

## 설치 완료 뒤의 확인

사용자는 저장소 2개의 이름·Private 상태·연결 환경과 '설치·연결 완료' 여부만 알려준다. 에이전트는 승인한 범위에서 변수 이름·실제 환경 분리와 앱의 읽기·쓰기·익명 거부를 확인한다. 계정·설정·실제 시험을 마친 뒤 DEP06을 완료하며, Blob 주소나 비밀 값을 채팅으로 전달하지 않는다.
