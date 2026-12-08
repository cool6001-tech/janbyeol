/**
 * 세 사전(ko · en · ja)이 서로 맞는지 확인합니다
 * ---------------------------------------------------------------
 *     npm run i18n:check
 *
 *  · 한쪽에만 있는 키가 없는가
 *  · {n} 같은 자리 이름이 세 말에서 같은가
 *  · 함수로 된 문구(복수형)가 숫자 0 · 1 · 2 에서 모두 글자를 돌려주는가
 *  · 코드에서 부르는 t('키') 가 사전에 다 있는가
 *
 * 문제가 있으면 목록을 보여주고 실패(exit 1)합니다. 빌드 전에 한 번 돌려 주세요.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import ko from '../src/i18n/ko.js'
import en from '../src/i18n/en.js'
import ja from '../src/i18n/ja.js'

const dicts = { ko, en, ja }
const problems = []

const keys = new Set([...Object.keys(ko), ...Object.keys(en), ...Object.keys(ja)])
const holes = (v) => {
  if (typeof v === 'function') {
    const src = String(v)
    return [...src.matchAll(/v\.(\w+)/g)].map((m) => m[1]).sort()
  }
  return [...String(v).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
}

for (const key of keys) {
  for (const [lang, d] of Object.entries(dicts)) {
    if (!(key in d)) problems.push(`[${lang}] 없음: ${key}`)
  }
  // 영어·일본어가 쓰는 자리는 한국어(코드가 채워 주는 값)에도 있어야 합니다.
  // 반대로 한국어에만 있는 자리는 괜찮아요 — 조사(이/가)처럼 한국어에만 필요한 값이 있거든요.
  if (key in ko) {
    const base = new Set(holes(ko[key]))
    for (const lang of ['en', 'ja']) {
      if (!(key in dicts[lang])) continue
      const extra = holes(dicts[lang][key]).filter((h) => !base.has(h))
      if (extra.length) problems.push(`[${lang}] 코드가 채우지 않는 자리: ${key} → {${extra.join(',')}}`)
    }
  }
  for (const [lang, d] of Object.entries(dicts)) {
    const v = d[key]
    if (typeof v !== 'function') continue
    for (const n of [0, 1, 2]) {
      const vars = { n, tag: 'X', when: 'X', title: 'X', stars: n, warmth: n, total: n }
      const out = v(vars)
      if (typeof out !== 'string' || !out || out.includes('undefined')) {
        problems.push(`[${lang}] 함수 문구가 이상함: ${key} (n=${n}) → ${out}`)
      }
    }
  }
}

// 코드에서 부르는 키
function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return name === 'i18n' ? [] : walk(p)
    return /\.(jsx?|mjs)$/.test(name) ? [p] : []
  })
}
const used = new Set()
for (const file of walk('src')) {
  const src = readFileSync(file, 'utf8')
  for (const m of src.matchAll(/\b(?:t|tx|tr)\(\s*['"]([\w.가-힣]+)['"]/g)) used.add(m[1])
}
for (const key of used) if (!(key in ko)) problems.push(`코드에서 부르지만 사전에 없음: ${key}`)

const unused = [...keys].filter((k) => !used.has(k) && !/^(emotion|tag)\./.test(k))
if (unused.length) console.log(`(참고) 코드에서 부르지 않는 키 ${unused.length}개: ${unused.join(', ')}`)

if (problems.length) {
  console.error(`✗ 다국어 사전 문제 ${problems.length}개`)
  for (const p of problems) console.error('  ' + p)
  process.exit(1)
}
console.log(`✓ 다국어 사전 이상 없음 — ${keys.size}개 문구 × ko · en · ja, 코드에서 ${used.size}개 사용`)
