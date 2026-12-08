import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { photoOf, hasPhoto } from '../lib/photo.js'
import { relativeWhen, readWhen, isAnniversary, yearsAgo } from '../lib/time.js'
import { emotionOf, EMOTION_COLORS, cssColor } from '../lib/emotionColor.js'
import StarGuard from './StarGuard.jsx'
import { isFeatureOnce } from '../lib/policy.js'
import { isForeign, myLanguage } from '../lib/lang.js'
import { storage } from '../lib/storage.js'
import { siteOrigin } from '../lib/platform.js'
import { shareLink } from '../lib/native.js'
import { t, tx, emotionLabel, lang } from '../i18n/index.js'

/**
 * 카드 공유 동의를 받기 시작한 때 (한국 시간 2026-10-30 0시).
 * 이 전에 뜬 별은 운영자가 띄운 별이 대부분이라 문장을 카드에 그대로 담고,
 * 이후에 뜬 남의 별은 '공식 계정 소개'를 허락한 별만 문장을 담습니다.
 */
const CARD_CONSENT_FROM = Date.parse('2026-10-30T00:00:00+09:00')
const isBeforeCardConsent = (createdAt) => {
  const t = Date.parse(createdAt)
  return Number.isFinite(t) && t < CARD_CONSENT_FROM
}

/** 빈 줄로 나뉜 문단들 — 한 줄짜리 줄바꿈은 문단 안에 그대로 남습니다 */
function paragraphsOf(text = '') {
  const parts = text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
  return parts.length ? parts : [text.trim()]
}

/**
 * 잔별 카드
 * 우주 뷰에서는 보이지 않던 사진이, 여기서만 어두운 톤으로 깔립니다.
 */
export default function StarCard({
  star,
  me,
  reach,
  open = true,
  readAt,
  shine,
  onWarm,
  onReply,
  onReport,
  onBlock,
  onNotice,
  onAllowFeature,
  onRemove,
  onClose,
  kin,
  kinMore,
  onMoreKin,
  backTo,
  backIsMine,
  onOpenStar,
  onBack,
}) {
  const [draft, setDraft] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [viewPhoto, setViewPhoto] = useState(false) // 사진 크게 보기
  // 옮겨 읽기 — null이면 원문, 글자가 담기면 번역문을 보고 있는 중
  const [translated, setTranslated] = useState(null)
  const [translating, setTranslating] = useState(false)
  const bodyRef = useRef(null)

  useEffect(() => {
    setDraft('')
    setConfirmRemove(false) // 다른 별을 열면 물음은 닫힙니다
    setViewPhoto(false)
    setTranslated(null)
    setTranslating(false)
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }, [star?.id])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      if (viewPhoto) setViewPhoto(false) // 크게 보던 사진부터 닫습니다
      else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, viewPhoto])

  if (!star) return <section className="card" aria-hidden="true" />

  const photo = photoOf(star)
  const mine = star.authorId === me.id
  const warmed = (star.warmedBy || []).includes(me.id)
  // 내 말로 쓰이지 않은 별인가 — '옮겨 읽기'를 보여줄지
  const foreign = isForeign(star)

  /** 지금 이 별을 내 말로 옮겨 읽기 */
  const readInMyLanguage = async () => {
    if (translating) return
    setTranslating(true)
    try {
      setTranslated(await storage.translate(star.id, myLanguage()))
    } catch {
      onNotice?.(t('card.translateFail'))
    } finally {
      setTranslating(false)
    }
  }
  const replies = star.replies || []
  const anniversary = isAnniversary(star.createdAt)

  const submit = (e) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    onReply(star.id, text)
    setDraft('')
  }

  /**
   * 이 별 하나를 보냅니다.
   * 링크는 /s/<id> — 서버가 이 글이 담긴 미리보기를 붙여 보내주는 주소입니다.
   * 카카오톡에서 글 한 줄이 그대로 보이는 건 그 덕분이에요.
   */
  const share = async () => {
    // 앱에서 열려도 받는 사람에게는 janbyeol.com 주소가 가야 합니다
    // 영어·일본어 화면에서 보낸 링크는 미리보기도 그 말로 (?l=en · ?l=ja — api/s/[id].js)
    const url = `${siteOrigin()}/s/${star.id}${lang === 'ko' ? '' : `?l=${lang}`}`
    const text = star.text.length > 40 ? `${star.text.slice(0, 40)}…` : star.text
    try {
      const how = await shareLink({ title: t('brand'), text, url })
      if (how === 'copied') onNotice?.(t('card.copied'))
    } catch {
      /* 사용자가 공유창을 닫은 것 — 알릴 일이 아닙니다 */
    }
  }

  /**
   * 카드로 간직하기 — 인스타그램 스토리에 올리기 좋은 9:16 이미지와 움직이는 영상.
   * 링크 공유(위의 share)는 그대로 두고, 그 옆에 하나 더 둡니다.
   * 카드 그리는 코드는 무거워서 누를 때만 불러옵니다 (처음 화면 무게에 더해지지 않게).
   * 남의 별 문장은 '공식 계정에 소개되어도 좋아요'를 허락한 별만 카드에 담고,
   * 허락하지 않은 별은 문장 대신 '누군가의 사소한 하루'로만 적습니다.
   * 단, 카드 기능이 생기기 전에 뜬 별(대부분 운영자가 띄운 별)은 문장을 그대로 담습니다.
   */
  const keepAsCard = async () => {
    try {
      const { openCardSheet } = await import('../lib/card-sheet.js')
      const emotion = emotionOf(star)
      openCardSheet(
        {
          id: star.id,
          text: star.text,
          category: emotion,
          createdAt: star.createdAt,
          empathyCount: star.warmth || 0,
          color: EMOTION_COLORS[emotion],
          allowCardShare: star.allowFeature === true || isBeforeCardConsent(star.createdAt),
        },
        mine ? 'mine' : 'comfort',
        { onLinkShare: share }
      )
    } catch {
      onNotice?.(t('card.sheetFail'))
    }
  }

  return (
    <section className={`card${open ? ' open' : ''}`} aria-live="polite">
      <span className="grip" aria-hidden="true" />
      <button className="close" onClick={onClose} aria-label={t('common.close')}>
        ×
      </button>
      {/* 남의 별에만 — 내 글을 내가 신고할 일은 없으니까요 */}
      {!mine && onReport && (
        <StarGuard star={star} onReport={onReport} onBlock={onBlock} onDone={onNotice} />
      )}

      {/* 글과 온기·별빛을 한 스크롤에 담습니다.
          예전엔 글(cardhead)이 줄어들지 않는 칸이라, 긴 글은 카드 높이를 넘는 만큼 잘려 보였어요.
          이제는 얼마나 길게 썼든 카드 안에서 끝까지 내려 읽을 수 있습니다. */}
      <div className="cardscroll" ref={bodyRef}>
      <div className={`cardhead${hasPhoto(star) ? ' haspic' : ''}`}>
        {/* 사진은 카드 위쪽에 또렷하게, 아래로만 글 쪽으로 스며들게.
            예전엔 글 뒤에 42% 밝기로 깔려서 무엇을 찍었는지 거의 안 보였어요.
            누르면 크게 볼 수 있습니다. */}
        {photo && (
          <button
            type="button"
            className="photo"
            style={{ backgroundImage: `url(${photo})` }}
            onClick={() => setViewPhoto(true)}
            aria-label={t('card.viewPhoto')}
          />
        )}
        {shine && (
          <div className="shinebadge">
            <span className="shinebadge-star" aria-hidden="true" />
            <b>{t('card.shine')}</b>
          </div>
        )}
        <div className="meta">
          {/* 하늘에서 본 그 별의 색 그대로 — 어떤 마음의 이야기인지 */}
          <span className="dot" style={{ color: cssColor(EMOTION_COLORS[emotionOf(star)]) }} />
          <em className="emo" style={{ color: cssColor(EMOTION_COLORS[emotionOf(star)]) }}>
            {emotionLabel(emotionOf(star))}
          </em>
          <em>
            {mine ? t('card.mine') : ''}
            {relativeWhen(star.createdAt)}
          </em>
          {/* 하늘의 별길을 놓쳤더라도, 여는 순간 바로 알 수 있게 */}
          {readAt && <em className="seen">{readWhen(readAt)}</em>}
        </div>
        {/* 글쓴이가 끊어 쓴 자리를 지킵니다.
            한 덩어리로 쏟아놓으면 열 줄짜리 벽이 되고, 읽는 사람은 숨 쉴 데가 없습니다.
            빈 줄은 문단으로, 한 줄 줄바꿈은 그대로. 빈 줄을 아무리 많이 넣어도
            문단 사이 간격은 한 번만 벌어집니다 — 카드가 찢어지지 않도록. */}
        <div className={`body${star.text.length > 150 ? ' long' : ''}`}>
          {paragraphsOf(translated ?? star.text).map((para, i) => (
            <p key={i}>{para}</p>
          ))}
        </div>

        {/* 옮겨 읽기 — 내 말로 쓰이지 않은 별에만 조용히 붙습니다.
            눌렀을 때 비로소 번역합니다. 미리 다 옮겨두면, 읽히지도 않을 글까지
            옮기느라 돈과 전기를 쓰게 되니까요.
            그리고 원문으로 되돌아올 길을 꼭 남겨둡니다 — 옮긴 글은 끝내
            그 사람이 쓴 그 문장은 아니거든요. */}
        {foreign && (
          <div className="translateline">
            {translated ? (
              <button type="button" onClick={() => setTranslated(null)}>
                {t('card.original')}
              </button>
            ) : (
              <button type="button" disabled={translating} onClick={readInMyLanguage}>
                {translating ? t('card.translating') : t('card.translate')}
              </button>
            )}
          </div>
        )}
        {/* 온기 — 글을 다 읽은 바로 그 자리에서 건넬 수 있게, 글 끝에 둡니다.
            온기는 남이 건네는 것 — 내 별에는 버튼 없이 받은 온기만 보여줍니다.
            내가 내 별에 온기를 더하면 '몇 명의 밤을 비췄어요'가 거짓말이 되니까요. */}
        <div className="warmline">
          {!mine && (
            <button className={`warmbtn${warmed ? ' on' : ''}`} onClick={() => onWarm(star.id)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M12 3c2.5 3.2 1 4.8 0 6-1.4 1.7-2.6 3-2.6 5A4.6 4.6 0 0 0 12 19a4.6 4.6 0 0 0 4.6-5c0-1.5-.8-2.6-1.6-3.6" />
              </svg>
              {t('card.warm')}
              <i className="warmspark" aria-hidden="true" />
              <i className="warmspark two" aria-hidden="true" />
            </button>
          )}
          <span className="count">{mine ? t('card.warmthMine') : t('card.warmth')} {star.warmth || 0}</span>
          {/* 종이비행기 — 온기 옆, 오른쪽 끝. 누르면 카드 창이 열립니다 (이미지 · 움직이는 카드 · 링크 보내기) */}
          <button className="sharebtn" onClick={keepAsCard} aria-label={t('card.shareAria')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21.5 2.5 10.6 13.4" />
              <path d="M21.5 2.5 14.6 21.2l-4-7.8-7.8-4z" />
            </svg>
            {t('card.share')}
          </button>
        </div>
        {/* 태그는 화면에 적지 않습니다.
            글 끝에 '바다 · 피로 · 일' 같은 낱말이 붙으면, 방금 읽은 이야기를
            세 단어로 분류해버리는 느낌이 듭니다. 잔별에서 할 일은 아니에요.
            다만 태그 자체는 살아 있습니다 — 별이 은하 어디쯤에 자리잡을지,
            무슨 색으로 빛날지를 이 값이 정합니다 (galaxy.js, emotionColor.js). */}
        {anniversary && (
          <p className="anniversary">{t('card.anniversary', { n: yearsAgo(star.createdAt) })}</p>
        )}

        {/* 내 잔별에만 — 글이 끝나는 자리에 둡니다.
            글을 다 읽고 "이건 내리고 싶다"는 마음이 드는 지점이 바로 여기라서요.
            한 번에 지우지 않고 한 번 더 묻습니다. 되돌릴 수 없으니까요. */}
        {mine && onRemove && (
          <div className="removeone">
            {confirmRemove ? (
              <>
                <span>{t('card.removeWarn')}</span>
                <button type="button" className="yes" onClick={() => onRemove(star.id)}>
                  {t('card.removeYes')}
                </button>
                <button type="button" onClick={() => setConfirmRemove(false)}>
                  {t('card.removeNo')}
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setConfirmRemove(true)}>
                {t('card.remove')}
              </button>
            )}
          </div>
        )}
        {/* '이 마음은 N명의 잔별 M개에 닿아 있어요'는 뺐습니다. 숫자가 둘이라 읽히지 않았고,
            내 별에서는 아래 '별거 아니라 생각한 이 한 줄이, N명의 밤을 비췄어요' 한 줄이면 충분해요. */}
      </div>

      <div className="cardbody">
        {/* 닮은 별에서 왔다면 — 내 잔별로 한 번에 돌아가기 */}
        {backTo && onBack && (
          <button type="button" className="kinback" onClick={() => onBack(backTo)}>
            {backIsMine ? t('card.backMine') : t('card.backPrev')}
          </button>
        )}

        {/* 이 별 곁으로 모인 별들 — 하늘에서도 곁으로 모여들지만, 손가락으로 고르기 쉽게 여기에도 나란히.
            하나를 누르면 그 별 곁으로 또 다른 별들이 모여요. 꼬리에 꼬리를 물고 읽어 나가는 길입니다. */}
        {kin && kin.length === 0 && (
          <p className="kin-empty">
            {t('card.kinEmpty')}
          </p>
        )}

        {kin && kin.length > 0 && (
          <section className="kin" aria-label={mine ? t('card.kinMine') : t('card.kinOther')}>
            <h4>
              {mine ? t('card.kinMine') : t('card.kinOther')} <b>{kin.length}</b>
            </h4>
            <ul>
              {kin.map((k) => (
                <li key={k.id}>
                  <button type="button" onClick={() => onOpenStar?.(k.id)}>
                    <span
                      className="kin-dot"
                      style={{ color: cssColor(EMOTION_COLORS[emotionOf(k)]) }}
                      aria-hidden="true"
                    />
                    <span className="kin-text">{k.text}</span>
                    <em>{relativeWhen(k.createdAt)}</em>
                  </button>
                </li>
              ))}
            </ul>
            {kinMore && (
              <button type="button" className="kinmore" onClick={() => onMoreKin?.()}>
                {t('card.kinMore')}
              </button>
            )}
          </section>
        )}

        {mine && star.warmth > 0 && (
          <p className="glowline">
            {tx('card.glow', { n: <b>{t('card.glowPeople', { n: star.warmth })}</b> })}
          </p>
        )}

        {/* 소개를 허락한 내 잔별에만 — 이 별 하나만 골라 거둘 수 있게 조용한 한 줄을 둡니다.
            허락은 처음 띄울 때 한 번 묻고, 전체 선택은 나의 성단에서 바꿉니다 (약관 제9조). */}
        {mine && onAllowFeature && star.allowFeature === true && (
          <p className="featureon">
            <span>{t('card.featureOn')}</span>
            <button
              type="button"
              onClick={() => {
                onAllowFeature(star.id, false)
                onNotice?.(t('card.featureOffDone'))
              }}
            >
              {t('card.featureOffOne')}
            </button>
          </p>
        )}

        {/* 10월 15일 전까지는 예전처럼, 아직 허락하지 않은 내 잔별에서도 허락할 수 있게 */}
        {mine && onAllowFeature && star.allowFeature !== true && !isFeatureOnce() && (
          <label className="featuretoggle">
            <input
              type="checkbox"
              checked={false}
              onChange={(e) => {
                if (!e.target.checked) return
                onAllowFeature(star.id, true)
                onNotice?.(t('card.featureAllowDone'))
              }}
            />
            <span>{t('card.featureAllow')}</span>
          </label>
        )}

        <div className="threads">
          {replies.length === 0 ? (
            <p className="empty">
              {t('card.repliesEmpty1')}
              <br />
              {t('card.repliesEmpty2')}
            </p>
          ) : (
            replies.map((r) => (
              <div className="thread" key={r.id}>
                <i />
                <p>
                  <b>{r.who}</b>
                  {r.text}
                </p>
              </div>
            ))
          )}
        </div>
      </div>

      </div>

      {/* 별빛 이어가기 — 눈에 잘 띄지 않던 자리라, 작은 별 하나가 은은하게 반짝이며 부릅니다.
          쓰기 시작하면 반짝임은 멈추고 또렷하게 켜진 채로, '잇기'가 따뜻해집니다. */}
      <form className={`replybar${draft.trim() ? ' ready' : ''}`} onSubmit={submit}>
        <span className="replyspark" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M12 2.5c.6 4.6 2.3 7.3 9.5 9.5-7.2 2.2-8.9 4.9-9.5 9.5-.6-4.6-2.3-7.3-9.5-9.5 7.2-2.2 8.9-4.9 9.5-9.5z" />
          </svg>
        </span>
        <input
          id="reply-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t('card.replyPh')}
          aria-label={t('card.replyAria')}
          maxLength={80}
        />
        <button type="submit">{t('card.replySend')}</button>
      </form>
      {/* 카드는 움직임(transform)이 걸려 있어 그 안에서는 '화면 가득'이 카드 크기로 갇힙니다.
          그래서 화면 맨 바깥(body)에 따로 띄웁니다. */}
      {viewPhoto && photo && createPortal(
        <div className="photoview" role="dialog" aria-label={t('card.photo')} onClick={() => setViewPhoto(false)}>
          <img src={photo} alt={t('card.photoAlt')} />
          <button type="button" className="photoview-close" aria-label={t('card.photoClose')}>
            ×
          </button>
        </div>,
        document.body
      )}
    </section>
  )
}
