import { useEffect, useMemo, useRef } from 'react'
import { project, orbitSlot, FOCAL } from '../lib/geometry.js'
import { emotionOf, emotionRGB } from '../lib/emotionColor.js'
import { buildAmbient, buildClouds, clusterSiteFor, CLUSTER_R } from '../lib/galaxy.js'
import { ageFade, isAnniversary } from '../lib/time.js'
import { hasPhoto } from '../lib/photo.js'
import { visitorPos, autoOrbit } from '../data/visitors.js'
import { t as tr } from '../i18n/index.js'

/** 배경 잔별 수. 개별로는 보이지 않고 뭉쳐서 빛의 면이 됩니다. */
const AMBIENT_COUNT = 20000
/** 밝기를 몇 단계로 뭉쳐 그릴지 — 색을 바꾸는 횟수를 줄이는 최적화 */
const LEVELS = 7
/** 별빛이 한 겹 건너가는 데 걸리는 시간 */
const REVEAL_STEP = 620

/* ---------------------------------------------------------------
   별길의 색

   이 하늘에서 파랑은 별빛(COOL)이고 호박색은 온기(WARM)입니다. 둘 다 이미
   뜻을 가진 색이라, 별길이 그중 하나를 쓰면 "이게 온기인가 별빛인가" 하게 돼요.
   남은 자리가 초록이었습니다. 밤하늘의 오로라 같은 색이라 어색하지도 않고,
   무엇보다 **한눈에 다른 것**입니다.

   색만 바꾸고 싶으면 이 한 줄이면 됩니다.
--------------------------------------------------------------- */
const ROAD_RGB = '120,240,196'

/** 별길이 또렷하게 남아 있는 시간 · 완전히 사라지는 시간 */
const ROAD_FULL_MS = 18 * 3600 * 1000 // 열여덟 시간은 또렷하게
const ROAD_GONE_MS = 24 * 3600 * 1000 // 하루가 지나면 사라집니다 (기록도 함께 지워져요)

/** 이만큼 사이를 두고 읽었으면 다른 날의 산책으로 봅니다 (길을 잇지 않음) */
const ROAD_GAP_MS = 3 * 3600 * 1000

/**
 * 3D 공용 은하
 * ---------------------------------------------------------------
 * 캔버스에 직접 투영해서 그립니다. 별의 밝기·온도·오라를 한 픽셀 단위로
 * 제어해야 해서 그래프 라이브러리 대신 직접 그리는 쪽을 택했습니다.
 *
 * React와의 역할 분담:
 *   - 무엇이 있는가(별 목록·연결·선택)는 React가 props로 준다
 *   - 매 프레임 어떻게 움직이는가는 이 안의 ref가 들고 있는다
 *   렌더 루프가 props를 ref로 읽기 때문에 상태가 바뀌어도 루프는 끊기지 않습니다.
 */
export default function Galaxy({
  stars,
  links,
  selectedId,
  gather,
  focus,
  ripple,
  trace,
  myId,
  mineMode,
  onSelect,
  reducedMotion,
  cardAnchorRef,
  cardOpen,
  anchored,
  bottomInset,
  topInset = 0,
  rightInset = 0,
  leftInset = 0,
  initialDist = 3400,
  readTrail,
  visitors = [],
  onVisitor,
  visitorHello,
}) {
  const canvasRef = useRef(null)
  const propsRef = useRef(null)
  const sceneRef = useRef(null)

  // 첫 프레임부터 화면에 맞는 거리에서 시작한다.
  // (예전에는 3400으로 고정돼 있어서 휴대폰에서는 은하가 화면 밖으로 넘쳤습니다)
  if (!sceneRef.current) {
    sceneRef.current = {
      cam: {
        yaw: 0.4, pitch: 0.92, dist: initialDist,
        tYaw: 0.4, tPitch: 0.92, tDist: initialDist,
        tx: 0, ty: 0, tz: 0, ttx: 0, tty: 0, ttz: 0,
        ox: 0, oy: 0, // 아래를 시트가 가리면 하늘의 중심을 위로 올린다
        focal: FOCAL,
      },
      runtime: new Map(),
      ambient: null,
      clouds: null,
      buckets: null,
      ambientDim: 1, // 나의 성단 시점에서 은하 전체가 물러나는 정도
      ripples: [],
      idleSpin: true,
      idleTimer: 0,
    }
  }

  /** 어느 별이 어느 궤도의 몇 번째 자리로 끌려오는가 */
  const gatherSlots = useMemo(() => {
    const map = new Map()
    if (!gather?.anchorId) return map
    const { ring1 = [], ring2 = [], r2 = 500, radiusOf } = gather
    // 1겹은 닮은 만큼 가까이 — 반지름이 별마다 다릅니다
    ring1.forEach((id, i) =>
      map.set(id, { r: radiusOf ? radiusOf(id) : 300, i, n: ring1.length, seed: 0.45 })
    )
    ring2.forEach((id, i) => map.set(id, { r: r2, i, n: ring2.length, seed: 1.25 }))
    return map
  }, [gather])

  /**
   * 별길 — 읽어나간 순서대로 이은 구간들.
   * 세 번째 선의 겹입니다. 앞의 둘은 모두의 것(공감의 그물 · 이야기의 줄기)이고
   * 이건 오직 내가 낸 길이에요.
   */
  const road = useMemo(() => {
    const trail = readTrail || []
    const out = []
    for (let i = 1; i < trail.length; i++) {
      const from = trail[i - 1]
      const to = trail[i]
      const at = new Date(to.at).getTime()
      // 한참 뒤에 다시 앉은 건 다른 날의 산책입니다. 억지로 잇지 않아요.
      if (at - new Date(from.at).getTime() > ROAD_GAP_MS) continue
      out.push({ a: from.id, b: to.id, at })
    }
    return out
  }, [readTrail])

  /** 길 위에 놓인 잔별 — 매듭을 그릴 자리 */
  const roadKnots = useMemo(
    () => (readTrail || []).map((r) => ({ id: r.id, at: new Date(r.at).getTime() })),
    [readTrail]
  )

  propsRef.current = {
    stars,
    links,
    selectedId,
    gather,
    gatherSlots,
    road,
    roadKnots,
    trace,
    myId,
    mineMode,
    onSelect,
    reducedMotion,
    cardAnchorRef,
    cardOpen,
    anchored,
    bottomInset,
    topInset,
    rightInset,
    leftInset,
    visitors,
    onVisitor,
    visitorHello,
  }

  /* 은하는 한 번만 만든다 (같은 씨앗 → 언제나 같은 하늘) */
  if (!sceneRef.current.ambient) {
    sceneRef.current.ambient = buildAmbient(AMBIENT_COUNT)
    sceneRef.current.clouds = buildClouds(60)
    // 3종류(팔·핵·헤일로) × 밝기 단계만큼의 그릇을 미리 만들어 둔다
    sceneRef.current.buckets = Array.from({ length: 3 * LEVELS }, () => [])
  }

  /* 카메라 이동 요청 */
  useEffect(() => {
    if (!focus) return
    const scene = sceneRef.current
    const target = focus.pos || { x: 0, y: 0, z: 0 }
    scene.cam.ttx = target.x
    scene.cam.tty = target.y
    scene.cam.ttz = target.z
    if (focus.dist) scene.cam.tDist = focus.dist
    if (typeof focus.pitch === 'number') scene.cam.tPitch = focus.pitch
    scene.idleSpin = false
    scene.idleTimer = performance.now() + (focus.hold || 4000)
  }, [focus])

  /* 별빛이 번져나가기 시작하는 시각 — 누른 잔별이 바뀔 때마다 처음부터 */
  useEffect(() => {
    sceneRef.current.traceStart = performance.now()
  }, [trace?.rootId])

  /* 별길이 한 칸 자란 시각 — 방금 낸 구간은 그어지는 게 보입니다 */
  useEffect(() => {
    sceneRef.current.roadGrewAt = performance.now()
  }, [road.length])

  /* 온기 파문 — {id, key}가 바뀔 때마다 한 번 번진다 */
  useEffect(() => {
    if (!ripple?.id) return
    sceneRef.current.ripples.push({ id: ripple.id, born: performance.now() })
  }, [ripple])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const scene = sceneRef.current
    let raf = 0
    let width = 0
    let height = 0
    const t0 = performance.now()

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)
    // 손님별 이름표 글꼴 — 매 프레임 스타일을 읽지 않도록 한 번만
    const serif = getComputedStyle(document.documentElement).getPropertyValue('--serif').trim() || 'serif'
    const labelFont = `600 13px ${serif}`
    const labelFontBold = `700 13.5px ${serif}`

    /* 별마다 살아 있는 값 (저장되지 않는 것들) */
    /**
     * 좁은 화면에서 서로 너무 붙은 별을 벌립니다.
     * 저장된 자리(star.pos)는 그대로 두고, **화면에 그리는 자리만** 조금씩 밀어요.
     * 매 프레임 조금씩 움직여서 별이 튀지 않고, 필요 없어지면 제자리로 돌아갑니다.
     * 고른 별(가운데 별)은 움직이지 않습니다.
     */
    // 너무 벌리면 성단(군집)의 모양이 흩어져요 — 고를 수 있을 만큼만, 모양은 남게
    const MIN_GAP = 28 // 손가락으로 별 하나를 짚을 수 있는 최소 간격(px)
    const MAX_SHIFT = 34
    const declutter = (byId, fixedId) => {
      const items = []
      const grid = new Map()
      for (const v of byId.values()) {
        const rt = v.rt
        if (rt.ox === undefined) {
          rt.ox = 0
          rt.oy = 0
        }
        const pr = v.pr
        if (!pr || rt.dim < 0.15 || pr.sx < -60 || pr.sx > width + 60 || pr.sy < -60 || pr.sy > height + 60) {
          rt.ox *= 0.9
          rt.oy *= 0.9
          continue
        }
        v.x = pr.sx + rt.ox
        v.y = pr.sy + rt.oy
        v.px = 0
        v.py = 0
        items.push(v)
        const key = `${Math.floor(v.x / MIN_GAP)},${Math.floor(v.y / MIN_GAP)}`
        if (!grid.has(key)) grid.set(key, [])
        grid.get(key).push(v)
      }
      for (const v of items) {
        const gx = Math.floor(v.x / MIN_GAP)
        const gy = Math.floor(v.y / MIN_GAP)
        for (let ix = -1; ix <= 1; ix++) {
          for (let iy = -1; iy <= 1; iy++) {
            const cell = grid.get(`${gx + ix},${gy + iy}`)
            if (!cell) continue
            for (const u of cell) {
              if (u === v) continue
              const dx = v.x - u.x
              const dy = v.y - u.y
              const d = Math.hypot(dx, dy)
              if (d >= MIN_GAP) continue
              // 고정된 별과 겹치면 내가 다 비켜섭니다
              const share = u.star.id === fixedId ? 1 : 0.5
              const push = (MIN_GAP - d) * share
              const nx = d > 0.01 ? dx / d : Math.cos(v.rt.phase || 0)
              const ny = d > 0.01 ? dy / d : Math.sin(v.rt.phase || 0)
              v.px += nx * push
              v.py += ny * push
            }
          }
        }
      }
      for (const v of items) {
        const rt = v.rt
        let tx = 0
        let ty = 0
        if (v.star.id !== fixedId) {
          tx = (rt.ox + v.px) * 0.97
          ty = (rt.oy + v.py) * 0.97
          const m = Math.hypot(tx, ty)
          if (m > MAX_SHIFT) {
            tx *= MAX_SHIFT / m
            ty *= MAX_SHIFT / m
          }
        }
        rt.ox += (tx - rt.ox) * 0.22
        rt.oy += (ty - rt.oy) * 0.22
        v.pr = { ...v.pr, sx: v.pr.sx + rt.ox, sy: v.pr.sy + rt.oy }
      }
    }

    const runtimeOf = (star) => {
      let rt = scene.runtime.get(star.id)
      if (!rt) {
        rt = {
          phase: Math.random() * 6.283,
          speed: 0.6 + Math.random() * 0.9,
          hue: (Math.random() - 0.5) * 10, // 같은 마음이라도 별마다 아주 조금씩 다르게
          // 이 이야기가 품은 마음의 색. emo 는 지금 보이는 색, emoTo 는 가야 할 색입니다.
          // (emotionRGB 는 팔레트의 배열을 그대로 돌려주니 반드시 복사해서 씁니다)
          emo: [...emotionRGB(star)],
          emoKey: emotionOf(star),
          emoTo: emotionRGB(star),
          size: 1.2 + Math.random() * 1.0,
          warm: 0,
          dim: 1, // 나의 성단 시점에서 남의 잔별이 저무는 정도

          x: star.pos.x,
          y: star.pos.y,
          z: star.pos.z,
          born: performance.now(),
        }
        scene.runtime.set(star.id, rt)
        return rt
      }

      /* 뒤늦게 찾아오는 제 색.
         방금 띄운 별은 흰 별로 뜹니다. 서버가 글의 의미를 읽는 데 몇 초가 걸리니까요.
         예전엔 이 자리에서 색을 한 번만 정하고 끝내서, 마음을 읽어줘도 별은
         새로고침 전까지 흰 채로 있었습니다 — 카드엔 '슬픔'인데 별은 흰 별.
         이제 바뀐 걸 알아채고, 툭 바뀌는 대신 1초쯤 걸쳐 스미게 합니다. */
      const key = emotionOf(star)
      if (rt.emoKey !== key) {
        rt.emoKey = key
        rt.emoTo = emotionRGB(star)
      }
      const to = rt.emoTo
      for (let i = 0; i < 3; i++) {
        const d = to[i] - rt.emo[i]
        if (d) rt.emo[i] = Math.abs(d) < 0.5 ? to[i] : rt.emo[i] + d * 0.045
      }
      return rt
    }

    /**
     * 온기 → 별의 밝기 · 크기 · 색
     *
     * 예전에는 온기 14에서 끝까지 차 버려서, 그 뒤로는 50명이 더해도 별이 그대로였어요.
     * 게다가 멀리서 보면 별 크기에 상한(4.4px)이 있어서 커지는 게 거의 보이지 않았습니다.
     *
     * 이제는 **로그 곡선**으로 오래 자랍니다. 처음 몇 명이 더한 온기는 또렷이 보이고,
     * 그 뒤로는 천천히, 그러나 멈추지 않고 밝아져요 (1명 0.17 · 5명 0.44 · 20명 0.74 · 60명 1).
     * 내가 더한 온기는 조금만 더합니다 — 별이 '많은 사람의 온기'를 말하도록.
     */
    const WARMTH_FULL = 60
    const warmTarget = (star, iWarmed) => {
      const n = Math.max(0, star.warmth || 0)
      const base = Math.log2(1 + n) / Math.log2(1 + WARMTH_FULL)
      const fromReplies = Math.min(0.15, (star.replies?.length || 0) * 0.04)
      return Math.min(1, base + fromReplies + (iWarmed ? 0.06 : 0))
    }

    /**
     * 별빛의 온도
     * 차가운 별빛 → 따뜻한 호박빛으로 색을 직접 섞습니다.
     * (색상환을 따라 돌리면 중간에 초록을 지나갑니다. 온기가 초록일 리는 없죠.)
     */
    const COOL = [168, 198, 255]
    const WARM = [255, 176, 103]
    const channel = (v) => Math.max(0, Math.min(255, Math.round(v)))

    /* 번짐 그림 미리 그려 두기
       별마다 매 프레임 원형 그라데이션을 새로 만들면 별이 수천 개일 때 그것만으로 느려집니다.
       색을 8단계로 뭉쳐 64px짜리 번짐을 한 번만 그려 두고, 크기와 투명도만 바꿔 찍습니다.
       (색 조합은 많아야 수백 가지라 금방 다 채워지고, 그다음부터는 새로 그리지 않아요) */
    const SITE_MINE = [255, 206, 158]
    const SITE_OTHER = [178, 200, 246]
    const haloSprites = new Map()
    const haloSprite = (c) => {
      const q = (v) => Math.max(0, Math.min(255, Math.round(v / 8) * 8))
      const r = q(c[0])
      const g = q(c[1])
      const b = q(c[2])
      const key = (r << 16) | (g << 8) | b
      let sprite = haloSprites.get(key)
      if (!sprite) {
        const S = 64
        sprite = document.createElement('canvas')
        sprite.width = S
        sprite.height = S
        const sc = sprite.getContext('2d')
        const grd = sc.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
        grd.addColorStop(0, `rgba(${r},${g},${b},1)`)
        grd.addColorStop(0.35, `rgba(${Math.round(r * 0.75)},${Math.round(g * 0.75)},${Math.round(b * 0.85)},0.324)`)
        grd.addColorStop(1, 'rgba(40,50,90,0)')
        sc.fillStyle = grd
        sc.fillRect(0, 0, S, S)
        haloSprites.set(key, sprite)
      }
      return sprite
    }

    /* 별의 색 = 마음의 색. 온기는 따뜻한 기운을 조금만(최대 30%) 더합니다 —
       색이 온기에 다 덮이면 어떤 마음의 이야기인지가 사라지니까요. */
    const tint = (rt, amount = 0.3) => {
      const w = rt.warm * amount
      const e = rt.emo || COOL
      return [e[0] + (WARM[0] - e[0]) * w, e[1] + (WARM[1] - e[1]) * w, e[2] + (WARM[2] - e[2]) * w]
    }
    const starColor = (rt, bright) => {
      const k = 0.45 + 0.55 * Math.min(1.25, bright)
      const [r, g, b] = tint(rt)
      return `rgb(${channel(r * k - rt.hue * 0.6)},${channel(g * k)},${channel(b * k + rt.hue * 0.6)})`
    }

    const linkColor = (warm, alpha) => {
      const r = COOL[0] + (WARM[0] - COOL[0]) * warm
      const g = COOL[1] + (WARM[1] - COOL[1]) * warm
      const b = COOL[2] + (WARM[2] - COOL[2]) * warm
      return `rgba(${channel(r)},${channel(g)},${channel(b)},${alpha.toFixed(3)})`
    }

    let skip = 0
    const frame = (now) => {
      /* 글을 쓰는 동안에는 하늘을 세 프레임에 한 번만 그립니다 (초당 20장).
         하늘은 천천히 도는 배경이라 티가 거의 안 나고, 그만큼 손이 비어서
         자판을 누르는 대로 글자가 바로바로 찍힙니다. */
      const el = document.activeElement
      if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')) {
        skip = (skip + 1) % 3
        if (skip !== 0) {
          raf = requestAnimationFrame(frame)
          return
        }
      } else skip = 0
      // 캔버스의 실제 크기가 바뀌었는데 resize 이벤트가 오지 않는 경우가 있습니다
      // (휴대폰 첫 진입). 그대로 두면 별이 세로로 늘어나고 은하가 커 보여서, 매 프레임 확인합니다.
      if (canvas.clientWidth !== width || canvas.clientHeight !== height) resize()
      const p = propsRef.current
      const t = (now - t0) / 1000
      const cam = scene.cam
      const reduced = p.reducedMotion

      if (scene.idleTimer && now > scene.idleTimer) {
        scene.idleSpin = true
        scene.idleTimer = 0
      }
      if (scene.idleSpin && !reduced) cam.tYaw += 0.00042

      cam.yaw += (cam.tYaw - cam.yaw) * 0.06
      cam.pitch += (cam.tPitch - cam.pitch) * 0.06
      cam.dist += (cam.tDist - cam.dist) * 0.055
      cam.tx += (cam.ttx - cam.tx) * 0.05
      cam.ty += (cam.tty - cam.ty) * 0.05
      cam.tz += (cam.ttz - cam.tz) * 0.05

      // 위아래 UI가 가린 만큼 하늘의 중심을 옮긴다 — 남은 띠의 한가운데로.
      // 좁은 화면에서 별이 시트 뒤에 숨지 않게 하는 건 이 두 줄입니다.
      const oyTarget = ((p.topInset || 0) - (p.bottomInset || 0)) / 2
      cam.oy += (oyTarget - cam.oy) * 0.08
      // 넓은 화면에서는 왼쪽 패널과 오른쪽 카드가 차지한 만큼 하늘이 비켜섭니다.
      // 둘 다 열려 있으면 상쇄되어 가운데 그대로 남습니다.
      const oxTarget = ((p.leftInset || 0) - (p.rightInset || 0)) / 2
      cam.ox += (oxTarget - cam.ox) * 0.08

      ctx.clearRect(0, 0, width, height)
      ctx.globalCompositeOperation = 'lighter'

      // 나의 성단 시점에서는 은하 전체가 한 걸음 물러난다.
      // 완전히 끄지는 않습니다 — 내 잔별이 은하 어디쯤에 있는지는 보여야 하니까요.
      const traced = p.trace ? p.trace.depthOf : null
      /* 붐빔 보정 — 별이 많아질수록 한 별의 번짐과 선을 옅게. 합쳐진 빛의 총량이 늘 비슷하게 유지됩니다 */
      const crowd = Math.max(1, Math.sqrt(p.stars.length / 180))
      const traceElapsed = now - (scene.traceStart || now)
      const ambientTarget = traced ? 0.4 : p.mineMode ? 0.45 : 1
      scene.ambientDim += (ambientTarget - scene.ambientDim) * 0.06
      const aDim = scene.ambientDim

      // 중심 핵의 빛무리 — 수많은 별이 뭉쳐 하나의 덩어리로 보이는 부분
      const core = project({ x: 0, y: 0, z: 0 }, cam, width, height)
      if (core) {
        const rad = Math.max(40, 520 * core.k)
        const cg = ctx.createRadialGradient(core.sx, core.sy, 0, core.sx, core.sy, rad)
        cg.addColorStop(0, `rgba(255,246,226,${0.44 * aDim})`)
        cg.addColorStop(0.18, `rgba(255,228,182,${0.13 * aDim})`)
        cg.addColorStop(0.55, `rgba(196,178,190,${0.035 * aDim})`)
        cg.addColorStop(1, 'rgba(120,130,190,0)')
        ctx.fillStyle = cg
        ctx.beginPath()
        ctx.arc(core.sx, core.sy, rad, 0, 6.283)
        ctx.fill()
      }

      // 팔을 따라 깔린 성운
      for (const c of scene.clouds) {
        const pr = project(c, cam, width, height)
        if (!pr) continue
        const rad = c.r * pr.k
        if (rad < 3) continue
        if (pr.sx < -rad || pr.sx > width + rad || pr.sy < -rad || pr.sy > height + rad) continue
        const g2 = ctx.createRadialGradient(pr.sx, pr.sy, 0, pr.sx, pr.sy, rad)
        const ca = c.a * aDim
        g2.addColorStop(0, c.warm ? `rgba(240,214,180,${ca})` : `rgba(176,198,246,${ca})`)
        g2.addColorStop(1, 'rgba(90,110,170,0)')
        ctx.fillStyle = g2
        ctx.beginPath()
        ctx.arc(pr.sx, pr.sy, rad, 0, 6.283)
        ctx.fill()
      }

      // 배경 잔별 — 밝기 단계별로 묶어서 한 번에 그린다.
      // 점 하나마다 객체를 만들면 2만 개 × 60프레임이라 투영을 여기서 직접 계산합니다.
      const buckets = scene.buckets
      for (let i = 0; i < buckets.length; i++) buckets[i].length = 0

      const cy = Math.cos(cam.yaw)
      const sy = Math.sin(cam.yaw)
      const cp = Math.cos(cam.pitch)
      const sp = Math.sin(cam.pitch)
      const halfW = width / 2 + cam.ox
      const halfH = height / 2 + cam.oy

      /* 멀리서 볼수록 배경 잔별이 한 픽셀에 여러 개 겹쳐 보입니다.
         보정하지 않으면 좁은 화면(= 더 물러난 카메라)에서만 은하가 흐려집니다. */
      const ambientGain = Math.min(2.8, Math.max(1, cam.dist / 3400))

      for (let i = 0; i < scene.ambient.length; i++) {
        const a = scene.ambient[i]
        const dx = a.x - cam.tx
        const dy = a.y - cam.ty
        const dz = a.z - cam.tz
        const x1 = dx * cy - dz * sy
        const z1 = dx * sy + dz * cy
        const y2 = dy * cp - z1 * sp
        const z2 = dy * sp + z1 * cp + cam.dist
        if (z2 < 60) continue
        const k = cam.focal / z2
        const sx = halfW + x1 * k
        if (sx < 0 || sx > width) continue
        const sYy = halfH - y2 * k
        if (sYy < 0 || sYy > height) continue
        const lit = k * 2.6 * ambientGain
        const alpha = a.a * (lit > 1.15 ? 1.15 : lit)
        if (alpha < 0.04) continue
        const level = alpha * LEVELS >= LEVELS ? LEVELS - 1 : (alpha * LEVELS) | 0
        const bucket = buckets[a.kind * LEVELS + level]
        bucket.push(sx, sYy)
      }

      /* 배경 잔별 2만 개를 그리는 방법을 바꿨습니다.
         예전엔 점 하나마다 fillRect 를 불러서 한 프레임에 그리기 명령이 2만 번 나갔고,
         휴대폰에서는 이게 프레임을 통째로 잡아먹어 글자를 칠 때마다 입력이 늦게 따라왔어요.
         이제는 점들을 메모리의 픽셀 판에 직접 더해 두었다가 **한 번에** 올립니다.
         합성 방식이 'lighter'(빛을 더하기)라서, 미리 더해 두는 것과 결과가 같습니다. */
      const TINT = [
        [184, 202, 244],
        [255, 236, 206],
        [196, 206, 236],
      ] // 팔 · 핵 · 헤일로
      const W = Math.max(1, Math.ceil(width))
      const H = Math.max(1, Math.ceil(height))
      let pix = scene.ambientPix
      if (!pix || pix.w !== W || pix.h !== H) {
        const off = document.createElement('canvas')
        off.width = W
        off.height = H
        const octx = off.getContext('2d')
        pix = scene.ambientPix = {
          w: W,
          h: H,
          off,
          octx,
          img: octx.createImageData(W, H),
          acc: new Float32Array(W * H * 4), // 빛의 합 (r·a, g·a, b·a, a)
          touched: new Int32Array(W * H),
          nTouched: 0,
        }
      }
      const acc = pix.acc
      const data = pix.img.data
      // 지난 프레임에 칠한 자리만 지웁니다 — 판 전체를 비우는 것보다 훨씬 쌉니다
      for (let t = 0; t < pix.nTouched; t++) {
        const q = pix.touched[t]
        acc[q] = acc[q + 1] = acc[q + 2] = acc[q + 3] = 0
        data[q] = data[q + 1] = data[q + 2] = data[q + 3] = 0
      }
      let nT = 0
      for (let kind = 0; kind < 3; kind++) {
        const [tr, tg, tb] = TINT[kind]
        for (let level = 0; level < LEVELS; level++) {
          const bucket = buckets[kind * LEVELS + level]
          if (bucket.length === 0) continue
          const a = ((level + 0.75) / LEVELS) * 0.9 * aDim
          for (let i = 0; i < bucket.length; i += 2) {
            const px = bucket[i] | 0
            const py = bucket[i + 1] | 0
            if (px >= W || py >= H) continue
            const q = (py * W + px) * 4
            if (acc[q + 3] === 0) pix.touched[nT++] = q
            acc[q] += tr * a
            acc[q + 1] += tg * a
            acc[q + 2] += tb * a
            acc[q + 3] += a
          }
        }
      }
      for (let t = 0; t < nT; t++) {
        const q = pix.touched[t]
        const al = acc[q + 3]
        const A = al > 1 ? 1 : al
        // 미리 곱한 빛(r·a)을 다시 나눠 ImageData 형식으로 — 결과는 fillRect 를 겹쳐 그린 것과 같습니다
        data[q] = acc[q] / A > 255 ? 255 : acc[q] / A
        data[q + 1] = acc[q + 1] / A > 255 ? 255 : acc[q + 1] / A
        data[q + 2] = acc[q + 2] / A > 255 ? 255 : acc[q + 2] / A
        data[q + 3] = A * 255
      }
      pix.nTouched = nT
      pix.octx.putImageData(pix.img, 0, 0)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(pix.off, 0, 0, W, H)
      ctx.imageSmoothingEnabled = true

      /* 별의 현재 위치를 먼저 정리한다.
         고른 잔별이 있으면, 닿아 있는 잔별들이 그 별 곁의 궤도로 끌려옵니다.
         저장된 좌표(star.pos)는 그대로예요 — 화면 위에서만 잠시 모이는 겁니다. */
      const byId = new Map()
      const slots = p.gatherSlots
      const anchor = p.gather?.anchorId
        ? p.stars.find((s) => s.id === p.gather.anchorId)
        : null
      const anchorPos = anchor ? anchor.pos : null

      const clearR = p.gather?.clear || 0

      for (const star of p.stars) {
        const rt = runtimeOf(star)
        let target = star.pos
        const other = anchorPos && star.id !== anchor.id
        const slot = other ? slots.get(star.id) : null
        if (slot) {
          target = orbitSlot(anchorPos, slot.i, slot.n, slot.r, slot.seed)
        } else if (other && clearR) {
          /* 끌어오지 않는 별이라도 고른 별 위에 포개지지는 않게 합니다.
             같은 사람의 잔별은 성단 반지름(105) 안에 모여 있어서, 그냥 두면
             고른 별과 겹쳐 어느 것을 골랐는지조차 보이지 않았어요.
             자리를 바꾸는 게 아니라 있던 방향 그대로 바깥으로 밀어냅니다. */
          const dx = target.x - anchorPos.x
          const dy = target.y - anchorPos.y
          const dz = target.z - anchorPos.z
          const d = Math.hypot(dx, dy, dz)
          // 다 같은 거리로 밀면 이번엔 자기들끼리 한 줄로 뭉칩니다.
          // 별마다 조금씩 다른 거리로 물러나게 흩뜨립니다.
          const want = clearR * (0.85 + (rt.phase / 6.283) * 0.5)
          if (d > 0.001 && d < want) {
            const k = want / d
            target = {
              x: anchorPos.x + dx * k,
              y: anchorPos.y + dy * k,
              z: anchorPos.z + dz * k,
            }
          }
        }
        const ease = slot ? 0.055 : 0.035
        rt.x += (target.x - rt.x) * ease
        rt.y += (target.y - rt.y) * ease
        rt.z += (target.z - rt.z) * ease

        // 어떤 잔별이 밝고 어떤 잔별이 저무는가
        let dimTarget = 1
        if (traced) {
          // 별빛이 번져나가는 중 — 아직 닿지 않은 겹은 어둡게 기다린다.
          // 겹이 깊어질수록 더 저물게 해서, 고른 별과 그 곁이 먼저 읽히도록.
          const depth = traced.get(star.id)
          const arrived = depth !== undefined && traceElapsed >= (depth - 1) * REVEAL_STEP
          dimTarget = arrived ? Math.max(0.24, 1 - 0.19 * depth) : 0.08
          // 곁으로 모여들지 않은 먼 겹(3겹 이상 · 좁은 화면의 2겹)은 제자리에서 조용히 저문다.
          // 선도 긋지 않으니, 밝게 남아 있으면 '왜 켜져 있지?' 하고 눈만 헷갈려요.
          if (arrived && depth > 0 && !slots.has(star.id)) dimTarget = Math.min(dimTarget, 0.2)
        } else if (p.mineMode && star.authorId !== p.myId) {
          dimTarget = 0.12
        }
        rt.dim += (dimTarget - rt.dim) * 0.06

        const pr = project(rt, cam, width, height)
        byId.set(star.id, { star, rt, pr })
      }

      // 좁은 화면 — 손가락으로 고를 수 있게, 너무 붙은 별은 화면 위에서만 살짝 벌려 둡니다
      if (width <= 860) declutter(byId, p.gather?.anchorId || p.selectedId)

      /* 연결선 두 겹.
         뒤 — 공감의 그물: 다른 사람의 잔별에 닿는 선. 늘 희미하게 깔려 있다.
         앞 — 이야기의 줄기: 같은 사람의 잔별을 시간 순으로 이은 실. 내 것은 또렷하게. */
      /* 선이 아주 많을 때(별 수백 개 이상)는 선마다 그라데이션을 만들지 않고,
         비슷한 색·밝기끼리 묶어 한 번에 긋습니다. 모습은 거의 같고 훨씬 가벼워요. */
      const manyLinks = p.links.length > 600
      const linkBatches = manyLinks ? new Map() : null
      for (const link of p.links) {
        const A = byId.get(link.a)
        const B = byId.get(link.b)
        if (!A?.pr || !B?.pr) continue
        // 두 끝이 모두 화면 밖 같은 쪽에 있으면 그을 필요가 없습니다
        if (
          (A.pr.sx < 0 && B.pr.sx < 0) ||
          (A.pr.sx > width && B.pr.sx > width) ||
          (A.pr.sy < 0 && B.pr.sy < 0) ||
          (A.pr.sy > height && B.pr.sy > height)
        )
          continue
        const isOwn = link.kind === 'own'
        const isMineThread = isOwn && link.authorId === p.myId
        const warmAvg = (A.rt.warm + B.rt.warm) / 2

        // link.w 는 0~10 의 닮음 점수입니다 (예전엔 겹친 태그 개수였어요).
        // 많이 닮은 선일수록 조금 더 또렷하게.
        let alpha = isOwn
          ? (isMineThread ? 0.3 : 0.06) + warmAvg * 0.2
          : 0.04 + 0.07 * Math.min(1, (link.w || 3) / 10) + warmAvg * 0.08
        if (link.cluster) alpha += 0.14
        if (!traced && (p.selectedId === link.a || p.selectedId === link.b)) alpha += 0.14
        alpha *= Math.min(A.rt.dim, B.rt.dim)

        /* 선이 너무 많아 서로 겹쳐 읽히지 않던 문제.
           1) 별 하나를 고른 동안에는 **그 별에서 번져나간 별빛만** 남깁니다.
              배경의 공감 그물과 남의 이야기 줄기는 잠시 꺼 두고,
              고른 별을 쓴 사람의 줄기만 옅게 둡니다.
           2) 평소에도 화면을 길게 가로지르는 선일수록 옅게 — 가까운 마음끼리의
              짧은 선이 먼저 읽히고, 먼 선은 은하의 결처럼 뒤로 물러납니다. */
        if (traced) {
          const selAuthor = byId.get(p.selectedId)?.star.authorId
          if (!isOwn || link.authorId !== selAuthor) continue
          alpha *= 0.55
        } else if (!link.cluster) {
          const span = Math.min(width, height)
          const len = Math.hypot(B.pr.sx - A.pr.sx, B.pr.sy - A.pr.sy)
          if (len > span * 0.45) alpha *= Math.max(0.3, 1 - (len - span * 0.45) / span)
        }
        if (!link.cluster && !(p.selectedId === link.a || p.selectedId === link.b)) alpha /= crowd * crowd
        if (alpha < 0.004) continue

        if (manyLinks) {
          const wq = Math.round((isMineThread ? Math.max(0.5, warmAvg) : warmAvg) * 4)
          const aq = Math.min(40, Math.round(alpha * 100))
          const key = wq * 1000 + aq * 2 + (isMineThread ? 1 : 0)
          let batch = linkBatches.get(key)
          if (!batch) linkBatches.set(key, (batch = { wq, aq, mine: isMineThread, pts: [] }))
          batch.pts.push(A.pr.sx, A.pr.sy, B.pr.sx, B.pr.sy)
          continue
        }

        const grd = ctx.createLinearGradient(A.pr.sx, A.pr.sy, B.pr.sx, B.pr.sy)
        grd.addColorStop(0, linkColor(isMineThread ? Math.max(0.5, A.rt.warm) : A.rt.warm, alpha))
        grd.addColorStop(1, linkColor(isMineThread ? Math.max(0.5, B.rt.warm) : B.rt.warm, alpha))
        ctx.strokeStyle = grd
        ctx.lineWidth = isMineThread ? 1.1 : 0.8
        ctx.beginPath()
        ctx.moveTo(A.pr.sx, A.pr.sy)
        ctx.lineTo(B.pr.sx, B.pr.sy)
        ctx.stroke()
      }
      if (linkBatches) {
        for (const batch of linkBatches.values()) {
          ctx.strokeStyle = linkColor(batch.wq / 4, batch.aq / 100)
          ctx.lineWidth = batch.mine ? 1.1 : 0.8
          ctx.beginPath()
          const q = batch.pts
          for (let i = 0; i < q.length; i += 4) {
            ctx.moveTo(q[i], q[i + 1])
            ctx.lineTo(q[i + 2], q[i + 3])
          }
          ctx.stroke()
        }
      }

      /* 별길 — 내가 읽어나간 순서대로 이어진 세 번째 선.
         읽기 순서는 제멋대로라 길이 은하를 여러 번 가로지릅니다. 전부 같은
         밝기로 그리면 서른 개쯤에서 낙서가 돼요. 그래서 최근에 걸은 구간이
         또렷하고 옛 구간은 옅게 남습니다 — 총량이 아니라 흐름이 읽히도록. */
      if (p.road.length || p.roadKnots.length) {
        const clock = Date.now()
        const traceFade = traced ? 0.5 : 1
        const grew = now - (scene.roadGrewAt || 0)

        /* 얼마나 오래된 길인가 — 하루 반까지는 그대로, 사흘이면 사라집니다.
           예전에는 "몇 번째로 읽었는가"로 흐리게 했더니, 스무 개쯤 읽으면
           처음 것들이 보이지 않아서 결국 또 헷갈렸습니다. 시간으로 바꿉니다. */
        const freshness = (at) => {
          const age = clock - at
          if (age <= ROAD_FULL_MS) return 1
          if (age >= ROAD_GONE_MS) return 0
          return 1 - (age - ROAD_FULL_MS) / (ROAD_GONE_MS - ROAD_FULL_MS)
        }

        // 나의 성단에서는 남의 잔별이 저물지만, 내가 낸 길만은 읽혀야 합니다
        const roadDim = (A, B) => Math.max(0.62, Math.min(A.rt.dim, B.rt.dim))

        ctx.lineCap = 'round'

        for (let i = 0; i < p.road.length; i++) {
          const seg = p.road[i]
          const A = byId.get(seg.a)
          const B = byId.get(seg.b)
          if (!A?.pr || !B?.pr) continue

          const fresh = freshness(seg.at)
          if (fresh <= 0) continue
          const alpha = 0.72 * fresh * traceFade * roadDim(A, B)
          if (alpha < 0.01) continue

          // 방금 낸 구간은 한 별에서 다음 별로 그어지는 게 보인다
          const prog = i === p.road.length - 1 ? Math.min(1, grew / 720) : 1
          const hx = A.pr.sx + (B.pr.sx - A.pr.sx) * prog
          const hy = A.pr.sy + (B.pr.sy - A.pr.sy) * prog

          // 두 번 긋습니다 — 넓고 옅은 번짐 위에 가늘고 또렷한 심지
          ctx.strokeStyle = `rgba(${ROAD_RGB},${(alpha * 0.22).toFixed(3)})`
          ctx.lineWidth = 5
          ctx.beginPath()
          ctx.moveTo(A.pr.sx, A.pr.sy)
          ctx.lineTo(hx, hy)
          ctx.stroke()

          ctx.strokeStyle = `rgba(${ROAD_RGB},${alpha.toFixed(3)})`
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.moveTo(A.pr.sx, A.pr.sy)
          ctx.lineTo(hx, hy)
          ctx.stroke()

          if (prog < 1) {
            ctx.fillStyle = `rgba(${ROAD_RGB},0.95)`
            ctx.beginPath()
            ctx.arc(hx, hy, 2.2, 0, 6.283)
            ctx.fill()
          }
        }
        ctx.lineCap = 'butt' // 다른 선들은 원래대로

        /* 매듭 — 길이 지나간 잔별마다.
           선만으로는 '이 별을 읽었나'가 애매합니다. 별 무리 안에서 어느 것이
           내가 읽은 별인지 딱 짚어주는 건 이 작은 고리예요. 오늘 하루의 산책이
           한 개뿐이어서 선이 없을 때도 이것만은 남습니다. */
        for (const knot of p.roadKnots) {
          const v = byId.get(knot.id)
          if (!v?.pr) continue
          const fresh = freshness(knot.at)
          if (fresh <= 0) continue
          const alpha = 0.62 * fresh * traceFade * Math.max(0.62, v.rt.dim)
          const r = (v.rt.lastRad || 3) + 5.5
          ctx.strokeStyle = `rgba(${ROAD_RGB},${alpha.toFixed(3)})`
          ctx.lineWidth = 1.3
          ctx.beginPath()
          ctx.arc(v.pr.sx, v.pr.sy, r, 0, 6.283)
          ctx.stroke()
        }
      }

      /* 번져나가는 별빛.
         누른 잔별에서 1겹, 2겹, 3겹으로 차례차례 뻗어나갑니다.
         선 끝에는 빛이 실제로 건너가는 게 보이도록 작은 점이 달려 있습니다. */
      if (traced && p.trace.edges.length) {
        const gathered = (id) => id === p.selectedId || slots.has(id)
        for (const e of p.trace.edges) {
          // 곁으로 모여든 별들 사이의 별빛만 긋습니다. 아직 제자리에 있는 먼 겹까지
          // 이으면 선이 화면을 가로질러 고른 별 둘레가 오히려 읽히지 않았어요.
          if (!gathered(e.a) || !gathered(e.b)) continue
          const A = byId.get(e.a)
          const B = byId.get(e.b)
          if (!A?.pr || !B?.pr) continue
          const started = traceElapsed - (e.depth - 1) * REVEAL_STEP
          if (started <= 0) continue
          const prog = Math.min(1, started / 760)
          const hx = A.pr.sx + (B.pr.sx - A.pr.sx) * prog
          const hy = A.pr.sy + (B.pr.sy - A.pr.sy) * prog

          // 겹이 깊어질수록 따뜻한 빛에서 먼 별빛 쪽으로
          const mix = Math.min(1, (e.depth - 1) / 2)
          const alpha = (0.52 - 0.14 * (e.depth - 1)) * (reduced ? 1 : 0.85 + 0.15 * Math.sin(t * 2))
          ctx.strokeStyle = linkColor(1 - mix, alpha)
          ctx.lineWidth = 1.2 - 0.2 * (e.depth - 1)
          ctx.beginPath()
          ctx.moveTo(A.pr.sx, A.pr.sy)
          ctx.lineTo(hx, hy)
          ctx.stroke()

          if (prog < 1) {
            ctx.fillStyle = linkColor(1 - mix, 0.9)
            ctx.beginPath()
            ctx.arc(hx, hy, 1.8, 0, 6.283)
            ctx.fill()
          }
        }
      }

      // 성단의 빛무리 — 한 사람의 기록이 모여 있는 자리
      if (!scene.sites) scene.sites = new Map()
      for (const star of p.stars) {
        if (!scene.sites.has(star.authorId)) {
          scene.sites.set(star.authorId, clusterSiteFor(star.authorId))
        }
      }
      for (const [authorId, site] of scene.sites) {
        const pr = project(site, cam, width, height)
        if (!pr) continue
        const rad = CLUSTER_R * 2.4 * pr.k
        if (rad < 4) continue
        if (pr.sx < -rad || pr.sx > width + rad || pr.sy < -rad || pr.sy > height + rad) continue
        const isMine = authorId === p.myId
        const alpha = ((isMine ? 0.12 : 0.06) * (p.mineMode && !isMine ? 0.25 : 1)) / crowd
        // 별과 같은 미리 그린 번짐으로 (성단이 수백 개여도 가볍게)
        ctx.globalAlpha = Math.min(1, alpha)
        ctx.drawImage(haloSprite(isMine ? SITE_MINE : SITE_OTHER), pr.sx - rad, pr.sy - rad, rad * 2, rad * 2)
        ctx.globalAlpha = 1
      }

      // 별 — 먼 것부터
      const visible = [...byId.values()].filter((v) => v.pr).sort((a, b) => b.pr.z - a.pr.z)

      for (const { star, rt, pr } of visible) {
        const iWarmed = (star.warmedBy || []).includes(p.myId)
        rt.warm += (warmTarget(star, iWarmed) - rt.warm) * 0.07

        const born = Math.min(1, (now - rt.born) / 900)
        const fade = ageFade(star.createdAt) // 흐려지는 별
        const anniversary = isAnniversary(star.createdAt)
        const twinkle = reduced ? 0.92 : 0.72 + 0.28 * Math.sin(t * rt.speed + rt.phase)
        const photoTwinkle = hasPhoto(star)
          ? reduced
            ? 1.06
            : 1 + 0.22 * Math.sin(t * 2.1 + rt.phase * 1.7)
          : 1
        const selected = star.id === p.selectedId

        const bright =
          twinkle * photoTwinkle * born * fade * rt.dim * (0.72 + 0.56 * rt.warm) *
          (selected ? 1.3 : 1) * (anniversary ? 1.25 : 1)

        /* 크기의 상한.
           모든 별을 4.4px로 눌러두면 아무리 다가가도 별이 커지지 않습니다.
           고른 별과 곁으로 끌려온 별에만 상한을 풀어, 줌인이 눈에 보이게 합니다. */
        const inOrbit = slots.has(star.id)
        // 온기가 쌓인 별은 상한도 함께 늘어납니다 — 멀리서 봐도 커지는 게 보이도록 (최대 1.7배)
        const cap = (selected ? 11 : inOrbit ? 7 : 4.4) * (1 + 0.7 * rt.warm)

        let rad = rt.size * Math.max(0.4, pr.k * 22) * (0.88 + 0.6 * rt.warm) * born
        rad *= selected ? 1.45 : 1
        rad *= 0.6 + 0.4 * fade
        rad *= 0.55 + 0.45 * rt.dim
        rad = Math.max(0.9, Math.min(rad, cap))
        const quiet = !selected && !inOrbit ? crowd : 1
        rad = Math.max(0.8, rad / Math.pow(quiet, 0.35))
        rt.lastRad = rad // 별길의 매듭이 이 크기에 맞춰 둘러집니다

        // 헤일로
        const halo = rad * (hasPhoto(star) ? 11 : 8) * (0.75 + 0.75 * rt.warm)
        const mix = rt.warm

        // 화면 밖의 별은 그리지 않습니다 (위치 계산과 카드 자리 잡기는 위에서 이미 끝났어요)
        const reach = Math.max(halo, rad + 60)
        if (pr.sx < -reach || pr.sx > width + reach || pr.sy < -reach || pr.sy > height + reach) continue

        // 번짐도 마음의 색으로 — 온기가 쌓일수록 가장자리에 따뜻한 기운이 조금 더 번집니다
        const haloAlpha = Math.min(1, (0.34 * bright) / quiet)
        if (haloAlpha > 0.004 && halo > 0.5) {
          ctx.globalAlpha = haloAlpha
          ctx.drawImage(haloSprite(tint(rt, 0.45)), pr.sx - halo, pr.sy - halo, halo * 2, halo * 2)
          ctx.globalAlpha = 1
        }

        // 사진을 품은 잔별 — 우주 뷰에서 이미지는 보이지 않고 오라만 다르다
        if (hasPhoto(star)) {
          const ring = rad * 3 + 3 + (reduced ? 0 : Math.sin(t * 1.3 + rt.phase) * 1.4)
          ctx.strokeStyle = `rgba(${Math.round(170 + 60 * mix)},200,255,${(0.16 * bright).toFixed(3)})`
          ctx.lineWidth = 0.9
          ctx.beginPath()
          ctx.arc(pr.sx, pr.sy, ring, 0, 6.283)
          ctx.stroke()

          const spike = rad * 5.2 * bright
          ctx.strokeStyle = `rgba(215,228,255,${(0.16 * bright).toFixed(3)})`
          ctx.beginPath()
          ctx.moveTo(pr.sx - spike, pr.sy)
          ctx.lineTo(pr.sx + spike, pr.sy)
          ctx.moveTo(pr.sx, pr.sy - spike)
          ctx.lineTo(pr.sx, pr.sy + spike)
          ctx.stroke()
        }

        // 핵
        if (crowd > 1.5 && rad < 1.8 && quiet > 1 && !hasPhoto(star)) {
          // 별이 아주 많을 때의 작은 별 — 원 대신 작은 네모로, 색 문자열도 온기가 변할 때만 새로 만듭니다
          const wq = Math.round(rt.warm * 20)
          if (rt.coreWq !== wq) {
            rt.coreWq = wq
            const [r, g, b] = tint(rt)
            rt.coreCss = `rgb(${channel(r - rt.hue * 0.6)},${channel(g)},${channel(b + rt.hue * 0.6)})`
          }
          ctx.globalAlpha = Math.min(1, 0.45 + 0.55 * Math.min(1.25, bright))
          ctx.fillStyle = rt.coreCss
          const side = rad * 1.77 // 원과 같은 넓이의 네모
          ctx.fillRect(pr.sx - side / 2, pr.sy - side / 2, side, side)
          ctx.globalAlpha = 1
        } else {
          ctx.fillStyle = starColor(rt, Math.min(1.15, bright))
          ctx.beginPath()
          ctx.arc(pr.sx, pr.sy, rad, 0, 6.283)
          ctx.fill()
        }

        // 작년 오늘의 별 — 느리게 숨 쉬는 고리
        if (anniversary) {
          const breathe = (reduced ? 0.3 : 0.22 + 0.18 * Math.sin(t * 0.9 + rt.phase)) * rt.dim
          ctx.strokeStyle = `rgba(255,198,140,${breathe.toFixed(3)})`
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.arc(pr.sx, pr.sy, rad + 11 + (reduced ? 0 : Math.sin(t * 0.9) * 2), 0, 6.283)
          ctx.stroke()
        }

        if (selected) {
          // 지금 보고 있는 잔별 — 또렷한 고리 하나와 숨 쉬는 고리 하나
          ctx.strokeStyle = `rgba(255,214,170,${(0.62 + 0.18 * Math.sin(t * 3)).toFixed(3)})`
          ctx.lineWidth = 1.4
          ctx.beginPath()
          ctx.arc(pr.sx, pr.sy, rad + 10, 0, 6.283)
          ctx.stroke()

          const pulse = reduced ? 0 : (t * 0.55) % 1
          ctx.strokeStyle = `rgba(255,196,140,${(0.3 * (1 - pulse)).toFixed(3)})`
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.arc(pr.sx, pr.sy, rad + 12 + pulse * 34, 0, 6.283)
          ctx.stroke()
        }
        if (star.authorId === p.myId) {
          ctx.strokeStyle = `rgba(255,190,130,${p.mineMode ? 0.34 : 0.2})`
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.arc(pr.sx, pr.sy, rad + 16, 0, 6.283)
          ctx.stroke()
        }
      }

      /* 카드는 고른 별 옆에 떠 있습니다.
         React가 매 프레임 다시 그리면 입력창이 버벅이므로, 좌표만 여기서 DOM에 직접 써넣습니다.

         예전에는 카드를 늘 화면 오른쪽 끝에 붙이고 긴 꼬리선으로 별을 가리켰어요.
         별과 카드가 550px쯤 떨어져서 '이 별의 글'이라는 게 바로 읽히지 않았고,
         꼬리선은 곁으로 모인 별들의 선과 겹쳐 오히려 헷갈렸습니다.

         이제는
           · 카드가 **곁으로 모여든 별무리 바로 바깥**에 섭니다. 카드 높이에 걸치는 별들만
             피하면 되므로, 위아래로 비켜 있는 별 때문에 멀어지지 않아요.
             (별이 모여드는 도중의 위치가 아니라 **도착할 자리**로 재서 카드가 흔들리지 않습니다)
           · 긴 선 대신, 카드를 여는 순간 별에서 카드로 **빛 한 점이 건너가고**,
             카드 가장자리에는 별의 높이에 맞춰 같은 색의 작은 빛(.cardnotch)이 남습니다. */
      const wrap = p.cardAnchorRef?.current
      const anchorView = p.cardOpen && p.selectedId ? byId.get(p.selectedId) : null
      if (wrap && p.anchored && anchorView?.pr) {
        const cardEl = wrap.querySelector('.card')
        if (cardEl) {
          if (now - (scene.cardMeasured || 0) > 240) {
            scene.cardW = cardEl.offsetWidth || 340
            scene.cardH = cardEl.offsetHeight || 320
            scene.cardMeasured = now
          }
          const cw = scene.cardW || 340
          const ch = scene.cardH || 320
          const sx = anchorView.pr.sx
          const sy = anchorView.pr.sy

          const y = Math.max(72, Math.min(height - ch - 20, sy - ch / 2))

          // 카드 높이에 걸치는, 곁으로 모여들 별들이 오른쪽으로 어디까지 뻗는가
          let reach = 64 // 고른 별의 고리
          if (anchorPos) {
            for (const [, slot] of slots) {
              const q = project(orbitSlot(anchorPos, slot.i, slot.n, slot.r, slot.seed), cam, width, height)
              if (!q || q.sx <= sx) continue
              if (q.sy < y - 24 || q.sy > y + ch + 24) continue
              reach = Math.max(reach, q.sx - sx + 22) // 별의 번짐까지
            }
          }
          const CARD_GAP = 30
          const wantX = Math.min(width - cw - 20, sx + reach + CARD_GAP)

          // 다른 별을 고르면 새로 자리를 잡고, 같은 별이면 부드럽게 따라갑니다
          if (scene.cardFor !== p.selectedId) {
            scene.cardFor = p.selectedId
            scene.cardX = wantX
            scene.cardLinkAt = now + 320 // 카드가 떠오르기 시작한 뒤에 건너가도록
          } else {
            scene.cardX += (wantX - scene.cardX) * 0.12
          }
          const x = scene.cardX
          wrap.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`

          // 카드 가장자리의 작은 빛 — 별의 높이에 맞춰 (카드 모서리 둥근 곳은 피함)
          const ny = Math.max(28, Math.min(ch - 28, sy - y))
          wrap.style.setProperty('--notch-y', `${Math.round(ny)}px`)

          // 여는 순간 한 번, 별에서 카드로 건너가는 빛
          const flight = (now - (scene.cardLinkAt || 0)) / 720
          if (!reduced && flight >= 0 && flight < 1.35) {
            const ex = x
            const ey = y + ny
            const e = Math.min(1, flight)
            const ease = 1 - Math.pow(1 - e, 3)
            const hx = sx + (ex - sx) * ease
            const hy = sy + (ey - sy) * ease
            if (flight < 1) {
              // 꼬리는 짧게 — 선이 아니라 날아가는 빛으로 보이도록
              const tail = Math.max(0, ease - 0.16)
              const tx = sx + (ex - sx) * tail
              const ty = sy + (ey - sy) * tail
              const tg = ctx.createLinearGradient(tx, ty, hx, hy)
              tg.addColorStop(0, 'rgba(255,206,158,0)')
              tg.addColorStop(1, `rgba(255,214,170,${(0.75 * (1 - e * 0.3)).toFixed(3)})`)
              ctx.strokeStyle = tg
              ctx.lineWidth = 1.6
              ctx.lineCap = 'round'
              ctx.beginPath()
              ctx.moveTo(tx, ty)
              ctx.lineTo(hx, hy)
              ctx.stroke()
              ctx.lineCap = 'butt'
              ctx.fillStyle = 'rgba(255,236,214,0.95)'
              ctx.beginPath()
              ctx.arc(hx, hy, 2.2, 0, 6.283)
              ctx.fill()
            } else {
              // 닿은 자리에서 한 번 번지고 사라짐
              const f = (flight - 1) / 0.35
              ctx.strokeStyle = `rgba(255,196,140,${(0.5 * (1 - f)).toFixed(3)})`
              ctx.lineWidth = 1
              ctx.beginPath()
              ctx.arc(ex, ey, 4 + f * 16, 0, 6.283)
              ctx.stroke()
            }
          }
        }
      } else if (!p.cardOpen) {
        // 카드를 닫았다가 다시 열면 빛이 한 번 더 건너가도록
        scene.cardFor = null
      }

      /* 손님별 — 은하 둘레를 천천히 도는 콜라보 혜성·행성
         잔별(누군가의 하루)과 섞이지 않게 별 모양이 아닌 혜성으로, 은하 바깥에서만 돕니다.
         꼬리는 진짜 혜성처럼 '해'(은하의 핵)의 반대쪽으로 흩날립니다. */
      scene.visitorHits = []
      if (p.visitors?.length) {
        // 내 성단을 보거나 별빛을 따라갈 때는 한 걸음 물러나 조용히
        const vDim = traced ? 0.35 : p.mineMode ? 0.4 : 1
        const vt = reduced ? 0 : (now - t0) / 1000
        // 궤도를 적지 않은 손님은 하늘이 채워진 뒤 별과 겹치지 않는 고리를 한 번 고릅니다
        if (!scene.visitorOrbits) scene.visitorOrbits = new Map()
        const orbits = scene.visitorOrbits
        const settled = p.stars.length > 0 || now - t0 > 4000
        for (const v of p.visitors) {
          if (orbits.has(v.id)) continue
          if (v.orbit) orbits.set(v.id, v.orbit)
          else if (settled) orbits.set(v.id, autoOrbit(v, p.stars, [...orbits.values()]))
        }
        for (const v of p.visitors) {
          const orbit = orbits.get(v.id)
          if (!orbit) continue
          const raw = visitorPos(v, vt + (reduced ? orbit.period * 0.1 : 0), orbit)
          // 좁은 화면은 은하를 테두리까지 꽉 채워 담아서, 궤도를 조금 안으로 당깁니다
          const shrink = 1
          const pos = { x: raw.x * shrink, y: raw.y, z: raw.z * shrink }
          const pr = project(pos, cam, width, height)
          if (!pr) continue
          const [hr, hg, hb] = v.head
          const [tr, tg, tb] = v.tail
          const size = Math.max(5.6, Math.min(11, 28 * pr.k))
          // 꼬리 방향 — 핵에서 멀어지는 쪽 (화면 위에서)
          let ux = 1
          let uy = -0.4
          if (core) {
            const dx = pr.sx - core.sx
            const dy = pr.sy - core.sy
            const m = Math.hypot(dx, dy) || 1
            ux = dx / m
            uy = dy / m
          }
          const tailLen = Math.max(70, size * 14) * (reduced ? 1 : 0.92 + 0.08 * Math.sin(t * 1.7))
          const ex = pr.sx + ux * tailLen
          const ey = pr.sy + uy * tailLen
          // 꼬리 — 넓고 옅은 번짐 위에 가는 심지
          for (const [w, a] of [[size * 2.6, 0.16], [size * 0.9, 0.42]]) {
            const tg2 = ctx.createLinearGradient(pr.sx, pr.sy, ex, ey)
            tg2.addColorStop(0, `rgba(${tr},${tg},${tb},${a * vDim})`)
            tg2.addColorStop(1, `rgba(${tr},${tg},${tb},0)`)
            ctx.strokeStyle = tg2
            ctx.lineWidth = w
            ctx.lineCap = 'round'
            ctx.beginPath()
            ctx.moveTo(pr.sx, pr.sy)
            ctx.lineTo(ex, ey)
            ctx.stroke()
          }
          ctx.lineCap = 'butt'
          /* 색 — 손님의 sparkle 빛들 사이를 천천히 건너갑니다 (산타: 빨강 → 금빛 → 초록 → 빨강)
             반짝일 때마다 다음 색으로 넘어가요. sparkle 이 없으면 머리 빛 하나로. */
          const cycle = 2.8 // 초마다 한 번 반짝
          const palette = v.sparkle?.length ? v.sparkle : [v.head]
          const pos2 = reduced ? 0 : t / cycle + orbit.phase
          const k0 = Math.floor(pos2)
          const fr = Math.min(1, (pos2 - k0) / 0.35) // 반짝인 뒤 0.35 주기 동안 다음 색으로 물듭니다
          const n = palette.length
          const A = palette[((k0 % n) + n) % n]
          const B = palette[(((k0 + 1) % n) + n) % n]
          const cr = Math.round(A[0] + (B[0] - A[0]) * fr)
          const cg = Math.round(A[1] + (B[1] - A[1]) * fr)
          const cb = Math.round(A[2] + (B[2] - A[2]) * fr)

          // 머리의 빛무리 — 지금의 색으로 천천히 숨 쉽니다
          const breathe = reduced ? 1 : 0.85 + 0.15 * Math.sin(t * 1.2)
          const hR = size * 7 * breathe
          const hg2 = ctx.createRadialGradient(pr.sx, pr.sy, 0, pr.sx, pr.sy, hR)
          hg2.addColorStop(0, `rgba(${cr},${cg},${cb},${0.75 * vDim})`)
          hg2.addColorStop(0.3, `rgba(${cr},${cg},${cb},${0.26 * vDim})`)
          hg2.addColorStop(1, `rgba(${cr},${cg},${cb},0)`)
          ctx.fillStyle = hg2
          ctx.beginPath()
          ctx.arc(pr.sx, pr.sy, hR, 0, 6.283)
          ctx.fill()
          // 머리의 심 — 하얗게 빛나는 한 점
          ctx.fillStyle = `rgba(255,248,240,${0.95 * vDim})`
          ctx.beginPath()
          ctx.arc(pr.sx, pr.sy, size * 0.7, 0, 6.283)
          ctx.fill()

          /* 반짝임 — 눈길이 가되 광고처럼 깜빡이진 않게.
             평소엔 은은한 십자 빛, 몇 초에 한 번 '반짝' 하고 길게 뻗었다가 잦아듭니다. */
          const ph = reduced ? 0.5 : (t / cycle + orbit.phase) % 1
          const glint = reduced ? 0 : Math.exp(-Math.pow((ph - 0.12) / 0.06, 2)) // 짧고 또렷한 봉우리
          const flare = 0.45 + 0.55 * glint
          const spin = reduced ? 0 : Math.sin(t * 0.6) * 0.18
          const spike = (len, wid, alpha, ang) => {
            const cx = Math.cos(ang)
            const cy = Math.sin(ang)
            for (const dir of [1, -1]) {
              const ex2 = pr.sx + cx * len * dir
              const ey2 = pr.sy + cy * len * dir
              const g = ctx.createLinearGradient(pr.sx, pr.sy, ex2, ey2)
              g.addColorStop(0, `rgba(255,250,242,${alpha * vDim})`)
              g.addColorStop(0.12, `rgba(${cr},${cg},${cb},${alpha * vDim})`)
              g.addColorStop(0.55, `rgba(${cr},${cg},${cb},${alpha * 0.5 * vDim})`)
              g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`)
              ctx.strokeStyle = g
              ctx.lineWidth = wid
              ctx.beginPath()
              ctx.moveTo(pr.sx, pr.sy)
              ctx.lineTo(ex2, ey2)
              ctx.stroke()
            }
          }
          const L = size * (3.2 + 6.5 * glint)
          spike(L, 1.4, 0.85 * flare, spin) // 가로
          spike(L, 1.4, 0.85 * flare, spin + Math.PI / 2) // 세로
          spike(L * 0.45, 1, 0.5 * flare, spin + Math.PI / 4) // 대각선은 짧게
          spike(L * 0.45, 1, 0.5 * flare, spin - Math.PI / 4)
          if (glint > 0.05) {
            // 반짝이는 순간 머리 둘레로 한 번 번지는 빛
            const fg = ctx.createRadialGradient(pr.sx, pr.sy, 0, pr.sx, pr.sy, size * 6)
            fg.addColorStop(0, `rgba(${cr},${cg},${cb},${0.7 * glint * vDim})`)
            fg.addColorStop(0.4, `rgba(${cr},${cg},${cb},${0.3 * glint * vDim})`)
            fg.addColorStop(1, `rgba(${cr},${cg},${cb},0)`)
            ctx.fillStyle = fg
            ctx.beginPath()
            ctx.arc(pr.sx, pr.sy, size * 6, 0, 6.283)
            ctx.fill()
          }

          // 꼬리를 따라 흩날리는 금빛 가루 — 머리에서 떨어져 나와 꼬리 끝으로 흘러가며 사라집니다
          if (!reduced) {
            const DUST = 7
            const nx = -uy // 꼬리에 수직인 방향
            const ny = ux
            for (let i = 0; i < DUST; i++) {
              const f = (t * 0.32 + i / DUST) % 1 // 0: 머리 → 1: 꼬리 끝
              const wob = Math.sin(i * 12.9898 + t * 1.3) * size * (0.6 + f * 1.8)
              const dx = pr.sx + ux * tailLen * f + nx * wob
              const dy = pr.sy + uy * tailLen * f + ny * wob
              const tw = 0.5 + 0.5 * Math.sin(t * 7 + i * 2.1) // 가루마다 따로 반짝
              const a = (1 - f) * tw * 0.9 * vDim
              if (a < 0.03) continue
              const r = Math.max(0.8, size * 0.32 * (1 - f * 0.5))
              const [pr2, pg2, pb2] = palette[i % palette.length] // 가루도 색색으로
              ctx.fillStyle = `rgba(${pr2},${pg2},${pb2},${a})`
              ctx.beginPath()
              ctx.arc(dx, dy, r, 0, 6.283)
              ctx.fill()
              if (tw > 0.85 && f < 0.6) {
                // 가장 밝을 때만 작은 십자
                ctx.strokeStyle = `rgba(255,244,224,${a * 0.7})`
                ctx.lineWidth = 0.8
                ctx.beginPath()
                ctx.moveTo(dx - r * 3, dy)
                ctx.lineTo(dx + r * 3, dy)
                ctx.moveTo(dx, dy - r * 3)
                ctx.lineTo(dx, dy + r * 3)
                ctx.stroke()
              }
            }
          }

          // 이름표 — 누를 수 있는 손님이라는 걸 알 수 있게, 작고 조용하게
          if (vDim > 0.5 && pr.sx > 0 && pr.sx < width && pr.sy > 0 && pr.sy < height) {
            ctx.globalCompositeOperation = 'source-over'
            ctx.font = labelFont
            ctx.textAlign = 'center'
            ctx.textBaseline = 'top'
            const ly = pr.sy + size * 2.2 + 6
            ctx.fillStyle = 'rgba(4,5,10,0.55)'
            // 이름표 — accent 낱말만 굵게, 손님 고유의 색으로 (나머지는 은은하게)
            const name = v.name
            const ai = v.accent ? name.indexOf(v.accent) : -1
            const parts =
              ai < 0
                ? [[name, false]]
                : [[name.slice(0, ai), false], [v.accent, true], [name.slice(ai + v.accent.length), false]].filter(
                    ([s]) => s
                  )
            const fontOf = (bold) => (bold ? labelFontBold : labelFont)
            let total = 0
            for (const [s, b] of parts) {
              ctx.font = fontOf(b)
              total += ctx.measureText(s).width
            }
            // 화면 가장자리에서 이름이 잘리지 않게
            const padX = 8
            let x0 = Math.max(8 + padX, Math.min(width - 8 - padX - total, pr.sx - total / 2))
            // 이름표 바탕 — 별 무리 위를 지나도 글자가 묻히지 않게 어두운 알약을 깝니다
            const bx = x0 - padX
            const bw = total + padX * 2
            const by = ly - 3
            const bh = 21
            ctx.fillStyle = 'rgba(6,8,16,0.72)'
            ctx.strokeStyle = `rgba(${hr},${hg},${hb},0.35)`
            ctx.lineWidth = 1
            ctx.beginPath()
            if (ctx.roundRect) ctx.roundRect(bx, by, bw, bh, bh / 2)
            else ctx.rect(bx, by, bw, bh)
            ctx.fill()
            ctx.stroke()
            ctx.textAlign = 'left'
            for (const [s, b] of parts) {
              ctx.font = fontOf(b)
              // '혜성'은 또렷한 밝은 빛으로, '산타'는 손님 고유의 색으로
              ctx.fillStyle = b
                ? `rgba(${hr},${Math.min(255, hg + 40)},${Math.min(255, hb + 30)},1)`
                : 'rgba(255,240,228,0.96)'
              ctx.fillText(s, x0, b ? ly - 0.5 : ly + 0.5)
              x0 += ctx.measureText(s).width
            }
            ctx.globalCompositeOperation = 'lighter'
          }
          // 새로 나타난 날 — 알림과 함께 혜성에서 빛의 고리가 세 번 퍼집니다 (어디 있는지 보이도록)
          const hello = p.visitorHello
          if (hello?.ids?.includes(v.id)) {
            const since = (Date.now() - hello.at) / 1000
            if (since < 4.5) {
              for (let k = 0; k < 3; k++) {
                const life = (since - k * 0.7) / 1.8
                if (life <= 0 || life >= 1) continue
                ctx.strokeStyle = `rgba(${hr},${hg},${hb},${(1 - life) * 0.7})`
                ctx.lineWidth = 2 * (1 - life) + 0.6
                ctx.beginPath()
                ctx.arc(pr.sx, pr.sy, size * 2 + life * 70, 0, 6.283)
                ctx.stroke()
              }
            }
          }
          scene.visitorHits.push({ id: v.id, sx: pr.sx, sy: pr.sy, r: Math.max(26, size * 4) })
        }
      }

      // 온기 파문
      for (let i = scene.ripples.length - 1; i >= 0; i--) {
        const r = scene.ripples[i]
        const life = (now - r.born) / 1100
        const v = byId.get(r.id)
        if (life >= 1 || !v?.pr) {
          scene.ripples.splice(i, 1)
          continue
        }
        ctx.strokeStyle = `rgba(255,176,103,${((1 - life) * 0.4).toFixed(3)})`
        ctx.lineWidth = 1.4 * (1 - life)
        ctx.beginPath()
        ctx.arc(v.pr.sx, v.pr.sy, 10 + life * 90, 0, 6.283)
        ctx.stroke()
      }

      ctx.globalCompositeOperation = 'source-over'
      scene.lastProjected = byId
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    /* ----- 조작 -----
       손가락 하나면 돌리고, 둘이면 벌려서 다가갑니다.
       예전에는 휠 이벤트만 있어서 휴대폰에서는 확대·축소가 아예 안 됐습니다. */
    const pointers = new Map()
    const clampDist = (v) => Math.max(260, Math.min(14000, v)) // 좁은 화면의 전체 은하 거리(최대 14000)까지 물러날 수 있게
    let drag = null
    let moved = 0
    let pinch = null

    const coarse = window.matchMedia?.('(pointer: coarse)').matches
    const PICK_R = coarse ? 42 : 28

    const onDown = (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      scene.idleSpin = false
      try {
        canvas.setPointerCapture(e.pointerId)
      } catch {
        /* 이미 놓인 포인터 — 무시 */
      }
      if (pointers.size === 1) {
        drag = { x: e.clientX, y: e.clientY }
        moved = 0
        canvas.classList.add('dragging')
      } else if (pointers.size === 2) {
        drag = null
        const [a, b] = [...pointers.values()]
        pinch = { span: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)), dist: scene.cam.tDist }
      }
    }

    const onMove = (e) => {
      if (!pointers.has(e.pointerId)) return
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })

      if (pinch && pointers.size >= 2) {
        const [a, b] = [...pointers.values()]
        const span = Math.hypot(a.x - b.x, a.y - b.y)
        if (span > 12) {
          scene.cam.tDist = clampDist(pinch.dist * (pinch.span / span))
          scene.idleTimer = performance.now() + 2600
        }
        moved = 999 // 핀치는 탭이 아니다
        return
      }

      if (!drag) return
      const dx = e.clientX - drag.x
      const dy = e.clientY - drag.y
      moved += Math.abs(dx) + Math.abs(dy)
      scene.cam.tYaw -= dx * 0.0042
      scene.cam.tPitch = Math.max(-1.1, Math.min(1.1, scene.cam.tPitch + dy * 0.0034))
      drag.x = e.clientX
      drag.y = e.clientY
    }

    const release = (e, tapped) => {
      const had = pointers.delete(e.pointerId)
      if (pointers.size < 2) pinch = null
      if (pointers.size === 0) {
        canvas.classList.remove('dragging')
        if (tapped && had && drag && moved < 8) pick(e.clientX, e.clientY)
        drag = null
        scene.idleTimer = performance.now() + 2600
      } else if (pointers.size === 1) {
        // 핀치에서 손가락 하나가 떨어진 뒤 — 남은 손가락으로 이어서 돌린다
        const [only] = [...pointers.values()]
        drag = { x: only.x, y: only.y }
        moved = 999
      }
    }

    const onUp = (e) => release(e, true)
    const onCancel = (e) => release(e, false)

    const onWheel = (e) => {
      e.preventDefault()
      scene.idleSpin = false
      scene.cam.tDist = clampDist(scene.cam.tDist * (1 + (e.deltaY > 0 ? 0.12 : -0.12)))
      scene.idleTimer = performance.now() + 2600
    }

    const pick = (cx, cy) => {
      const rect = canvas.getBoundingClientRect()
      const x = cx - rect.left
      const y = cy - rect.top
      // 손님별이 먼저 — 은하 가장자리에 혼자 떠 있어서 잔별과 겹칠 일이 거의 없습니다
      for (const h of scene.visitorHits || []) {
        if (Math.hypot(h.sx - x, h.sy - y) < Math.max(PICK_R, h.r)) {
          propsRef.current.onVisitor?.(h.id)
          return
        }
      }
      let best = null
      let bestDist = PICK_R
      for (const v of scene.lastProjected?.values() || []) {
        if (!v.pr) continue
        const d = Math.hypot(v.pr.sx - x, v.pr.sy - y)
        if (d < bestDist) {
          bestDist = d
          best = v.star
        }
      }
      propsRef.current.onSelect(best ? best.id : null)
    }

    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onCancel)
    canvas.addEventListener('wheel', onWheel, { passive: false })

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onCancel)
      canvas.removeEventListener('wheel', onWheel)
    }
  }, [])

  return <canvas ref={canvasRef} className="sky" aria-label={tr('galaxy.aria')} />
}
