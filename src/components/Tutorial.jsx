import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EMOTION_COLORS, EMOTION_ORDER, cssColor } from '../lib/emotionColor.js'
import { t, tx, emotionLabel } from '../i18n/index.js'

/**
 * 처음 온 사람을 위한 안내
 * ---------------------------------------------------------------
 * 설명서처럼 읽히면 이 서비스의 결과 어긋납니다. 그래서 규칙 셋만 지킵니다.
 *
 *  1. 말은 짧게, 한 장면에 하나만.
 *  2. 가짜 화면을 따로 만들지 않고 **실제 하늘과 실제 버튼**을 보여줍니다.
 *     장면이 바뀔 때마다 App이 카메라를 옮기고(onStep), 버튼은 빛으로 짚어요.
 *  3. 세계관 용어(온기, 별빛, 성단)는 쓰되, 처음 듣는 사람도 알 수 있게
 *     그림 옆에 평범한 말로 한 번씩만 풀어 둡니다.
 *
 * 장면은 세 종류입니다.
 *  - 'open'   : 여는 말 / 닫는 말 — 하늘 한가운데 글자만
 *  - 'sky'    : 하늘을 보여주는 장면 — 카드는 아래, 하늘은 위로 비켜섭니다
 *  - 'target' : 실제 버튼을 짚는 장면 — 그 자리만 밝게 남깁니다
 */

const STEPS = [
  { id: 'prologue', kind: 'open' },
  {
    id: 'star',
    kind: 'sky',
    eyebrow: t('tour.star.eyebrow'),
    title: t('tour.star.title'),
    body: t('tour.star.body'),
    art: 'scale',
  },
  {
    id: 'open',
    kind: 'sky',
    eyebrow: t('tour.open.eyebrow'),
    title: t('tour.open.title'),
    body: t('tour.open.body'),
    art: 'actions',
  },
  {
    id: 'bond',
    kind: 'sky',
    eyebrow: t('tour.bond.eyebrow'),
    title: t('tour.bond.title'),
    body: t('tour.bond.body'),
    art: 'bond',
  },
  {
    id: 'compose',
    kind: 'target',
    target: '.composer',
    eyebrow: t('tour.compose.eyebrow'),
    title: t('tour.compose.title'),
    body: t('tour.compose.body'),
  },
  {
    // 이 장면 동안 실제로 '나의 성단' 시점이 켜집니다 (App이 전환)
    id: 'mine',
    kind: 'target',
    target: '.segment .chip:nth-child(1)',
    eyebrow: t('tour.mine.eyebrow'),
    title: t('tour.mine.title'),
    body: t('tour.mine.body'),
  },
  {
    // 그리고 다시 '전체 은하'로
    id: 'cosmos',
    kind: 'target',
    target: '.segment .chip:nth-child(2)',
    eyebrow: t('tour.cosmos.eyebrow'),
    title: t('tour.cosmos.title'),
    body: t('tour.cosmos.body'),
  },
  { id: 'finale', kind: 'open' },
]

/** 진행 표시에 들어가는 장면 (여는 말·닫는 말 제외) */
const LESSONS = STEPS.filter((s) => s.kind !== 'open').map((s) => s.id)

const GAP = 18 // 짚은 버튼과 카드 사이
const PAD = 8 // 짚은 버튼 둘레의 여백

export default function Tutorial({ narrow, reducedMotion, onStep, onInset, onFinish }) {
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState(null) // 짚고 있는 버튼의 화면 위치
  const [cardH, setCardH] = useState(0)
  const [viewport, setViewport] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  const [leaving, setLeaving] = useState(false)
  const cardRef = useRef(null)
  const primaryRef = useRef(null)
  const rootRef = useRef(null)
  const lastHole = useRef(null)
  const byKeyboard = useRef(false) // 키보드로 오가는 중인가

  const step = STEPS[index]
  const lesson = LESSONS.indexOf(step.id)

  /* 장면이 바뀌면 App이 하늘을 그 장면에 맞게 옮깁니다 */
  useEffect(() => {
    onStep?.(step.id)
  }, [step.id, onStep])

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  /* 짚을 버튼의 자리를 잽니다 */
  useLayoutEffect(() => {
    if (step.kind !== 'target') {
      setRect(null)
      return
    }
    const measure = () => {
      const el = document.querySelector(step.target)
      if (!el) return setRect(null)
      const r = el.getBoundingClientRect()
      setRect({ left: r.left, top: r.top, width: r.width, height: r.height })
    }
    measure()
    // 입력창이 접히고 펼쳐지는 전환이 끝난 뒤 한 번 더
    const t = setTimeout(measure, 260)
    return () => clearTimeout(t)
  }, [step, viewport])

  /* 카드 높이 — 하늘을 얼마나 비켜 세울지 정하는 값 */
  useLayoutEffect(() => {
    const el = cardRef.current
    if (!el) return setCardH(0)
    setCardH(el.offsetHeight)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setCardH(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [step.id, viewport])

  /* 카드가 아래를 가리는 장면에서는 그만큼 하늘의 중심을 위로 */
  const edge = narrow ? 12 : 28
  const inset = step.kind === 'sky' && cardH ? cardH + edge + 12 : 0
  useEffect(() => {
    onInset?.(inset)
  }, [inset, onInset])
  useEffect(() => () => onInset?.(0), [onInset])

  /* ---------- 오가기 ---------- */

  const close = useCallback(
    (action) => {
      if (leaving) return
      // 입력창은 누른 그 순간에 포커스해야 모바일에서 키보드가 올라옵니다
      if (action === 'write') document.getElementById('draft')?.focus()
      setLeaving(true)
      setTimeout(() => onFinish(action), reducedMotion ? 0 : 520)
    },
    [leaving, onFinish, reducedMotion]
  )

  const next = useCallback(() => {
    setIndex((i) => Math.min(STEPS.length - 1, i + 1))
  }, [])
  const prev = useCallback(() => {
    setIndex((i) => Math.max(1, i - 1)) // 여는 말로는 되돌아가지 않습니다
  }, [])

  useEffect(() => {
    if (leaving) return
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close(step.id === 'finale' ? 'done' : 'skip')
      } else if (e.key === 'ArrowRight' && step.id !== 'finale') {
        e.preventDefault()
        next()
      } else if (e.key === 'ArrowLeft' && lesson > 0) {
        e.preventDefault()
        prev()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [leaving, step.id, lesson, next, prev, close])

  /**
   * 초점 — 키보드로 오가는 사람에게는 장면마다 '다음' 버튼에 초점을 둡니다.
   * 손가락이나 마우스로 누르는 사람에게는 버튼 둘레에 초점 테두리가 생기지 않게,
   * 안내 전체(대화상자)에만 조용히 초점을 둡니다. 화면 낭독기는 여기서 읽기 시작해요.
   */
  useEffect(() => {
    const onKey = () => (byKeyboard.current = true)
    const onPointer = () => (byKeyboard.current = false)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPointer, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onPointer, true)
    }
  }, [])
  useEffect(() => {
    const t = setTimeout(() => {
      const el = byKeyboard.current ? primaryRef.current : rootRef.current
      el?.focus({ preventScroll: true })
    }, 60)
    return () => clearTimeout(t)
  }, [step.id])

  /* ---------- 자리 계산 ---------- */

  const hole = useMemo(() => {
    if (!rect) return null
    // 알약 모양 버튼은 알약 모양 그대로 짚습니다
    const pill = /segment|chip/.test(step.target)
    const radius = pill ? (rect.height + PAD * 2) / 2 : 24
    return {
      left: rect.left - PAD,
      top: rect.top - PAD,
      width: rect.width + PAD * 2,
      height: rect.height + PAD * 2,
      borderRadius: radius,
    }
  }, [rect, step.target])
  // 빛이 꺼질 때도 제자리에서 사그라들도록 마지막 자리를 기억해 둡니다
  if (hole) lastHole.current = hole
  const holeStyle = hole || lastHole.current || {
    left: viewport.w / 2,
    top: viewport.h / 2,
    width: 0,
    height: 0,
    borderRadius: 24,
  }

  const cardStyle = useMemo(() => {
    const { w, h } = viewport
    const width = narrow ? w - 24 : Math.min(420, w - 32)
    if (step.kind === 'sky' || (step.kind === 'target' && !rect)) {
      return {
        width,
        left: narrow ? 12 : (w - width) / 2,
        bottom: edge,
        maxHeight: h - 96,
      }
    }
    if (step.kind === 'target' && rect) {
      const cx = rect.left + rect.width / 2
      const left = narrow ? 12 : Math.max(16, Math.min(w - width - 16, cx - width / 2))
      const below = rect.top + rect.height / 2 < h / 2
      return below
        ? { width, left, top: rect.top + rect.height + PAD + GAP, maxHeight: h - (rect.top + rect.height + PAD + GAP) - 16 }
        : { width, left, bottom: h - rect.top + PAD + GAP, maxHeight: rect.top - PAD - GAP - 16 }
    }
    return null
  }, [viewport, narrow, step.kind, rect, edge])

  return (
    <div
      className={`tour is-${step.kind}${leaving ? ' leaving' : ''}`}
      ref={rootRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`tour-title-${step.id}`}
    >
      {/* 그늘 — 장면마다 다르게 깔립니다 */}
      <div className="tour-shade flat" aria-hidden="true" />
      <div className="tour-shade sky" aria-hidden="true" />
      <div className={`tour-hole${hole ? ' on' : ''}`} style={holeStyle} aria-hidden="true" />

      {step.id === 'prologue' && (
        <div className="tour-open" key="prologue">
          <span className="tour-kicker">{t('tour.kicker.first')}</span>
          <h2 id="tour-title-prologue">
            {t('tour.prologue.h1')}
            <br />
            {t('tour.prologue.h2')}
          </h2>
          <p>
            {t('tour.prologue.p1')}
            <br />
            {t('tour.prologue.p2')}
          </p>
          <div className="tour-open-actions">
            <button ref={primaryRef} className="tour-primary" onClick={next}>
              {t('tour.prologue.go')}
            </button>
            <button className="tour-quiet" onClick={() => close('skip')}>
              {t('tour.prologue.skip')}
            </button>
          </div>
        </div>
      )}

      {step.id === 'finale' && (
        <div className="tour-open" key="finale">
          <span className="tour-kicker">{t('tour.finale.kicker')}</span>
          <h2 id="tour-title-finale">{t('tour.finale.title')}</h2>
          <p>
            {t('tour.finale.p1')}
            <br />
            {t('tour.finale.p2')}
          </p>
          <div className="tour-open-actions row">
            <button className="tour-secondary" onClick={() => close('read')}>
              {t('tour.finale.read')}
            </button>
            <button ref={primaryRef} className="tour-primary" onClick={() => close('write')}>
              {t('tour.finale.write')}
            </button>
          </div>
          <small className="tour-note">
            {tx('tour.finale.note', { icon: <i aria-hidden="true">?</i> })}
          </small>
        </div>
      )}

      {step.kind !== 'open' && cardStyle && (
        <section className="tour-card" style={cardStyle} ref={cardRef} key={step.id}>
          <header className="tour-cardhead">
            <span className="tour-eyebrow">{step.eyebrow}</span>
            <button className="tour-skip" onClick={() => close('skip')}>
              {t('tour.skip')}
            </button>
          </header>

          <div className="tour-cardbody">
            <h3 id={`tour-title-${step.id}`}>{step.title}</h3>
            <p>{step.body}</p>
            {step.art === 'scale' && (
              <>
                <ArtScale />
                <EmotionLegend />
              </>
            )}
            {step.art === 'actions' && <ArtActions />}
            {step.art === 'bond' && <ArtBond still={reducedMotion} />}
          </div>

          <footer className="tour-cardfoot">
            <Progress current={lesson} total={LESSONS.length} />
            <div className="tour-nav">
              <button className="tour-quiet" onClick={prev} disabled={lesson <= 0} aria-hidden={lesson <= 0}>
                {t('tour.prev')}
              </button>
              <button ref={primaryRef} className="tour-primary small" onClick={next}>
                {lesson === LESSONS.length - 1 ? t('tour.done') : t('tour.next')}
              </button>
            </div>
          </footer>
        </section>
      )}

      <p className="sr-only" aria-live="polite">
        {lesson >= 0 ? t('tour.sr', { total: LESSONS.length, n: lesson + 1, title: step.title }) : ''}
      </p>
    </div>
  )
}

/**
 * 진행 표시 — 점이 아니라 작은 별자리입니다.
 * 지나온 별은 이어지고, 지금 있는 별만 따뜻하게 빛나요.
 */
function Progress({ current, total }) {
  const gap = 18
  const width = (total - 1) * gap + 10
  const ys = [7, 4, 8, 3, 6, 5, 7]
  return (
    <svg
      className="tour-progress"
      width={width}
      height="12"
      viewBox={`0 0 ${width} 12`}
      role="img"
      aria-label={t('tour.progress', { total, n: current + 1 })}
    >
      {Array.from({ length: total - 1 }, (_, i) => (
        <line
          key={`l${i}`}
          x1={5 + i * gap}
          y1={ys[i % ys.length]}
          x2={5 + (i + 1) * gap}
          y2={ys[(i + 1) % ys.length]}
          className={i < current ? 'lit' : ''}
        />
      ))}
      {Array.from({ length: total }, (_, i) => (
        <circle
          key={`c${i}`}
          cx={5 + i * gap}
          cy={ys[i % ys.length]}
          r={i === current ? 3 : 1.8}
          className={i === current ? 'now' : i < current ? 'past' : ''}
        />
      ))}
    </svg>
  )
}

/* ---------------- 장면 그림 ---------------- */

/** 잔별 → 성단 → 은하 : 크기의 사다리 */
function ArtScale() {
  const spiral = useMemo(() => {
    const pts = []
    for (let arm = 0; arm < 2; arm++) {
      for (let i = 0; i < 16; i++) {
        const t = i / 15
        const a = t * Math.PI * 2.2 + arm * Math.PI
        const r = 3 + t * 17
        pts.push({ x: 32 + Math.cos(a) * r, y: 24 + Math.sin(a) * r * 0.62, r: 1.25 - t * 0.55, o: 0.95 - t * 0.5 })
      }
    }
    return pts
  }, [])

  return (
    <div className="tour-art scale" aria-hidden="true">
      <figure>
        <svg viewBox="0 0 64 48">
          <circle cx="32" cy="24" r="9" className="halo" />
          <path d="M32 15v18M23 24h18" className="spike" />
          <circle cx="32" cy="24" r="2.6" className="core twinkle" />
        </svg>
        <figcaption>
          <b>{t('tour.scale.star')}</b>
          <span>{t('tour.scale.starSub')}</span>
        </figcaption>
      </figure>
      <figure>
        <svg viewBox="0 0 64 48">
          <circle cx="32" cy="24" r="16" className="halo soft" />
          {[
            [26, 20],
            [35, 17],
            [39, 26],
            [30, 29],
            [22, 27],
            [33, 23],
            [42, 20],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={i === 5 ? 2 : 1.4} className={`core${i % 3 === 0 ? ' twinkle' : ''}`} />
          ))}
        </svg>
        <figcaption>
          <b>{t('tour.scale.cluster')}</b>
          <span>{t('tour.scale.clusterSub')}</span>
        </figcaption>
      </figure>
      <figure>
        <svg viewBox="0 0 64 48">
          <ellipse cx="32" cy="24" rx="22" ry="14" className="halo soft" />
          {spiral.map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={p.r} className="core" style={{ opacity: p.o }} />
          ))}
          <circle cx="32" cy="24" r="3" className="core warmcore" />
        </svg>
        <figcaption>
          <b>{t('tour.scale.galaxy')}</b>
          <span>{t('tour.scale.galaxySub')}</span>
        </figcaption>
      </figure>
    </div>
  )
}

/** 별의 색은 이야기의 마음 — 한 줄짜리 작은 범례 */
function EmotionLegend() {
  return (
    <div className="tour-emolegend" aria-label={t('tour.legend')}>
      <span className="tour-emolegend-lede">{t('tour.legend')}</span>
      <ul>
        {EMOTION_ORDER.map((k) => (
          <li key={k}>
            <i style={{ background: cssColor(EMOTION_COLORS[k]), boxShadow: `0 0 8px ${cssColor(EMOTION_COLORS[k], 0.8)}` }} />
            {emotionLabel(k)}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** 카드 안에서 실제로 누르게 될 두 가지 — 같은 모양 그대로 */
function ArtActions() {
  return (
    <div className="tour-art actions" aria-hidden="true">
      <div className="tour-demo-row">
        <span className="warmbtn tour-faux-warm">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M12 3c2.5 3.2 1 4.8 0 6-1.4 1.7-2.6 3-2.6 5A4.6 4.6 0 0 0 12 19a4.6 4.6 0 0 0 4.6-5c0-1.5-.8-2.6-1.6-3.6" />
          </svg>
          {t('tour.actions.warm')}
        </span>
        <small>{t('tour.actions.warmSub')}</small>
      </div>
      <div className="tour-demo-row">
        <span className="tour-faux-reply">
          <span className="replyspark" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M12 2.5c.6 4.6 2.3 7.3 9.5 9.5-7.2 2.2-8.9 4.9-9.5 9.5-.6-4.6-2.3-7.3-9.5-9.5 7.2-2.2 8.9-4.9 9.5-9.5z" />
            </svg>
          </span>
          <span>
            {t('tour.actions.reply')}<em>{t('tour.actions.replyEm')}</em>
          </span>
        </span>
        <small>{t('tour.actions.replySub')}</small>
      </div>
    </div>
  )
}

/** 은하 이쪽의 나, 저편의 누군가 — 그 사이를 건너는 빛 */
function ArtBond({ still }) {
  const path = 'M62 40 C 110 6, 190 6, 238 36'
  return (
    <div className="tour-art bond" aria-hidden="true">
      <svg viewBox="0 0 300 64">
        <path d={path} className="bondline" />
        {!still && (
          <circle r="2.4" className="traveler">
            <animateMotion dur="3.4s" repeatCount="indefinite" path={path} keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.45 0 0.55 1" />
          </circle>
        )}
        <g className="clusterA">
          <circle cx="50" cy="44" r="16" className="halo soft" />
          <circle cx="44" cy="40" r="1.5" className="core" />
          <circle cx="54" cy="47" r="1.3" className="core" />
          <circle cx="48" cy="50" r="1.1" className="core" />
          <circle cx="62" cy="40" r="2.3" className="core twinkle" />
        </g>
        <g className="clusterB">
          <circle cx="250" cy="40" r="16" className="halo soft warm" />
          <circle cx="256" cy="36" r="1.5" className="core" />
          <circle cx="246" cy="46" r="1.3" className="core" />
          <circle cx="258" cy="46" r="1.1" className="core" />
          <circle cx="238" cy="36" r="2.3" className="core warmcore twinkle" />
        </g>
      </svg>
      <div className="tour-bond-labels">
        <span>{t('tour.bond.mine')}</span>
        <span>{t('tour.bond.theirs')}</span>
      </div>
    </div>
  )
}
