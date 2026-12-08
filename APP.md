# 잔별 앱 (Capacitor) — 만들고 올리는 순서

웹(janbyeol.com)과 **같은 코드**로 안드로이드·iOS 앱을 만듭니다.
앱은 화면 파일을 폰 안에 담고(`dist/`), 데이터는 웹과 같은 Supabase를 씁니다.

```
src/lib/platform.js     지금 앱인지 웹인지, 바깥 주소(janbyeol.com), 딥링크 주소
src/lib/native.js       앱에서만: 소셜 로그인 복귀 · 공유창 · 진동 · 바깥 링크 열기
capacitor.config.json   앱 ID com.janbyeol.app, 이름 잔별, 밤하늘 배경색
scripts/cap-patch.mjs   네이티브 프로젝트에 딥링크·권한 문구를 채워 넣기
scripts/make-app-resources.py   1024 아이콘·스플래시·플레이 그래픽 원본 (resources/)
```

브라우저에서는 바뀐 동작이 없습니다. 웹 배포(Vercel)는 예전처럼 하면 됩니다.

---

## 0. 한 번만 준비

| 무엇 | 왜 |
|---|---|
| **Node 22 이상** (`node -v`) | Capacitor 8 이 요구합니다 |
| **Android Studio** (윈도우 OK) | 안드로이드 빌드·서명 |
| **Codemagic 개인 계정** (무료, 매달 맥 빌드 500분) | 맥 없이 iOS 빌드 — `codemagic.yaml` |
| 구글 플레이 콘솔 개인 계정 ($25, 한 번) | |
| Apple Developer Program 개인 ($99/년) | |

### Supabase 대시보드 (꼭!)

1. **Authentication → URL Configuration → Redirect URLs** 에 추가
   `com.janbyeol.app://auth`
   (없으면 앱에서 카카오·구글 연결 후 앱으로 돌아오지 못합니다)
2. **Authentication → Providers → Apple** 켜기 — iOS 앱의 "애플로 지키기" 버튼용
   - Apple Developer → Identifiers 에서 **Services ID** 생성 (예: `com.janbyeol.web`), Sign in with Apple 켜고
     Return URL 에 `https://<프로젝트>.supabase.co/auth/v1/callback`
   - Keys 에서 Sign in with Apple 키(.p8) 생성 → Supabase 에 Team ID · Key ID · Services ID · 키 입력
   - 앱스토어 심사지침 4.8: 카카오·구글 로그인을 두면 애플 로그인도 있어야 합니다.
     버튼은 아이폰 앱에서만 보입니다.
   - 웹 방식(브라우저 시트)으로 로그인하므로 Xcode 의 Sign in with Apple capability 는 필요 없습니다.

카카오·구글 개발자 콘솔은 바꿀 것이 없습니다 (돌아오는 곳이 여전히 supabase.co 라서).

---

## 1. 처음 한 번 — 네이티브 프로젝트 만들기

```bash
npm install
npx cap add android
npm run app:patch          # 딥링크 넣기
npm run app:assets         # 아이콘·스플래시 전 크기 생성 (resources/ 원본 사용)
npm run app:android        # 빌드 → Android Studio 열림
```

iOS 는 손으로 만들 필요가 없습니다. 클라우드 맥이 빌드할 때마다
`scripts/ios-ci-prepare.sh` 로 `ios/` 를 만들어 씁니다 (아래 4번).

`android/` 폴더는 git 에 올립니다 (Capacitor 권장).
`.env.local` 이 있어야 빌드된 앱이 Supabase 에 닿습니다.

## 2. 코드를 고친 뒤에는 매번

```bash
npm run app:build          # vite build + cap sync
```

그다음 Android Studio / Xcode 에서 실행. 폰을 USB 로 연결하면 실기기 테스트가 됩니다.

### 실기기에서 꼭 확인할 것

- [ ] 별 띄우기 → 진동 한 번
- [ ] 카카오로 지키기 → 브라우저 시트가 열리고 → 끝나면 **앱으로 돌아와** 계정이 이어짐
- [ ] 구글로 지키기 (같은 확인)
- [ ] (아이폰) 애플로 지키기
- [ ] 별 공유 → 공유창 → 카톡에 `janbyeol.com/s/...` 링크가 감
- [ ] 카드 이미지·영상 공유 → 인스타 스토리로 넘어감
- [ ] 이용약관·개인정보처리방침·잔별 이야기 → 브라우저 시트로 열림
- [ ] 사진 붙여 별 띄우기 (사진첩·카메라 권한 문구가 뜸)
- [ ] 계정 지우기 · 신고 · 그만 보기

---

## 3. 구글 플레이

1. Android Studio → **Build → Generate Signed App Bundle** → 새 키스토어 생성
   ⚠️ 키스토어 파일과 비밀번호는 **절대 잃어버리면 안 됩니다**. git 밖 안전한 곳에 백업.
2. 플레이 콘솔 → 앱 만들기 → `app-release.aab` 업로드
3. **비공개 테스트 트랙**에 테스터 12명 이상 → **14일 연속** 유지 (개인 계정 필수 조건)
   - 테스트 중 업데이트를 한 번 이상 올리면 프로덕션 신청 때 유리합니다
     (`android/app/build.gradle` 의 `versionCode` +1, `versionName` 변경)
4. 14일 뒤 → 프로덕션 액세스 신청 (검토 약 7일)

스토어 등록에 필요한 것: 아이콘 512 (`public/icon-512.png`), 그래픽 이미지 1024×500 (`resources/play-feature.png`),
휴대폰 스크린샷 2장 이상, 개인정보처리방침 URL `https://janbyeol.com/privacy`,
데이터 보안 양식(이메일·이름·사진·사용자 콘텐츠 수집, 계정 삭제 URL), 콘텐츠 등급 설문, 타겟 연령.

## 4. 애플 앱스토어 (맥 없이 — Codemagic)

윈도우 노트북에서는 웹 설정만 합니다. 빌드·서명·업로드는 Codemagic 의 클라우드 맥이 합니다.

### 4-1. 애플 쪽 (developer.apple.com · appstoreconnect.apple.com)

1. **Apple Developer Program 개인 가입** ($99/년). 승인까지 보통 하루~이틀.
2. developer.apple.com → Certificates, Identifiers & Profiles → **Identifiers → +**
   → App IDs → App → Bundle ID **Explicit** `com.janbyeol.app`, 설명 `Janbyeol`
3. App Store Connect → **앱 → + 신규 앱**
   플랫폼 iOS · 이름 `잔별` · 기본 언어 한국어 · 번들 ID `com.janbyeol.app` · SKU `janbyeol`
4. App Store Connect → **사용자 및 액세스 → 통합 → App Store Connect API**
   → 팀 키 생성 (이름 `codemagic`, 권한 **App Manager**)
   → **Issuer ID**, **Key ID** 를 적어 두고 **.p8 파일 내려받기** (한 번만 받을 수 있어요)
5. **비즈니스 → 규정 준수 → 대한민국 법률** 에 연락처 입력 (한국 개발자 필수)

### 4-2. 서명 키 만들기 (내 노트북)

```bash
npm run ios:cert-key
```
`C:\Users\<나>\janbyeol-keys\ios_distribution_private_key.pem` 이 생깁니다.
프로젝트 폴더 **바깥**이라 git 에 올라가지 않습니다. 백업해 두세요.

### 4-3. Codemagic (codemagic.io)

1. **GitHub 로 가입** → 개인 계정 그대로 사용 (팀을 만들면 무료 500분이 없어집니다)
2. **Integrations → Developer Portal → Connect** → 4-1 의 API 키 등록
   - 이름: **`janbyeol-asc`** (codemagic.yaml 과 같아야 함)
   - Issuer ID · Key ID · .p8 파일
3. **Add application** → GitHub → `cool6001-tech/janbyeol` → 프로젝트 타입 **Other** (codemagic.yaml 사용)
4. 앱 → **Environment variables** → 그룹 이름 **`janbyeol_env`**, 모두 **Secret** 체크
   | 이름 | 값 |
   |---|---|
   | `VITE_SUPABASE_URL` | `.env.local` 과 같은 값 |
   | `VITE_SUPABASE_ANON_KEY` | `.env.local` 과 같은 값 |
   | `CERTIFICATE_PRIVATE_KEY` | 4-2 의 .pem 파일 내용 **전체** (BEGIN ~ END 줄 포함) |
5. 코드를 GitHub 에 push (`codemagic.yaml` 이 저장소 맨 위에 있어야 합니다)
6. **Start new build** → 브랜치 `main` → 워크플로 **잔별 iOS → TestFlight**

빌드는 15~25분. 끝나면 App Store Connect → TestFlight 에 빌드가 올라옵니다
(애플 처리에 10~30분 더 걸려요). 첫 빌드 때 배포 인증서와 프로파일이 애플 계정에 자동으로 만들어집니다.

### 4-4. 확인하고 심사 제출

1. 아이폰에 **TestFlight** 앱 설치 → App Store Connect 의 TestFlight → 내부 테스터에 나를 추가
   (아이폰이 없으면 지인 아이폰을 외부 테스터로)
2. 실기기 확인 목록(2번)을 아이폰에서 한 번 — 특히 **애플로 지키기**
3. 앱 페이지 채우기: 스크린샷(6.9인치), 설명, 키워드, 개인정보처리방침 URL
   `https://janbyeol.com/privacy`, 개인정보 라벨, 연령 등급
4. 빌드 선택 → **심사에 제출**

심사 메모(App Review Information)에 이렇게 적어두면 좋습니다:
> 로그인 없이 바로 사용할 수 있습니다(익명 계정). 신고·차단은 각 글의 ⋯ 버튼,
> 계정 삭제는 내 성단 화면 맨 아래 「계정 지우기」에 있습니다.

### 새 버전을 낼 때

`codemagic.yaml` 의 `APP_VERSION` 을 올리고(1.0.0 → 1.0.1) push → Start new build.
빌드 번호는 Codemagic 이 알아서 올립니다.

### 빌드가 실패하면

Codemagic 빌드 화면에서 빨간 단계를 펼쳐 마지막 20줄을 복사해 오세요.
자주 나는 것:
- `VITE_SUPABASE_URL ... 가 없습니다` → 4-3 의 4번 그룹 이름 확인
- `No matching profiles` / `bundle identifier` → 4-1 의 2번 Bundle ID 확인
- `integration ... not found` → Developer Portal 키 이름이 `janbyeol-asc` 인지

---

## 다음에 더하면 좋은 것

- **푸시 알림** — "누군가 당신의 별에 온기를 전했어요". Firebase(FCM) + APNs 키 + Supabase 함수가 필요합니다.
- **유니버설 링크** — 카톡에서 `janbyeol.com/s/...` 를 누르면 앱이 바로 열리게
  (`public/.well-known/apple-app-site-association`, `assetlinks.json`)
- 안드로이드 뒤로가기 버튼 → 열린 카드 닫기
