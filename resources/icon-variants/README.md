# 잔별 앱 아이콘 — 두 가지 버전

| 폴더 | 모양 |
|---|---|
| `glow/` | 은은한 빛 테두리 — 가장자리로 갈수록 하늘빛이 번짐 |
| `line/` | 보라→금 그라데이션 선 테두리 (4번) |

## 바꾸는 법

1. 원하는 폴더의 png 네 개를 `resources/` 에 덮어쓰기
   (`icon-background.png` · `icon-foreground.png` · `icon-only.png` · `play-icon-512.png`)
2. PowerShell 에서
   ```
   npm run app:assets
   npm run app:build
   ```
3. 폰에서 잔별을 삭제한 뒤 Android Studio 에서 ▶ (갤럭시가 예전 아이콘을 기억하고 있어서요)

두 버전 모두 갤럭시(배경을 약 96% 보여줌)에 맞춰 만들었습니다.
원형으로 자르는 폰(픽셀 등)에서는 테두리가 거의 보이지 않고 예전 아이콘처럼 보여요.
