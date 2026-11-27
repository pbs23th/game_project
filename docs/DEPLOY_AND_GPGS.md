# Cloudflare Pages 배포 및 Google Play Games Services(GPGS) 연동 가이드

## 1. Cloudflare Pages 무료 웹 배포

### 사전 준비
1. `public/privacy.html` 하단의 **개발자 이메일 주소**를 본인 이메일로 수정합니다.
2. 프로젝트 루트에서 프로덕션 빌드를 실행합니다.

```powershell
npm run build
```

빌드가 끝나면 `dist/` 폴더 안에 게임 파일, `privacy.html`, `_headers`가 함께 생성됩니다.

---

### 방법 A. 가장 빠른 배포 (`dist` 폴더 직접 업로드)
1. [Cloudflare Dashboard](https://dash.cloudflare.com/) 로그인 → **Workers & Pages** → **Create** → **Pages** 탭 → **Direct Upload** 선택
2. 프로젝트 이름 입력 (예: `arcade-mini`) → `Create project`
3. 로컬의 `e:\game_project\dist` 폴더를 통째로 드래그 앤 드롭 → **Deploy site**
4. 발급된 주소 확인:
   - 게임 주소: `https://<프로젝트명>.pages.dev`
   - 개인정보처리방침 주소 (Play Console 제출용): `https://<프로젝트명>.pages.dev/privacy.html`

### 방법 B. Git 연결 자동 배포 (추천: 앞으로 수정할 때마다 자동 반영)
1. GitHub 저장소에 현재 프로젝트를 push합니다.
2. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**
3. 저장소 선택 후 빌드 설정 입력:
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. 저장 후 `main` 브랜치에 push할 때마다 자동으로 재배포됩니다.

### Android 앱에 공개 웹 주소 연결 (친구 도전 링크 활성화)
`.env.local` 파일을 만들고 Cloudflare Pages 주소를 넣은 뒤 앱을 빌드합니다.

```env
VITE_PUBLIC_GAME_URL=https://<프로젝트명>.pages.dev
```

---

## 2. Google Play Games Services (GPGS v2) 안드로이드 연동

> **주의**: GPGS v2는 **Android 앱(네이티브)** 전용입니다. 웹 브라우저에서는 동작하지 않으며, 코드([playGames.ts](../src/platforms/playGames.ts))가 웹/미설정 환경에서 자동으로 안전하게 비활성화되도록 구현되어 있습니다.

### 1단계: Google Play Console에서 프로젝트 & 리더보드 생성
1. [Google Play Console](https://play.google.com/console)에서 개발자 계정 등록(\$25, 1회) 후 앱을 생성합니다.
   - 패키지 이름: `com.neverpress.game` (`capacitor.config.json`과 일치)
2. 좌측 메뉴 **Play Games Services → 설정 및 관리 → 구성**에서 새 게임 프로젝트 생성
3. **리더보드** 메뉴에서 7개 게임의 리더보드를 만들고 각각의 ID(`CgkI...`)를 복사합니다.
   - `NEVER PRESS` (높은 점수 우선)
   - `기억력 게임` (높은 숫자 우선 — 맞힌 칸 수)
   - `TIMING STOP` (높은 숫자 우선 — 연속 성공)
   - `1→100 숫자 찾기 (25)` (**낮은 시간 우선**, 밀리초 단위)
   - `과거의 나` (높은 숫자 우선 — 도달 라운드)
   - `중력 손가락` (높은 점수 우선)
   - `즉석 트램펄린` (높은 점수 우선)
4. Play Console 상단에서 **프로젝트 ID (숫자 12자리)**를 복사합니다.
5. **테스터** 메뉴에 본인 Google 계정을 추가합니다. (미출시 상태에서 로그인 테스트 필수)

### 2단계: Capacitor 8 GPGS 플러그인 설치
```powershell
npm install @modbender/capacitor-play-games
npm run android:sync
```

### 3단계: Android 네이티브 설정 추가
1. `android/app/src/main/res/values/strings.xml`에 프로젝트 ID 추가:

```xml
<string name="game_services_project_id">여기에_12자리_숫자_ID</string>
```

2. `android/app/src/main/AndroidManifest.xml`의 `<application>` 태그 안에 메타데이터 추가:

```xml
<meta-data
    android:name="com.google.android.gms.games.APP_ID"
    android:value="@string/game_services_project_id" />
```

### 4단계: `.env.local`에 리더보드 ID 입력 후 동기화
`.env.example`을 복사해 `.env.local`을 만들고 발급받은 ID를 채웁니다.

```env
VITE_PUBLIC_GAME_URL=https://<프로젝트명>.pages.dev
VITE_GPGS_ENABLED=true
VITE_GPGS_LB_NEVER_PRESS=CgkI...
VITE_GPGS_LB_MEMORY=CgkI...
VITE_GPGS_LB_TIMING=CgkI...
VITE_GPGS_LB_SEARCH=CgkI...
VITE_GPGS_LB_ECHO=CgkI...
VITE_GPGS_LB_GRAVITY=CgkI...
VITE_GPGS_LB_BOUNCE=CgkI...
```

그다음 안드로이드 앱을 다시 빌드·동기화하면 설정창에 **Google Play Games · 랭킹 보기** 버튼이 자동으로 나타나고, 게임 종료 시 최고 기록이 자동 제출됩니다.

```powershell
npm run android:sync
```

---

## 3. 웹 버전에서도 랭킹을 쓰고 싶다면?
GPGS v2는 일반 웹 브라우저를 지원하지 않습니다. **웹 + 안드로이드 공용 랭킹**이 필요해지면 **Cloudflare Pages Functions + Cloudflare D1(무료 SQLite DB)** 또는 **Firebase Firestore(무료 구간)**를 붙여 서버비 0원으로 통합 랭킹을 구현할 수 있습니다.
