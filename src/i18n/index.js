/**
 * 잔별의 말 — 화면 문구를 한국어·영어·일본어로
 * ---------------------------------------------------------------
 * 화면에 보이는 글은 모두 여기 사전(ko.js · en.js · ja.js)에서 꺼내 씁니다.
 *
 *   t('composer.launch')                    → '별 띄우기' / 'Launch a star' / '星を浮かべる'
 *   t('panel.summary', { stars: 3, warmth: 5 })  → {stars} 같은 자리를 채워서
 *   tx('card.litNights', { n: <b>3</b> })   → 자리에 React 요소(굵은 숫자 등)를 넣을 때
 *
 * 사전의 값은 글자거나, 영어 복수형처럼 숫자에 따라 달라지면 함수입니다.
 *   en: { 'panel.stars': (v) => `${v.n} star${v.n === 1 ? '' : 's'}` }
 *
 * 언어 고르는 순서
 *   1. 사용자가 메뉴에서 직접 고른 말 (localStorage 'jb-lang')
 *   2. 폰·브라우저 언어 (ko → 한국어, ja → 일본어, en → 영어)
 *   3. 그 밖의 말은 영어
 *
 * 사용자가 쓴 별의 내용은 여기서 옮기지 않습니다 — 그건 별 카드의 '번역하기' 몫이에요.
 */

import { cloneElement, isValidElement } from 'react'
import ko from './ko.js'
import en from './en.js'
import ja from './ja.js'

export const LANGS = ['ko', 'en', 'ja']
export const LANG_NAMES = { ko: '한국어', en: 'English', ja: '日本語' }
const DICTS = { ko, en, ja }
const STORE_KEY = 'jb-lang'

function detect() {
  try {
    const saved = localStorage.getItem(STORE_KEY)
    if (LANGS.includes(saved)) return saved
  } catch {
    /* 저장소를 못 쓰는 환경 */
  }
  try {
    const list = navigator.languages?.length ? navigator.languages : [navigator.language]
    for (const raw of list) {
      const code = String(raw || '').toLowerCase().split('-')[0]
      if (LANGS.includes(code)) return code
    }
  } catch {
    /* navigator 가 없는 환경 */
  }
  return 'en'
}

/** 지금 화면 언어 — 'ko' | 'en' | 'ja' */
export const lang = detect()

if (typeof document !== 'undefined') {
  document.documentElement.lang = lang
  // 탭 제목도 화면 언어로 (index.html 의 한국어 제목은 검색·미리보기용으로 그대로 둡니다)
  if (lang !== 'ko') document.title = DICTS[lang]['meta.title'] || document.title
}

/** 메뉴에서 언어를 바꿀 때. 화면 전체를 그 말로 다시 그립니다. */
export function setLang(next) {
  if (!LANGS.includes(next)) return
  try {
    localStorage.setItem(STORE_KEY, next)
  } catch {
    /* 저장 못 해도 이번엔 바뀌게 */
  }
  window.location.reload()
}

function lookup(key) {
  const v = DICTS[lang][key] ?? DICTS.en[key] ?? DICTS.ko[key]
  if (v === undefined) {
    if (import.meta.env?.DEV) console.warn('[잔별 i18n] 없는 문구:', key)
    return key
  }
  return v
}

/** 글자로 옮기기 */
export function t(key, vars = {}) {
  const v = lookup(key)
  const s = typeof v === 'function' ? v(vars) : v
  return String(s).replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m))
}

/** {자리}에 React 요소를 넣어 옮기기 — 배열을 돌려주므로 JSX 안에 바로 둘 수 있어요 */
export function tx(key, vars = {}) {
  const v = lookup(key)
  const plain = {}
  for (const [k, val] of Object.entries(vars)) plain[k] = isValidElement(val) ? Number(val.props?.children) || 0 : val
  const s = typeof v === 'function' ? v(plain) : v
  return String(s)
    .split(/(\{\w+\})/g)
    .filter(Boolean)
    .map((part, i) => {
      const m = part.match(/^\{(\w+)\}$/)
      if (!m || !(m[1] in vars)) return part
      const val = vars[m[1]]
      return isValidElement(val) ? cloneElement(val, { key: `tx${i}` }) : String(val)
    })
}

/** 감정 이름(서버 분류 값은 한국어 그대로)을 화면 언어로 */
export function emotionLabel(name) {
  if (!name) return ''
  const v = DICTS[lang][`emotion.${name}`]
  return v ?? name
}

/** 태그(서버·사전 값은 한국어 그대로)를 화면 언어로 — 감정이면 감정 이름으로 */
export function tagLabel(tag) {
  if (!tag) return ''
  return DICTS[lang][`tag.${tag}`] ?? DICTS[lang][`emotion.${tag}`] ?? tag
}

/** 약관·방침·이야기 주소 — 언어별 문서로 (public/terms.html · terms-en.html · terms-ja.html) */
export function legalPath(doc) {
  return lang === 'ko' ? `/${doc}.html` : `/${doc}-${lang}.html`
}
