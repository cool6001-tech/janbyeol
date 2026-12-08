/**
 * 오늘의 잔별 카드 그리기 — 1080x1350 (인스타 세로 4:5)
 * ---------------------------------------------------------------
 * daily-instagram.mjs 와 개별 별 공유 썸네일이 같은 그림을 씁니다.
 * 혼자 돌려보려면:  node scripts/lib/card.mjs
 */

import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
// 브라우저 카드와 같은 초대·같은 QR (src/lib/join-qr.js)
import { JOIN_LABEL, drawQr } from '../../src/lib/join-qr.js'
// 화면과 같은 사전 — 카드 속 짧은 글자(감정 · 온기 · 초대)를 공유한 사람의 말로
import en from '../../src/i18n/en.js'
import ja from '../../src/i18n/ja.js'

const DICTS = { en, ja }
const LANGS = ['ko', 'en', 'ja']
export const cardLang = (l) => (LANGS.includes(l) ? l : 'ko')

/** 카드에 들어가는 짧은 글자들 — 한국어는 예전 그대로 */
function labels(lang) {
  if (lang === 'ko') return { brand: '잔별', join: JOIN_LABEL, warmth: (n) => `온기 ${n}`, emotion: (e) => e }
  const d = DICTS[lang]
  return {
    brand: d.brand,
    join: d['cardimg.join'],
    warmth: (n) => `${d['card.warmth']} ${n}`,
    emotion: (e) => d[`emotion.${e}`] || e,
  }
}

/*
 * 글꼴 — 한 이름에 한국어 글꼴을 먼저, 일본어 글꼴을 뒤에 둡니다.
 * 한국어 서브셋에는 가나·한자가 없어서, 일본어로 쓴 별은 뒤의 글꼴로 그려집니다.
 * (예전엔 일본어 별의 미리보기가 □□□ 로 나왔어요)
 */
const SERIF = 'Gowun, GowunJP, serif'
const SANS = 'NotoKR, NotoJP, sans-serif'

/* 마음의 색 — src/lib/emotionColor.js 와 같은 값 */
const EMOTION_COLORS = {
  기쁨: [255, 226, 150],
  평온: [170, 232, 214],
  그리움: [246, 184, 212],
  슬픔: [140, 178, 255],
  고독: [184, 164, 255],
  피로: [226, 204, 176],
  불안: [255, 158, 140],
  일상: [222, 230, 248],
}

export function registerFonts() {
  // ⚠️ 한글 폰트를 등록하지 않으면 글자가 전부 □□□ 로 나옵니다.
  //    캔버스는 브라우저가 아니라서 웹폰트를 못 불러옵니다.
  //
  // 가장 확실한 방법: 폰트 파일을 저장소에 함께 넣어두기
  //    assets/fonts/GowunBatang-Regular.ttf   (fonts.google.com/specimen/Gowun+Batang)
  //    assets/fonts/NotoSansKR-Light.ttf      (fonts.google.com/noto/specimen/Noto+Sans+KR)
  // 둘 다 OFL 라이선스라 상업적으로 써도 됩니다.
  // 저장소의 assets/fonts 를 먼저 봅니다. 없으면 시스템 폰트로 버팁니다.
  const here = path.dirname(fileURLToPath(import.meta.url))
  const dirs = [
    path.join(here, '..', '..', 'assets', 'fonts'), // 이 파일 기준 (서버리스 함수에서도 맞음)
    path.join(process.cwd(), 'assets', 'fonts'), // 저장소 루트에서 실행할 때
  ]
  const at = (name) => dirs.map((d) => path.join(d, name))

  const candidates = {
    Gowun: [
      ...at('GowunBatang-Regular.ttf'), // 화면과 같은 글꼴을 직접 넣었다면 이게 먼저
      ...at('JanbyeolSerif-KR.otf'), // 같이 들어 있는 서브셋
      '/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc', // 리눅스 대체
      '/System/Library/Fonts/AppleSDGothicNeo.ttc', // 맥 대체
    ],
    NotoKR: [
      ...at('NotoSansKR-Light.ttf'),
      ...at('JanbyeolSans-KR.otf'),
      '/usr/share/fonts/opentype/noto/NotoSansCJK-Light.ttc',
      '/System/Library/Fonts/AppleSDGothicNeo.ttc',
    ],
    // 일본어로 쓴 별을 위한 뒷받침 (가나 + 자주 쓰는 한자 6,356자 — subset-fonts.py)
    GowunJP: [...at('JanbyeolSerif-JP.otf'), '/System/Library/Fonts/ヒラギノ明朝 ProN.ttc'],
    NotoJP: [...at('JanbyeolSans-JP.otf'), '/System/Library/Fonts/ヒラギノ角ゴシック W3.ttc'],
  }

  for (const [alias, paths] of Object.entries(candidates)) {
    const found = paths.find((p) => {
      try {
        return GlobalFonts.registerFromPath(p, alias)
      } catch {
        return false
      }
    })
    if (!found) {
      console.warn(
        `[잔별] '${alias}' 한글 폰트를 찾지 못했습니다. ` +
          `assets/fonts/ 를 확인해주세요 — 없으면 카드 글자가 전부 □□□ 로 나옵니다. ` +
          `python3 scripts/subset-fonts.py 로 다시 만들 수 있습니다.`
      )
    }
  }
}

export function wrapKorean(ctx, text, maxWidth) {
  // 한국어는 단어 사이 공백이 드물어 글자 단위로 끊습니다.
  const lines = []
  let line = ''
  for (const ch of text) {
    if (ch === '\n') {
      lines.push(line)
      line = ''
      continue
    }
    const next = line + ch
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line)
      line = ch
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

/**
 * 띄어 쓰는 말(영어 등)은 낱말 단위로 끊습니다 — 글자 단위로 끊으면 'unusu / ally' 처럼 갈라져요.
 * 한글이 들어 있으면 예전과 똑같이 글자 단위로(wrapKorean), 띄어쓰기 없는 일본어도 글자 단위로 끊깁니다.
 */
export function wrapText(ctx, text, maxWidth) {
  if (/[가-힣]/.test(text) || !/[A-Za-z]/.test(text)) return wrapKorean(ctx, text, maxWidth)
  const lines = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const pieces = ctx.measureText(word).width > maxWidth ? wrapKorean(ctx, word, maxWidth) : [word]
      for (const piece of pieces) {
        const next = line ? `${line} ${piece}` : piece
        if (ctx.measureText(next).width > maxWidth && line) {
          lines.push(line)
          line = piece
        } else line = next
      }
    }
    lines.push(line)
  }
  return lines
}

/**
 * @param star  { id, text, warmth, emotion }
 * @param lang  'ko' | 'en' | 'ja' — 카드 속 짧은 글자의 말. 별의 글은 쓴 그대로 둡니다.
 */
export function drawCard(star, lang = 'ko') {
  const L = labels(cardLang(lang))
  const W = 1080
  const H = 1350
  const canvas = createCanvas(W, H)
  const ctx = canvas.getContext('2d')

  // 깊은 우주
  ctx.fillStyle = '#04050a'
  ctx.fillRect(0, 0, W, H)
  const neb = ctx.createRadialGradient(W * 0.5, H * 0.42, 0, W * 0.5, H * 0.42, W * 0.85)
  neb.addColorStop(0, 'rgba(38, 30, 78, 0.85)')
  neb.addColorStop(0.55, 'rgba(14, 16, 42, 0.6)')
  neb.addColorStop(1, 'rgba(4, 5, 10, 0)')
  ctx.fillStyle = neb
  ctx.fillRect(0, 0, W, H)

  // 별밭 — 글의 id로 씨앗을 만들어 같은 글은 늘 같은 하늘을 갖습니다
  let seed = [...star.id].reduce((a, c) => a + c.charCodeAt(0), 0)
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const palette = Object.values(EMOTION_COLORS)
  for (let i = 0; i < 520; i++) {
    const x = rnd() * W
    const y = rnd() * H
    const r = rnd() * 1.8 + 0.4
    const [cr, cg, cb] = palette[Math.floor(rnd() * palette.length)]
    ctx.globalAlpha = 0.25 + rnd() * 0.65
    ctx.fillStyle = `rgb(${cr},${cg},${cb})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  // 글이 놓일 자리는 조금 가라앉혀 읽히게
  const scrim = ctx.createLinearGradient(0, H * 0.18, 0, H * 0.86)
  scrim.addColorStop(0, 'rgba(4,5,10,0)')
  scrim.addColorStop(0.25, 'rgba(4,5,10,0.72)')
  scrim.addColorStop(0.75, 'rgba(4,5,10,0.72)')
  scrim.addColorStop(1, 'rgba(4,5,10,0)')
  ctx.fillStyle = scrim
  ctx.fillRect(0, H * 0.18, W, H * 0.68)

  // 이 별의 마음 색
  const [er, eg, eb] = EMOTION_COLORS[star.emotion] ?? EMOTION_COLORS.일상

  // 본문
  const body = (star.text || '').trim()
  const size = body.length > 160 ? 40 : body.length > 90 ? 48 : 56
  ctx.font = `${size}px ${SERIF}`
  ctx.fillStyle = '#efe7ff'
  ctx.textAlign = 'center'
  const lines = wrapText(ctx, body, W - 200)
  const lh = size * 1.78
  let y = H / 2 - (lines.length - 1) * lh * 0.5
  for (const line of lines) {
    ctx.fillText(line, W / 2, y)
    y += lh
  }

  // 위: 마음 한 글자
  ctx.font = `30px ${SANS}`
  ctx.fillStyle = `rgba(${er},${eg},${eb},0.9)`
  ctx.fillText(L.emotion(star.emotion ?? '일상'), W / 2, H * 0.245)

  // 아래: 온기 + 서명
  ctx.font = `32px ${SANS}`
  ctx.fillStyle = 'rgba(255,176,103,0.92)'
  ctx.fillText(L.warmth(star.warmth), W / 2, H * 0.80)

  /* 들어오는 길 — 피드의 그림은 눌러지지 않습니다.
     서명('잔별 · janbyeol')만 적어두면 그게 초대인 줄 모르고 지나가요.
     그래서 브라우저 카드와 **같은** 초대와 같은 QR 을 답니다. */
  const QR_SIZE = 146
  const GAP = 36
  const TOP = H - 220

  ctx.textAlign = 'left'
  ctx.font = `700 30px ${SANS}`
  const wMark = ctx.measureText(L.brand).width
  ctx.font = `32px ${SANS}`
  const wLabel = ctx.measureText(L.join).width
  ctx.font = `24px ${SANS}`
  const wSite = ctx.measureText('janbyeol.com').width

  const left = W / 2 - (QR_SIZE + GAP + Math.max(wMark, wLabel, wSite)) / 2
  drawQr(ctx, left, TOP, QR_SIZE, 14)

  const tx = left + QR_SIZE + GAP
  ctx.font = `700 30px ${SANS}`
  ctx.fillStyle = 'rgba(232,234,246,0.95)'
  ctx.fillText(L.brand, tx, TOP + 44)
  ctx.font = `32px ${SANS}`
  ctx.fillStyle = 'rgba(255,176,103,0.95)'
  ctx.fillText(L.join, tx, TOP + 94)
  ctx.font = `24px ${SANS}`
  ctx.fillStyle = 'rgba(176,184,208,0.9)'
  ctx.fillText('janbyeol.com', tx, TOP + 132)
  ctx.textAlign = 'center'

  // 인스타는 JPEG만 받습니다
  return canvas.encode('jpeg', 92)
}

/* 혼자 돌려보기 — 샘플 카드 한 장을 out/card.jpg 로 */
if (import.meta.url === `file://${process.argv[1]}`) {
  const fs = await import('node:fs/promises')
  registerFonts()
  await fs.mkdir('out', { recursive: true })
  // node scripts/lib/card.mjs        → 한국어 카드
  // node scripts/lib/card.mjs ja     → 일본어 별 + 일본어 글자 (글꼴 확인용)
  const lang = cardLang(process.argv[2])
  const samples = {
    ko: '오늘 퇴근길에 올려다본 하늘이 유난히 맑았다. 별거 아닌 하루였는데, 그 하늘 하나로 괜찮아졌다.',
    en: 'The sky on my way home was unusually clear. Nothing special happened today, but that sky made it okay.',
    ja: '帰り道に見上げた空がやけに澄んでいた。なんでもない一日だったけれど、その空ひとつで大丈夫になった。',
  }
  const buf = await drawCard({ id: 's-sample-0001', text: samples[lang], emotion: '평온', warmth: 42 }, lang)
  await fs.writeFile(`out/card-${lang}.jpg`, buf)
  console.log(`out/card-${lang}.jpg`)
}
