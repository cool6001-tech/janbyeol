import { useRef } from 'react'
import { relativeWhen, yearsAgo } from '../lib/time.js'
import { subjectParticle } from '../lib/korean.js'
import Account, { AccountFooter } from './Account.jsx'
import { isFeatureOnce } from '../lib/policy.js'
import { t, tx, lang, tagLabel } from '../i18n/index.js'

/**
 * 나의 성단 — 저장된 기록이 회고가 되는 화면
 * 차트는 한 가지 색만 씁니다. 길이가 크기를 말하니 색까지 일할 필요가 없어요.
 */
export default function ConstellationPanel({
  data,
  sheet = false,
  open = true,
  onToggle,
  onClose,
  onSelectStar,
  roadCount = 0,
  onClearRoad,
  onContact,
  me,
  onNotice,
  featurePref,
  onFeaturePref,
}) {
  const { count, warmth, starlight, tagRanking, brightest, anniversaries } = data
  const maxTag = Math.max(1, ...tagRanking.map((t) => t.count))
  const topTag = tagRanking[0]

  /* 손잡이는 톡 눌러도, 위아래로 쓸어도 열리고 닫힙니다.
     손잡이 모양을 보면 사람들은 대개 끌어올리려 하니까요. */
  const swipe = useRef(null)
  const onDown = (e) => {
    swipe.current = { y: e.clientY, dy: 0 }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onMove = (e) => {
    if (swipe.current) swipe.current.dy = e.clientY - swipe.current.y
  }
  const onUp = () => {
    const s = swipe.current
    swipe.current = null
    if (!s) return
    if (Math.abs(s.dy) < 10) onToggle?.()
    else if (s.dy < -26 && !open) onToggle?.()
    else if (s.dy > 26 && open) onToggle?.()
  }

  return (
    <aside
      className={`panel${sheet ? ' sheet' : ''}${open ? ' open' : ''}`}
      aria-label={t('panel.aria')}
    >
      {/* 좁은 화면에서는 손잡이만 남기고 접힙니다 — 평소엔 하늘이 화면 전체 */}
      {/* 접혀 있을 땐 손잡이뿐 아니라 제목 줄 어디를 눌러도 펼쳐집니다.
          손잡이(38px)만 눌리던 때는 '나의 성단' 글자를 눌러도 반응이 없어 못 찾는 분이 많았어요. */}
      <header
        className="panelhead"
        onClick={(e) => {
          if (!sheet || open) return
          if (e.target.closest('.grab, .close')) return
          onToggle?.()
        }}
      >
        {sheet && (
          <button
            className="grab"
            type="button"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={() => (swipe.current = null)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onToggle?.()
              }
            }}
            aria-expanded={open}
            aria-label={open ? t('panel.fold') : t('panel.unfold')}
          >
            <span className="grip" />
          </button>
        )}
        <div className="paneltitle">
          <h2>{t('panel.title')}</h2>
          <p>
            {sheet && !open
              ? t('panel.peek', { stars: count, warmth })
              : t('panel.lit')}
          </p>
        </div>
        {onClose && open && (
          <button className="close static" onClick={onClose} aria-label={t('panel.closeList')} title={t('panel.closeList')}>
            ×
          </button>
        )}
      </header>

      <div className="panelbody">
        {count === 0 ? (
          <p className="empty">
            {t('panel.empty1')}
            <br />
            {t('panel.empty2')}
          </p>
        ) : (
          <>
            <div className="figures">
              <div className="figure">
                <b>{count}</b>
                <span>{t('panel.figStars')}</span>
              </div>
              <div className="figure warm">
                <b>{warmth}</b>
                <span>{t('panel.figWarmth')}</span>
              </div>
              <div className="figure">
                <b>{starlight}</b>
                <span>{t('panel.figLight')}</span>
              </div>
            </div>

            {/* 내 글 목록을 가장 먼저 — 고르면 그 잔별이 열립니다 */}
            {/* 이 패널의 주인공 — 내가 띄운 잔별. 한 장 한 장 카드로, 내 별의 색(호박빛)으로 */}
            <section className="block mystars">
              <h3>
                {t('panel.all')} <b className="mylist-count">{count}</b>
              </h3>
              <ul className="mylist">
                {data.mine.map((s) => (
                  <li key={s.id}>
                    <button onClick={() => onSelectStar(s.id)}>
                      <i className="mylist-mark" aria-hidden="true" />
                      <span className="mylist-text">{s.text}</span>
                      <em>{relativeWhen(s.createdAt)}</em>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            {brightest && (
              <button className="brightest" onClick={() => onSelectStar(brightest.id)}>
                <span className="eyebrow">{t('panel.brightest')}</span>
                <p>{brightest.text}</p>
                <em>
                  {t('card.glow', { n: t('card.glowPeople', { n: brightest.warmth }) })}
                </em>
              </button>
            )}

            {anniversaries.length > 0 && (
              <section className="block">
                <h3>{t('panel.lastYear')}</h3>
                {anniversaries.map((s) => (
                  <button className="memory" key={s.id} onClick={() => onSelectStar(s.id)}>
                    <span className="eyebrow">{t('panel.yearsAgo', { n: yearsAgo(s.createdAt) })}</span>
                    <p>{s.text}</p>
                  </button>
                ))}
              </section>
            )}

            <section className="block">
              <h3>{t('panel.trail')}</h3>
              {topTag && (
                <p className="lede">
                  {tx('panel.topTag', {
                    tag: <b>‘{tagLabel(topTag.tag)}’</b>,
                    p: lang === 'ko' ? subjectParticle(topTag.tag) : '',
                  })}
                </p>
              )}
              <ul className="bars">
                {tagRanking.slice(0, 6).map((row) => (
                  <li key={row.tag} title={t('panel.barTitle', { tag: tagLabel(row.tag), n: row.count })}>
                    <span className="barlabel">{tagLabel(row.tag)}</span>
                    <span className="bartrack">
                      <span className="barfill" style={{ width: `${(row.count / maxTag) * 100}%` }} />
                    </span>
                    <span className="barvalue">{row.count}</span>
                  </li>
                ))}
              </ul>
            </section>

          </>
        )}

        {/* 공식 계정 소개 — 처음 띄울 때 한 번 고른 것을 여기서 언제든 바꿉니다 (약관 제9조) */}
        {onFeaturePref && featurePref !== undefined && isFeatureOnce() && (
          <section className="block featurepref">
            <h3>{t('panel.feature')}</h3>
            <label className="featuretoggle">
              <input
                type="checkbox"
                checked={featurePref === true}
                onChange={async (e) => {
                  const on = e.target.checked
                  try {
                    await onFeaturePref(on)
                    onNotice?.(
                      on
                        ? t('panel.featureOn')
                        : t('panel.featureOff')
                    )
                  } catch {
                    onNotice?.(t('panel.featureFail'))
                  }
                }}
              />
              <span>{t('panel.featureLabel')}</span>
            </label>
            <p className="featurepref-note">
              {t('panel.featureNote')}
            </p>
          </section>
        )}

        {me && <Account me={me} onNotice={onNotice} />}

        {roadCount > 0 && (
          <footer className="panelfoot">
            <p>
              {t('panel.road', { n: roadCount })}
            </p>
            <button
              onClick={() => {
                if (window.confirm(t('panel.roadConfirm'))) onClearRoad?.()
              }}
            >
              {t('panel.roadClear')}
            </button>
          </footer>
        )}

        {/* '내 잔별 거두기'(전부 지우기)는 뺐습니다.
            이제 별 하나하나를 그 카드에서 거둘 수 있으니, 여기 또 두면
            "전부 지우기"가 먼저 눈에 띄는 패널이 됩니다.
            계정까지 통째로 지우는 길은 맨 아래 AccountFooter 에 남아 있습니다. */}

        {/* 맨 아래 — 내 기록을 다 돌아본 뒤에야 닿는 자리. 조용히, 그러나 편지처럼. */}
        {onContact && (
          <button className="contactinvite" type="button" onClick={onContact}>
            <span className="contactinvite-text">{t('panel.contact')}</span>
            <span className="contactinvite-go">{t('panel.contactGo')}</span>
          </button>
        )}

        {me && <AccountFooter onNotice={onNotice} />}
      </div>
    </aside>
  )
}
