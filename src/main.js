import './style.css'

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const animatedElements = document.querySelectorAll('[data-animate]')
const parallaxItems = document.querySelectorAll('[data-parallax]')

const revealElements = () => {
  animatedElements.forEach((element) => element.classList.add('is-visible'))
}

if (prefersReducedMotion.matches) {
  revealElements()
} else {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible')
          observer.unobserve(entry.target)
        }
      })
    },
    {
      threshold: 0.2,
      rootMargin: '0px 0px -10% 0px',
    }
  )

  animatedElements.forEach((element) => observer.observe(element))
}

if (parallaxItems.length && !prefersReducedMotion.matches) {
  let ticking = false

  const updateParallax = () => {
    const scrollY = window.scrollY
    parallaxItems.forEach((item) => {
      const speed = Number.parseFloat(item.dataset.parallax || '0.15')
      item.style.setProperty('--parallax-y', `${scrollY * speed}px`)
    })
    ticking = false
  }

  const onScroll = () => {
    if (!ticking) {
      window.requestAnimationFrame(updateParallax)
      ticking = true
    }
  }

  updateParallax()
  window.addEventListener('scroll', onScroll, { passive: true })
}

// The hero clip loops on its own; stop it for people who asked for less motion.
const heroVideo = document.querySelector('[data-hero-video]')
const syncHeroVideo = () => {
  if (!(heroVideo instanceof HTMLVideoElement)) return
  if (prefersReducedMotion.matches) {
    heroVideo.pause()
  } else {
    heroVideo.play().catch(() => {})
  }
}
syncHeroVideo()

prefersReducedMotion.addEventListener('change', (event) => {
  if (event.matches) {
    revealElements()
  }
  syncHeroVideo()
})

// Content comes from site.json, which editors change in the admin panel.
// Treat it as untrusted: text is only ever written with textContent, and
// every link is checked here before it reaches an href or iframe src.
const safeUrl = (url) => {
  if (typeof url !== 'string') return null
  const value = url.trim()
  if (!value) return null
  // A path on this site. "//host" and "/\host" are refused: browsers read
  // them as another website.
  if (value.startsWith('/')) return /^\/(?![/\\])/.test(value) ? value : null
  try {
    const { protocol } = new URL(value)
    return ['https:', 'http:', 'mailto:'].includes(protocol) ? value : null
  } catch {
    return null
  }
}

const safeWebUrl = (url) => {
  const value = safeUrl(url)
  return value && /^https?:\/\//i.test(value) ? value : null
}

// The donation iframe may only ever point at GoFundMe's own widget.
const gofundmeWidgetUrl = (url) => {
  const value = safeWebUrl(url)
  if (!value) return null
  const { protocol, hostname, pathname } = new URL(value)
  if (protocol !== 'https:' || !['www.gofundme.com', 'gofundme.com'].includes(hostname)) return null
  const campaign = pathname.replace(/\/+$/, '').replace(/\/widget(\/[a-z]+)?$/, '')
  if (!campaign.startsWith('/f/')) return null
  return `https://www.gofundme.com${campaign}/widget/large`
}

const isEmail = (value) => typeof value === 'string' && /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(value.trim())

const asText = (value) => (value === null || value === undefined ? '' : String(value))

/**
 * Splits text by double newlines into paragraphs.
 * Lines starting with '-' or '•' within a paragraph become a <ul> list.
 * Single newlines within a paragraph are preserved via white-space: pre-line in CSS.
 */
const formatText = (container, text) => {
  const paragraphs = asText(text).split(/\n{2,}/)
  paragraphs.forEach((para) => {
    const trimmed = para.trim()
    if (!trimmed) return
    const lines = trimmed.split('\n').filter((l) => l.trim())
    const allBullets = lines.length > 1 && lines.every((l) => /^[-•]/.test(l.trim()))
    if (allBullets) {
      const ul = document.createElement('ul')
      lines.forEach((l) => {
        const li = document.createElement('li')
        li.textContent = l.replace(/^[-•]\s*/, '').trim()
        ul.appendChild(li)
      })
      container.appendChild(ul)
    } else {
      const p = document.createElement('p')
      p.textContent = trimmed
      container.appendChild(p)
    }
  })
}

// Only real entries: an empty or half-saved list item must not break the page.
const listItems = (value) => (Array.isArray(value) ? value.filter((item) => item !== null && item !== undefined) : null)

const applyContent = (content) => {
  if (!content || typeof content !== 'object' || Array.isArray(content)) return

  document.querySelectorAll('[data-content]').forEach((element) => {
    const key = element.dataset.content
    if (!key || content[key] === undefined) return
    if (typeof content[key] === 'object' && content[key] !== null) return
    element.textContent = asText(content[key])

    if (key === 'ticketButtonLabel' && element instanceof HTMLAnchorElement) {
      const ticketUrl = safeWebUrl(content.ticketUrl)
      if (ticketUrl) element.href = ticketUrl
    }
  })

  document.querySelectorAll('[data-email-link]').forEach((element) => {
    if (element instanceof HTMLAnchorElement && isEmail(content.email)) {
      element.href = `mailto:${content.email.trim()}`
    }
  })

  document.querySelectorAll('[data-content-link]').forEach((element) => {
    const key = element.dataset.contentLink
    if (!key) return

    if (element instanceof HTMLAnchorElement) {
      const href = safeUrl(content[key])
      if (!href) return
      if (key === 'gofundmeUrl' && !gofundmeWidgetUrl(href)) return
      element.href = href
      if (key.startsWith('privacyDocument')) {
        element.removeAttribute('aria-disabled')
        element.setAttribute('target', '_blank')
        element.setAttribute('rel', 'noopener noreferrer')
      }
    }

    if (element instanceof HTMLIFrameElement) {
      // GoFundMe is the only iframe editors can change; anything else is ignored.
      const src = key === 'gofundmeUrl' ? gofundmeWidgetUrl(content[key]) : null
      if (src && element.src !== src) element.src = src
    }
  })

  document.querySelectorAll('[data-content-image]').forEach((element) => {
    const key = element.dataset.contentImage
    if (!key || !(element instanceof HTMLImageElement)) return
    const src = safeUrl(content[key])
    if (src && !src.startsWith('mailto:')) element.src = src
  })

  const travelSections = document.querySelector('[data-list="travelSections"]')
  const travelItems = listItems(content.travelSections)
  if (travelSections && travelItems) {
    travelSections.replaceChildren()
    travelItems.forEach((item) => {
      const details = document.createElement('details')
      details.className = 'travel-option'
      const summary = document.createElement('summary')
      summary.textContent = asText(item.title)
      details.appendChild(summary)
      formatText(details, item.description)
      travelSections.appendChild(details)
    })
  }

  const faqList = document.querySelector('[data-list="faqs"]')
  const faqItems = listItems(content.faqs)
  if (faqList && faqItems) {
    faqList.replaceChildren()
    faqItems.forEach((item, index) => {
      const details = document.createElement('details')
      if (index === 0) details.open = true
      const summary = document.createElement('summary')
      summary.textContent = asText(item.question)
      details.appendChild(summary)
      formatText(details, item.answer)
      faqList.appendChild(details)
    })
  }

  const partnersList = document.querySelector('[data-list="partners"]')
  const partnerItems = listItems(content.partners)
  if (partnersList && partnerItems) {
    partnersList.replaceChildren()
    partnerItems.forEach((partner) => {
      const div = document.createElement('div')
      div.className = 'sponsor'
      div.textContent = asText(partner)
      partnersList.appendChild(div)
    })
  }
}

const buildId = import.meta.env.VITE_BUILD_ID || 'dev'

fetch(`./content/site.json?v=${buildId}`)
  .then((response) => {
    if (!response.ok) {
      throw new Error('Failed to load content')
    }
    return response.json()
  })
  .then((data) => {
    applyContent(data)
    // Inside the Tina admin preview: enable live editing.
    if (window.parent !== window) {
      import('./tina-preview.js').then(({ initTinaPreview }) => initTinaPreview(data, applyContent))
    }
  })
  .catch((error) => {
    console.warn('Content load error:', error)
  })
