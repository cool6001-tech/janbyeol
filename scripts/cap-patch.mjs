/**
 * 네이티브 프로젝트에 잔별이 필요한 설정을 채워 넣습니다.
 * ---------------------------------------------------------------
 * `npx cap add android` / `npx cap add ios` 를 한 뒤 한 번 실행하세요:
 *     npm run app:patch
 * 여러 번 실행해도 같은 내용을 두 번 넣지 않습니다.
 *
 * 하는 일
 *   안드로이드  com.janbyeol.app://  딥링크 (소셜 로그인 복귀)
 *              홈 화면 앱 이름 — 영어 폰 Janbyeol · 일본어 폰 ジャンビョル
 *   iOS        같은 딥링크 + 사진·카메라 사용 문구 + 수출 규정(암호화) 답변
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const SCHEME = 'com.janbyeol.app'
let touched = 0

/* ---------- 안드로이드 ---------- */
const manifest = 'android/app/src/main/AndroidManifest.xml'
if (existsSync(manifest)) {
  let xml = readFileSync(manifest, 'utf8')
  if (!xml.includes(`android:scheme="${SCHEME}"`)) {
    const filter = `
            <!-- 잔별: 소셜 로그인을 마치고 앱으로 돌아오는 길 (scripts/cap-patch.mjs) -->
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="${SCHEME}" android:host="auth" />
            </intent-filter>
`
    // MainActivity 의 첫 </activity> 앞에 넣습니다
    const i = xml.indexOf('</activity>')
    if (i < 0) throw new Error('AndroidManifest.xml 에서 </activity> 를 찾지 못했습니다.')
    xml = xml.slice(0, i) + '    ' + filter.trimStart() + '        ' + xml.slice(i)
    writeFileSync(manifest, xml)
    touched++
    console.log('✓ 안드로이드 딥링크를 넣었습니다')
  } else {
    console.log('· 안드로이드 딥링크는 이미 있습니다')
  }
} else {
  console.log('· android/ 가 없습니다 (npx cap add android 먼저)')
}

/* ---------- 안드로이드 — 언어별 앱 이름 ---------- */
const APP_NAMES = { en: 'Janbyeol', ja: 'ジャンビョル' } // 기본(values)은 '잔별'
if (existsSync('android/app/src/main/res')) {
  for (const [code, name] of Object.entries(APP_NAMES)) {
    const dir = `android/app/src/main/res/values-${code}`
    const file = `${dir}/strings.xml`
    const xml = `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">${name}</string>
    <string name="title_activity_main">${name}</string>
</resources>
`
    if (existsSync(file) && readFileSync(file, 'utf8') === xml) continue
    mkdirSync(dir, { recursive: true })
    writeFileSync(file, xml)
    touched++
    console.log(`✓ 안드로이드 앱 이름 (${code}): ${name}`)
  }
}

/* ---------- iOS ---------- */
const plist = 'ios/App/App/Info.plist'
if (existsSync(plist)) {
  let p = readFileSync(plist, 'utf8')
  const add = (key, block) => {
    if (p.includes(`<key>${key}</key>`)) return false
    const end = p.lastIndexOf('</dict>')
    p = p.slice(0, end) + block + p.slice(end)
    return true
  }
  const changed = [
    add(
      'CFBundleURLTypes',
      `\t<key>CFBundleURLTypes</key>
\t<array>
\t\t<dict>
\t\t\t<key>CFBundleURLName</key>
\t\t\t<string>${SCHEME}</string>
\t\t\t<key>CFBundleURLSchemes</key>
\t\t\t<array>
\t\t\t\t<string>${SCHEME}</string>
\t\t\t</array>
\t\t</dict>
\t</array>
`
    ),
    add(
      'NSPhotoLibraryUsageDescription',
      `\t<key>NSPhotoLibraryUsageDescription</key>
\t<string>잔별에 함께 띄울 사진을 고르기 위해 사진첩에 접근합니다.</string>
`
    ),
    add(
      'NSCameraUsageDescription',
      `\t<key>NSCameraUsageDescription</key>
\t<string>잔별에 함께 띄울 사진을 바로 찍기 위해 카메라를 사용합니다.</string>
`
    ),
    add(
      'NSPhotoLibraryAddUsageDescription',
      `\t<key>NSPhotoLibraryAddUsageDescription</key>
\t<string>잔별 카드 이미지와 영상을 사진첩에 저장합니다.</string>
`
    ),
    // HTTPS 외의 암호화를 쓰지 않으므로 '수출 규정 문서'가 필요 없습니다
    add(
      'ITSAppUsesNonExemptEncryption',
      `\t<key>ITSAppUsesNonExemptEncryption</key>
\t<false/>
`
    ),
  ].some(Boolean)
  if (changed) {
    writeFileSync(plist, p)
    touched++
    console.log('✓ iOS Info.plist 를 채웠습니다')
  } else {
    console.log('· iOS Info.plist 는 이미 채워져 있습니다')
  }
} else {
  console.log('· ios/ 가 없습니다 (맥에서 npx cap add ios 먼저)')
}

if (touched) console.log('\n끝났습니다. 이제 npm run app:build 로 웹 화면을 앱에 담으세요.')
