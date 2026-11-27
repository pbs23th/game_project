# NEVER PRESS Android

Capacitor는 `dist`의 웹 빌드를 앱 안에 묶는다. 게임 진행과 로컬 기록은 인터넷 연결 없이 사용할 수 있다. 앱 ID는 `com.neverpress.game`이고 최소 Android 버전은 API 24다.

## Windows 디버그 APK 빌드

Node.js 22 이상, JDK 21, Android SDK 플랫폼 36과 Build Tools 35.0.0이 필요하다. `JAVA_HOME`과 `ANDROID_HOME`을 설정한 PowerShell에서 다음을 실행한다.

```powershell
npm.cmd ci
npm.cmd run android:apk
```

이 체크아웃에 설치된 도구를 사용하는 경우 빌드 전에 다음 환경 변수를 설정한다.

```powershell
$env:JAVA_HOME = (Get-ChildItem .android-tools/jdk -Directory | Select-Object -First 1).FullName
$env:ANDROID_HOME = Join-Path $PWD '.android-tools/sdk'
$env:GRADLE_USER_HOME = Join-Path $PWD '.android-tools/gradle'
$env:ANDROID_USER_HOME = Join-Path $PWD '.android-tools/user'
```

Windows에서 Gradle이 캐시 폴더를 이동하지 못하면 C 드라이브의 새 임시 캐시를 사용한다. 이 체크아웃에서 기존 Gradle 배포본과 의존성은 아래처럼 재사용할 수 있다.

```powershell
npm.cmd run android:sync
$env:GRADLE_RO_DEP_CACHE = Join-Path $PWD '.android-tools/gradle/caches'
$env:GRADLE_USER_HOME = Join-Path ([IO.Path]::GetTempPath()) ('never-press-gradle-' + [guid]::NewGuid().ToString('N'))
$gradle = (Get-ChildItem .android-tools/gradle/wrapper/dists -Filter gradle.bat -Recurse -File | Select-Object -First 1).FullName
& $gradle -p android --no-daemon --no-watch-fs --max-workers=2 '-Dorg.gradle.internal.instrumentation.agent=false' assembleDebug
```

APK는 `android/app/build/outputs/apk/debug/app-debug.apk`에 생성된다. 디버그 APK는 기기에 직접 설치해 테스트할 수 있다. 스토어에 배포하려면 별도로 출시 서명과 AAB가 필요하다.

## 앱에서 확인할 기능

- 비행기 모드에서 앱을 열고 한 판을 끝낸 뒤, 재실행해 최고 기록을 확인한다.
- 화면 회전과 백그라운드 복귀 후 제한 시간, 터치, 화면 여백을 확인한다.
- 결과 점수와 CSV·JSON 기록을 Android 공유 메뉴에서 선택할 수 있는지 확인한다.
- 공개 웹 주소가 정해지면 빌드 전에 `VITE_PUBLIC_GAME_URL`에 그 HTTPS 주소를 지정한다. 그러면 앱의 결과 화면에서 친구 도전 링크를 보낼 수 있다.
