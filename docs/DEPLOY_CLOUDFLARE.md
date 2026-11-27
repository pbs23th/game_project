# Cloudflare Pages + D1 무료 웹 배포 및 랭킹 연결 가이드

> 서버 유지비 0원으로 **웹 게임 배포 + PWA 홈 화면 앱 설치 + 실시간 Top 50 랭킹**을 한 번에 운영하는 방법입니다.

---

## 1. Cloudflare Pages 배포 (추천: Git 연결 — Functions 자동 활성화)

> **중요**: `functions/api/leaderboard.ts` (랭킹 API)가 동작하려면 **Git 연결 배포** 또는 **Wrangler CLI 배포**를 사용해야 합니다. (대시보드 `dist` 폴더만 직접 업로드하면 정적 게임과 PWA는 동작하지만 `/api/leaderboard` 함수는 포함되지 않습니다.)

### 방법 A. GitHub 연결 자동 배포 (가장 간편)
1. 이 프로젝트를 GitHub 저장소에 push합니다.
2. [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**
3. 저장소 선택 후 빌드 설정 입력:
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. **Save and Deploy** 클릭 → `https://<프로젝트명>.pages.dev` 주소 발급 완료!

### 방법 B. 로컬에서 Wrangler CLI로 바로 배포 (GitHub 없이 가능)
```powershell
npm run build
npx wrangler pages deploy dist --project-name=arcade-mini
```

---

## 2. Cloudflare D1 무료 랭킹 DB 연결 (3분 완료)

### 1) D1 데이터베이스 생성
Cloudflare Dashboard → **Storage & Databases** → **D1 SQL Database** → **Create**
- Database name: `arcade-mini-db`

### 2) 테이블 생성 (SQL 실행)
생성된 `arcade-mini-db`의 **Console** 탭에 `migrations/0001_leaderboard.sql` 내용을 그대로 붙여 넣고 **Execute** 클릭:

```sql
CREATE TABLE IF NOT EXISTS leaderboard_scores (
  game TEXT NOT NULL,
  player_id TEXT NOT NULL,
  nickname TEXT NOT NULL,
  score INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (game, player_id)
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_game_desc
  ON leaderboard_scores (game, score DESC, updated_at ASC);

CREATE INDEX IF NOT EXISTS idx_leaderboard_game_asc
  ON leaderboard_scores (game, score ASC, updated_at ASC);
```

### 3) Pages 프로젝트에 DB 바인딩
1. Cloudflare Dashboard → **Workers & Pages** → 내 `arcade-mini` 프로젝트 → **Settings** → **Bindings**
2. **Add** → **D1 database** 선택:
   - **Variable name**: `DB` *(반드시 대문자 `DB`)*
   - **D1 database**: `arcade-mini-db`
3. **Save** 후 한 번 다시 배포(**Retry deployment** 또는 `git push`)하면 즉시 상단 **랭킹** 버튼에서 실시간 Top 50이 활성화됩니다!

---

## 3. PWA 홈 화면 앱 설치 확인
배포된 `https://<프로젝트명>.pages.dev` 주소를 스마트폰 브라우저에서 열면:
- **Android Chrome**: 우측 메뉴 → **홈 화면에 추가 / 앱 설치**
- **iPhone Safari**: 하단 공유 버튼 → **홈 화면에 추가**

홈 화면 아이콘으로 실행하면 브라우저 주소창 없이 **전체화면 앱처럼** 실행됩니다.
