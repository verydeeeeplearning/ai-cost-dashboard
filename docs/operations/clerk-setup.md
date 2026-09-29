# Clerk 계정 생성과 설치 안내

**확인일**: 2026-09-28. AI Cost Dashboard의 2B 단계 4-0에 사용하는 절차다. 계정 생성, 약관 동의와 요금제 선택은 사용자가 직접 수행한다. 설치 뒤 에이전트가 환경 변수의 이름과 설정 상태를 확인하고, 로컬 로그인 시험을 실행한다.

## 1. Vercel Marketplace에서 계정 생성

1. [Vercel의 Clerk 설치 페이지](https://vercel.com/marketplace/clerk)를 열고, Vercel에 로그인한다.
2. 'Install'을 선택하고, 팀은 `verydeeeeplearnings-projects`를 선택한다.
3. 계정 선택 화면에서 'Create New Clerk Account'를 선택하고, 표시되는 약관을 확인한 뒤 동의한다. 공식 Marketplace 안내에 따르면, 이 선택은 Clerk 계정이 없으면 새 계정을 생성하는 기본 연동이다.
4. 요금제는 화면에 표시된 무료 요금제를 선택한다. 계획의 이름은 Hobby이며, 현재 Marketplace는 시작 가격을 $0로 안내한다. 실제 요금제 이름과 금액은 설치 화면에서 확인한다.
5. 앱 또는 리소스 이름을 입력하는 화면이 있으면, `ai-cost-dashboard`를 사용한다. 연결 프로젝트도 기존 `ai-cost-dashboard`를 선택한다.
6. 연결 환경을 선택할 수 있으면, Development와 Preview를 선택한다. Production 연결을 요구하는 화면이면, 연결한 뒤 에이전트에게 알려 준다. 운영 환경의 키는 결정 D10에 따라 별도로 확인해야 한다.
7. 설치를 완료하고, 'Open in Clerk'를 선택해 Clerk 대시보드를 연다.

## 2. 로그인 방식 설정

Clerk 대시보드에서 방금 만든 앱을 선택하고, Development 인스턴스를 사용한다. AI Cost Dashboard의 결정 D10은 개발 인스턴스로 내부 서비스를 운영하는 방식이다. 기존 `*.vercel.app` 주소를 사용하며, 도메인 구매나 Production 인스턴스 생성은 이 설치 단계에 포함하지 않는다. Clerk의 일반 운영 배포 절차는 소유 도메인과 운영 인스턴스를 요구하므로, 이 프로젝트의 결정과 구분한다([공식 배포 안내](https://clerk.com/docs/guides/development/deployment/vercel)).

'User & authentication'에서 다음 설정을 적용한다. 이메일 인증 코드는 Clerk가 제공하는 로그인 방식이다([공식 인증 설정 안내](https://clerk.com/docs/guides/configure/auth-strategies/sign-up-sign-in-options)).

| 항목                       | AI Cost Dashboard 설정 |
| -------------------------- | ---------------------- |
| Email                      | 사용                   |
| Email verification code    | 사용                   |
| Email verification link    | 사용하지 않음          |
| Password                   | 사용하지 않음          |
| Google OAuth               | 사용                   |
| GitHub 등 다른 소셜 로그인 | 사용하지 않음          |
| Phone, Username, Passkeys  | 사용하지 않음          |
| Organizations              | 사용하지 않음          |

Organizations는 공식 문서 기준으로 기본값이 비활성화다. 'Organizations Settings'에서 비활성화 상태를 확인하고, 그대로 유지한다([공식 조직 설정 안내](https://clerk.com/docs/guides/organizations/configure)). AI Cost Dashboard의 조직과 역할은 서비스 DB에서 관리한다.

Google OAuth는 'SSO connections → Google'에서 'Enable for sign-up and sign-in'을 켠다. 개발 인스턴스는 Clerk의 기본 인증 설정을 사용할 수 있으므로, 이 단계에서 별도의 Google OAuth 앱을 등록하지 않는다. 'Block email subaddresses'는 기본값을 유지한다. Clerk 운영 인스턴스로 전환할 때는 별도 인증 정보가 필요하다([공식 Google 설정 안내](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/google)).

## 3. 설치 완료 확인

설치와 로그인 설정을 완료하면, 에이전트에게 완료 사실을 알린다. 화면이 안내와 다르면, 계정 생성 또는 설정 화면을 첨부할 수 있다. API 키와 서명 비밀 값은 채팅이나 캡처에 포함하지 않는다. 에이전트는 키 값을 표시하지 않고, 변수 이름, 연결 환경과 개발 키 접두사만 확인한다.

다음 작업은 개발 키를 `.env.platform.local`로 받는 절차, 테스트 사용자 5명 생성, 운영 환경의 키와 웹훅 설정이다. `.env.platform.local`은 저장소에 커밋하지 않는다. 테스트 이메일의 환경 변수는 `PLATFORM_TEST_ADMIN_EMAIL`, `PLATFORM_TEST_EDITOR_EMAIL`, `PLATFORM_TEST_APPROVER_EMAIL`, `PLATFORM_TEST_VIEWER_EMAIL`, `PLATFORM_TEST_OTHER_EDITOR_EMAIL`이다. 운영 환경 변수 변경과 배포는 필요한 사용자 확인을 받은 뒤 수행한다.

## 4. 테스트 사용자 등록

Development 인스턴스의 'Users → Create user'에서 다음 이메일을 1개씩 등록한다. 'Create User' 탭을 사용하며, 'Ignore password policies'와 'Ignore access restrictions'는 선택하지 않는다. 비밀번호는 비워 두고, 필수 오류가 있으면, 'User & authentication → Password'에서 비밀번호 로그인을 끈 뒤 생성한다. 조직 역할은 서비스의 테스트 코드에서 설정한다.

| 시험 용도          | 이메일                                |
| ------------------ | ------------------------------------- |
| 관리자             | `admin+clerk_test@example.com`        |
| 편집자             | `editor+clerk_test@example.com`       |
| 예산 승인자        | `approver+clerk_test@example.com`     |
| 조회자             | `viewer+clerk_test@example.com`       |
| 다른 조직의 편집자 | `other-editor+clerk_test@example.com` |

Clerk 개발 환경은 `+clerk_test` 주소를 시험 이메일로 인식하고, 인증 코드 `424242`를 사용하므로, 실제 메일함이 필요하지 않다. 이 계정은 로컬 권한·초대·저장 시험에 사용한다. Google OAuth의 실제 사용자 로그인은 실제 Google 계정으로 별도 확인한다([공식 시험 이메일 안내](https://clerk.com/docs/guides/development/testing/test-emails-and-phones)).

## 5. Preview 플랫폼 관리자 설정

플랫폼 관리자는 가격 발행자를 부여·회수하는 역할이다. 서비스는 Vercel 환경 변수 PLATFORM_ADMIN_EMAILS와 로그인한 Clerk 계정의 이메일을 대조한다. 기존 조직 관리자와 플랫폼 관리자의 권한은 별개다.

1. Vercel의 ai-cost-dashboard 프로젝트에서 Settings → Environment Variables를 연다.
2. 다음 이름·값·환경으로 변수를 등록하고, Save를 선택한다.
3. Deployments에서 해당 Preview 배포의 Redeploy를 실행한다. 환경 변수는 새 배포에 적용되므로, 저장만으로 기존 배포가 바뀌지는 않는다.
4. 재배포를 마치면 새 배포의 Visit 주소를 연다. 기존 배포의 고정 주소에는 변경한 변수가 반영되지 않는다.
5. 새 주소에서 로그아웃 후 같은 이메일 계정으로 로그인하고, 새로고침한 뒤 /settings/platform을 연다.

| 입력 항목   | 입력할 내용                         |
| ----------- | ----------------------------------- |
| Name        | PLATFORM_ADMIN_EMAILS               |
| Value       | 관리자로 사용할 Clerk 로그인 이메일 |
| Environment | Preview                             |
| 시험용 예시 | admin+clerk_test@example.com        |

실제 Google 계정으로 관리하려면 해당 Clerk 계정의 이메일을 사용한다. 관리자가 여러 명이면 이메일을 쉼표로 구분한다. 새 로그인 세션의 POST /api/me가 환경 관리자 역할을 DB에 반영하고, 같은 역할의 중복 감사는 만들지 않는다.

변수 추가와 재배포의 일반 절차는 [Vercel 환경 변수 안내](https://vercel.com/docs/environment-variables/managing-environment-variables)를 따른다. 실제 Google 로그인은 사용자가 직접 확인한다. 에이전트에게 설정을 맡기려면 적용할 이메일과 Preview 등록을 승인해야 하며, API 키나 비밀번호는 전달하지 않는다.
