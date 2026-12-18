#!/usr/bin/env bash
# ---------------------------------------------------------------
# 잔별 iOS — 클라우드 맥(Codemagic)에서 Xcode 프로젝트를 준비합니다
# ---------------------------------------------------------------
# codemagic.yaml 이 서명·빌드 전에 이 스크립트를 부릅니다.
# 맥이 있다면 손으로 돌려도 같은 결과가 나옵니다:
#     APP_VERSION=1.0.0 BUILD_NUMBER=1 bash scripts/ios-ci-prepare.sh
#
#  1. 웹 화면 빌드 (Supabase 주소는 환경변수 VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)
#  2. ios/ 가 없으면 만들고, 있으면 웹 화면만 새로 담기
#  3. 딥링크·사진 권한 문구 채우기 (scripts/cap-patch.mjs), 언어별 앱 이름 (scripts/ios-localize-name.mjs)
#  4. 아이콘·스플래시 (resources/)
#  5. 버전(1.0.0) 과 빌드 번호(1, 2, 3 …) 넣기
#  6. 아이폰 전용으로 설정 (아이패드용 스크린샷·심사가 필요 없게)
# ---------------------------------------------------------------
set -euo pipefail

APP_VERSION="${APP_VERSION:-1.0.0}"
BUILD_NUMBER="${BUILD_NUMBER:-1}"

if [ -z "${VITE_SUPABASE_URL:-}" ] || [ -z "${VITE_SUPABASE_ANON_KEY:-}" ]; then
  echo "✗ VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY 가 없습니다."
  echo "  Codemagic → 앱 → Environment variables 의 janbyeol_env 그룹에 넣어 주세요."
  exit 1
fi

echo "▸ 웹 화면 빌드"
npm run build

if [ ! -d ios ]; then
  echo "▸ iOS 프로젝트 만들기"
  npx cap add ios
else
  echo "▸ iOS 프로젝트에 웹 화면 담기"
  npx cap sync ios
fi

echo "▸ 딥링크·권한 문구"
node scripts/cap-patch.mjs

echo "▸ 홈 화면 앱 이름 (잔별 · Janbyeol · ジャンビョル)"
node scripts/ios-localize-name.mjs

echo "▸ 아이콘·스플래시"
npx capacitor-assets generate --assetPath resources --ios

echo "▸ 버전 $APP_VERSION ($BUILD_NUMBER)"
PBX=ios/App/App.xcodeproj/project.pbxproj
perl -pi -e "s/MARKETING_VERSION = [^;]+;/MARKETING_VERSION = ${APP_VERSION};/g" "$PBX"
perl -pi -e "s/CURRENT_PROJECT_VERSION = [^;]+;/CURRENT_PROJECT_VERSION = ${BUILD_NUMBER};/g" "$PBX"
grep -E "MARKETING_VERSION|CURRENT_PROJECT_VERSION" "$PBX" | sort -u

echo "▸ 아이폰 전용 (TARGETED_DEVICE_FAMILY = 1)"
# 기본값 "1,2" 는 아이폰+아이패드 앱이라, App Store 가 아이패드 스크린샷과 아이패드 심사를 요구합니다.
# 아이폰 전용으로 내도 아이패드에서는 아이폰 화면 그대로(호환 모드) 설치·사용할 수 있습니다.
perl -pi -e 's/TARGETED_DEVICE_FAMILY = [^;]+;/TARGETED_DEVICE_FAMILY = 1;/g' "$PBX"
grep -E "TARGETED_DEVICE_FAMILY" "$PBX" | sort -u

echo "✓ iOS 프로젝트 준비 끝"
