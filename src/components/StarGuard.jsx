import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n/index.js'

/**
 * 이 별이 불편할 때 — 신고하거나, 이 사람을 그만 보거나
 * ---------------------------------------------------------------
 * 애플 1.2 가 요구하는 기능이지만, 요구받아서 붙이는 것처럼 보이면
 * 이 하늘의 공기가 바뀝니다. 그래서 평소에는 점 세 개로만 있다가
 * 필요한 사람에게만 열립니다.
 *
 * 문구도 신고답지 않게 적었습니다. 잔별에서 일어날 일의 대부분은
 * 범죄가 아니라 "이 사람 글은 지금 나한테 버겁다" 쪽일 테니까요.
 */

const REASONS = [
  // key 는 서버에 남는 신고 사유(한국어 그대로) — 화면 문구만 언어별로
  { key: '괴롭힘', label: t('guard.r.괴롭힘') },
  { key: '혐오', label: t('guard.r.혐오') },
  { key: '성적', label: t('guard.r.성적') },
  { key: '자해', label: t('guard.r.자해') },
  { key: '광고', label: t('guard.r.광고') },
  { key: '기타', label: t('guard.r.기타') },
]

export default function StarGuard({ star, onReport, onBlock, onDone }) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState(null) // 'report' | 'block'
  const [busy, setBusy] = useState(false)
  const rootRef = useRef(null)

  useEffect(() => {
    if (!open) return
    const onAway = (e) => {
      if (!rootRef.current?.contains(e.target)) close()
    }
    const onKey = (e) => e.key === 'Escape' && close()
    document.addEventListener('pointerdown', onAway)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onAway)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const close = () => {
    setOpen(false)
    setMode(null)
  }

  const report = async (reason) => {
    if (busy) return
    setBusy(true)
    try {
      await onReport(star.id, reason)
      onDone?.(t('guard.reported'))
    } catch {
      onDone?.(t('guard.reportFail'))
    } finally {
      setBusy(false)
      close()
    }
  }

  const block = async () => {
    if (busy) return
    setBusy(true)
    try {
      await onBlock(star.authorId)
      onDone?.(t('guard.blocked'))
    } catch {
      onDone?.(t('guard.blockFail'))
    } finally {
      setBusy(false)
      close()
    }
  }

  return (
    <div className="guard" ref={rootRef}>
      <button
        className="guardbtn"
        onClick={() => setOpen((v) => !v)}
        aria-label={t('guard.aria')}
        aria-expanded={open}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="5" cy="12" r="1.6" />
          <circle cx="12" cy="12" r="1.6" />
          <circle cx="19" cy="12" r="1.6" />
        </svg>
      </button>

      {open && (
        <div className="guardmenu" role="menu">
          {mode === null && (
            <>
              <button role="menuitem" onClick={() => setMode('report')}>
                {t('guard.report')}
              </button>
              <button role="menuitem" onClick={() => setMode('block')}>
                {t('guard.block')}
              </button>
            </>
          )}

          {mode === 'report' && (
            <>
              <p className="guardtitle">{t('guard.why')}</p>
              {REASONS.map((r) => (
                <button key={r.key} role="menuitem" disabled={busy} onClick={() => report(r.key)}>
                  {r.label}
                </button>
              ))}
              <button className="guardback" onClick={() => setMode(null)}>
                {t('common.back')}
              </button>
            </>
          )}

          {mode === 'block' && (
            <>
              <p className="guardtitle">
                {t('guard.blockInfo1')}
                <br />
                {t('guard.blockInfo2')}
              </p>
              <button className="guarddanger" disabled={busy} onClick={block}>
                {t('guard.blockYes')}
              </button>
              <button className="guardback" onClick={() => setMode(null)}>
                {t('common.back')}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
