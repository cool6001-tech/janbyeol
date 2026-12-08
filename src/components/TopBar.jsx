import { useEffect, useRef, useState } from 'react'
import { ContactMail } from './Contact.jsx'
import { t, lang, setLang, LANGS, LANG_NAMES, legalPath } from '../i18n/index.js'

/**
 * 두 버튼은 같은 우주를 보는 두 시점입니다.
 * 지금 어느 시점인지가 눈에 보이도록 켜진 쪽을 표시합니다.
 *
 * 그 옆의 ? 는 작은 메뉴입니다 — 늘 같은 자리에, 눈에 띄지 않게.
 *   · 안내 다시 보기
 *   · 잔별 이야기 (/story 소개 페이지)
 *   · 잔별을 만든 사람에게 → 같은 자리에서 메일 주소로 바뀝니다
 */
export default function TopBar({ clusterCount, mineMode, onToggleMine, onCosmos, onHelp, onIntro, onMenuOpen }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [view, setView] = useState('menu') // 'menu' | 'mail'
  const wrapRef = useRef(null)
  const btnRef = useRef(null)

  const closeMenu = (restoreFocus = false) => {
    setMenuOpen(false)
    if (restoreFocus) btnRef.current?.focus({ preventScroll: true })
  }

  // 바깥을 누르거나 Esc를 누르면 닫힙니다
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e) => {
      if (!wrapRef.current?.contains(e.target)) setMenuOpen(false)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') closeMenu(true)
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const toggleMenu = () => {
    const next = !menuOpen
    setMenuOpen(next)
    setView('menu')
    if (next) onMenuOpen?.()
  }

  return (
    <div className="topbar">
      <div className="mark">
        <b>잔별</b>
        <span>Janbyeol</span>
      </div>
      <div className="topright">
        {clusterCount > 0 && !mineMode && (
          <span className="chip warmish static" aria-live="polite">
            {t('top.kin', { n: clusterCount })}
          </span>
        )}

        <div className="helpwrap" ref={wrapRef}>
          <button
            ref={btnRef}
            className={`helpbtn${menuOpen ? ' on' : ''}`}
            onClick={toggleMenu}
            aria-haspopup="true"
            aria-expanded={menuOpen}
            aria-label={t('top.menu')}
            title={t('top.menuTitle')}
          >
            ?
          </button>

          {menuOpen && (
            <div className="helpmenu" role={view === 'menu' ? 'menu' : 'dialog'} aria-label={t('top.menu')}>
              {view === 'menu' ? (
                <>
                  <button
                    className="helpitem"
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      closeMenu()
                      onHelp?.()
                    }}
                  >
                    <i className="hi-dot cool" aria-hidden="true" />
                    <span>
                      <b>{t('top.tour')}</b>
                      <small>{t('top.tourSub')}</small>
                    </span>
                  </button>
                  {onIntro && (
                    <button
                      className="helpitem"
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        closeMenu()
                        onIntro()
                      }}
                    >
                      <i className="hi-dot cool" aria-hidden="true" />
                      <span>
                        <b>{t('top.intro')}</b>
                        <small>{t('top.introSub')}</small>
                      </span>
                    </button>
                  )}
                  {/* 잔별 이야기 — 밖에서 처음 온 사람에게 건네는 소개 페이지 (public/story.html) */}
                  {/* 화면 언어에 맞는 소개 페이지로 (story.html · story-en.html · story-ja.html) */}
                  <a className="helpitem" role="menuitem" href={lang === 'ko' ? '/story' : legalPath('story')}>
                    <i className="hi-dot cool" aria-hidden="true" />
                    <span>
                      <b>{t('top.story')}</b>
                      <small>{t('top.storySub')}</small>
                    </span>
                  </a>
                  <div className="helpsep" aria-hidden="true" />
                  <button className="helpitem" role="menuitem" type="button" onClick={() => setView('mail')}>
                    <i className="hi-dot warm" aria-hidden="true" />
                    <span>
                      <b>{t('top.contact')}</b>
                      <small>{t('top.contactSub')}</small>
                    </span>
                    <em aria-hidden="true">›</em>
                  </button>
                  {/* 화면 언어 — 처음엔 폰 언어를 따르고, 여기서 바꾸면 그 말로 기억합니다 */}
                  <div className="helpsep" aria-hidden="true" />
                  <div className="helplang" role="group" aria-label={t('top.lang')}>
                    {LANGS.map((code) => (
                      <button
                        key={code}
                        type="button"
                        lang={code}
                        className={code === lang ? 'on' : ''}
                        aria-pressed={code === lang}
                        onClick={() => code !== lang && setLang(code)}
                      >
                        {LANG_NAMES[code]}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <ContactMail onBack={() => setView('menu')} />
              )}
            </div>
          )}
        </div>

        <div className="segment" role="group" aria-label={t('top.view')}>
          <button className={`chip${mineMode ? ' on' : ''}`} onClick={onToggleMine} aria-pressed={mineMode}>
            {t('top.mine')}
          </button>
          <button className={`chip${mineMode ? '' : ' on'}`} onClick={onCosmos} aria-pressed={!mineMode}>
            {t('top.cosmos')}
          </button>
        </div>
      </div>
    </div>
  )
}
