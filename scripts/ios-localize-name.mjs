/**
 * 아이폰 홈 화면의 앱 이름을 언어별로
 * ---------------------------------------------------------------
 *   한국어 폰  잔별
 *   영어 폰    Janbyeol
 *   일본어 폰  ジャンビョル
 *
 * iOS 는 en.lproj/InfoPlist.strings 같은 파일이 **Xcode 프로젝트에 등록되어 있어야**
 * 그 말의 이름을 씁니다. 맥 없이 클라우드에서 빌드하므로, Xcode 를 여는 대신
 * 이 스크립트가 프로젝트 파일(project.pbxproj)에 직접 적어 넣습니다.
 * 이미 들어 있는 Main.storyboard(Base.lproj)가 등록된 모양을 그대로 따라 합니다.
 *
 * scripts/ios-ci-prepare.sh 가 부릅니다. 여러 번 돌려도 한 번만 등록됩니다.
 * 바깥 패키지를 쓰지 않습니다 (클라우드 빌드의 npm ci 가 깨지지 않게).
 * (안드로이드는 scripts/cap-patch.mjs 가 res/values-en · values-ja 로 같은 일을 합니다)
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'

const NAMES = { ko: '잔별', en: 'Janbyeol', ja: 'ジャンビョル' }
const PBX = 'ios/App/App.xcodeproj/project.pbxproj'
const APP_DIR = 'ios/App/App'
const GROUP = 'InfoPlist.strings'

if (!existsSync(PBX)) {
  console.log('· ios/ 가 없습니다 — 건너뜁니다')
  process.exit(0)
}

// 1) 언어별 파일 — 매번 새로 써도 됩니다 (이름을 바꾸면 여기만 고치면 돼요)
for (const [code, name] of Object.entries(NAMES)) {
  mkdirSync(`${APP_DIR}/${code}.lproj`, { recursive: true })
  writeFileSync(
    `${APP_DIR}/${code}.lproj/${GROUP}`,
    `/* 홈 화면에 보이는 앱 이름 — scripts/ios-localize-name.mjs */\n` +
      `"CFBundleDisplayName" = "${name}";\n"CFBundleName" = "${name}";\n`
  )
}

// 2) 프로젝트에 등록
let pbx = readFileSync(PBX, 'utf8')
const uuid = () => randomBytes(12).toString('hex').toUpperCase()

/** 표식 줄 바로 뒤에 넣기 — 표식을 못 찾으면 멈춥니다 (모르는 모양의 프로젝트를 망가뜨리지 않게) */
function insertAfter(pattern, text, what) {
  const m = pbx.match(pattern)
  if (!m) throw new Error(`project.pbxproj 에서 ${what} 자리를 찾지 못했습니다`)
  const at = m.index + m[0].length
  pbx = pbx.slice(0, at) + text + pbx.slice(at)
}

if (!pbx.includes(`/* ${GROUP} */ = {`)) {
  const variant = uuid()
  const build = uuid()
  const refs = Object.keys(NAMES).map((code) => ({ code, id: uuid() }))

  insertAfter(
    /\/\* Begin PBXBuildFile section \*\/\n/,
    `\t\t${build} /* ${GROUP} in Resources */ = {isa = PBXBuildFile; fileRef = ${variant} /* ${GROUP} */; };\n`,
    'PBXBuildFile'
  )
  insertAfter(
    /\/\* Begin PBXFileReference section \*\/\n/,
    refs
      .map(
        ({ code, id }) =>
          `\t\t${id} /* ${code} */ = {isa = PBXFileReference; lastKnownFileType = text.plist.strings; name = ${code}; path = ${code}.lproj/${GROUP}; sourceTree = "<group>"; };\n`
      )
      .join(''),
    'PBXFileReference'
  )
  // App 그룹 — Info.plist 바로 아래
  insertAfter(/\n\t+[0-9A-F]{24} \/\* Info\.plist \*\/,\n/, `\t\t\t\t${variant} /* ${GROUP} */,\n`, 'App 그룹(Info.plist)')
  // 앱의 Resources 단계 — Main.storyboard 바로 아래
  insertAfter(
    /\n\t+[0-9A-F]{24} \/\* Main\.storyboard in Resources \*\/,\n/,
    `\t\t\t\t${build} /* ${GROUP} in Resources */,\n`,
    'Resources 빌드 단계'
  )
  const group =
    `\t\t${variant} /* ${GROUP} */ = {\n` +
    `\t\t\tisa = PBXVariantGroup;\n` +
    `\t\t\tchildren = (\n` +
    refs.map(({ code, id }) => `\t\t\t\t${id} /* ${code} */,\n`).join('') +
    `\t\t\t);\n` +
    `\t\t\tname = ${GROUP};\n` +
    `\t\t\tsourceTree = "<group>";\n` +
    `\t\t};\n`
  const end = pbx.indexOf('/* End PBXVariantGroup section */')
  if (end < 0) throw new Error('project.pbxproj 에서 PBXVariantGroup 자리를 찾지 못했습니다')
  pbx = pbx.slice(0, end) + group + pbx.slice(end)
  console.log('✓ 아이폰 앱 이름 — 잔별 · Janbyeol · ジャンビョル')
} else {
  console.log('· 아이폰 앱 이름은 이미 등록되어 있습니다')
}

// 프로젝트가 아는 언어 (앱스토어 '언어' 칸에도 이 목록이 나옵니다)
const regions = pbx.match(/knownRegions = \(\n([\s\S]*?)\t*\);/)
if (regions) {
  const have = new Set([...regions[1].matchAll(/^\s*"?([\w-]+)"?,$/gm)].map((m) => m[1]))
  const add = Object.keys(NAMES).filter((c) => !have.has(c))
  if (add.length) insertAfter(/knownRegions = \(\n/, add.map((c) => `\t\t\t\t${c},\n`).join(''), 'knownRegions')
}

writeFileSync(PBX, pbx)
