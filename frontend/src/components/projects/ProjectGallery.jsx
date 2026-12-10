import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Expand, X } from 'lucide-react'

function optimizedImageUrl(url, width = 1600) {
  return url.includes('/image/upload/')
    ? url.replace('/image/upload/', `/image/upload/f_auto,q_auto,w_${width},c_limit/`)
    : url
}

export default function ProjectGallery({ images, projectTitle }) {
  const [activeIndex, setActiveIndex] = useState(null)
  const dialogRef = useRef(null)
  const closeButtonRef = useRef(null)
  const triggerRef = useRef(null)

  const activeImage = activeIndex === null ? null : images[activeIndex]

  useEffect(() => {
    if (activeIndex === null) return undefined

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButtonRef.current?.focus()

    function handleKeyDown(event) {
      if (event.key === 'Escape') setActiveIndex(null)
      if (event.key === 'ArrowLeft') {
        setActiveIndex(current => (current - 1 + images.length) % images.length)
      }
      if (event.key === 'ArrowRight') {
        setActiveIndex(current => (current + 1) % images.length)
      }
      if (event.key === 'Tab') {
        const focusable = [...(dialogRef.current?.querySelectorAll(
          'button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
        ) || [])]
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first?.focus()
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
      triggerRef.current?.focus()
    }
  }, [activeIndex, images.length])

  function openImage(index, trigger) {
    triggerRef.current = trigger
    setActiveIndex(index)
  }

  function move(direction) {
    setActiveIndex(current => (current + direction + images.length) % images.length)
  }

  if (!images.length) {
    return <p className="property-gallery-empty">As imagens deste imóvel estarão disponíveis em breve.</p>
  }

  return (
    <>
      <div className={`property-gallery-grid property-gallery-grid-${images.length}`}>
        {images.map((image, index) => (
          <button
            type="button"
            className={`property-gallery-item property-gallery-item-${index + 1}`}
            key={`${image.publicId || image.url}-${index}`}
            onClick={event => openImage(index, event.currentTarget)}
            aria-label={`Ampliar imagem ${index + 1} de ${projectTitle}`}
          >
            <img
              src={optimizedImageUrl(image.url, index === 0 ? 2200 : 1400)}
              alt={image.name || `${projectTitle} — imagem ${index + 1}`}
              loading={index < 2 ? 'eager' : 'lazy'}
              decoding="async"
            />
            <span className="property-gallery-caption">
              <span>{String(index + 1).padStart(2, '0')}</span>
              <Expand size={16} aria-hidden="true" />
            </span>
          </button>
        ))}
      </div>

      {activeImage && (
        <div className="property-gallery-lightbox" role="presentation" onMouseDown={event => {
          if (event.target === event.currentTarget) setActiveIndex(null)
        }}>
          <section
            ref={dialogRef}
            className="property-gallery-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="gallery-dialog-title"
          >
            <header className="property-gallery-dialog-header">
              <div>
                <span className="eyebrow eyebrow-light">GALERIA DO IMÓVEL</span>
                <h2 id="gallery-dialog-title">{projectTitle}</h2>
              </div>
              <button ref={closeButtonRef} type="button" className="icon-button" onClick={() => setActiveIndex(null)} aria-label="Fechar imagem ampliada">
                <X />
              </button>
            </header>
            <div className="property-gallery-dialog-image">
              <img src={optimizedImageUrl(activeImage.url, 2400)} alt={activeImage.name || `${projectTitle} — imagem ${activeIndex + 1}`} />
            </div>
            <footer className="property-gallery-dialog-footer">
              <button type="button" className="icon-button" onClick={() => move(-1)} aria-label="Imagem anterior"><ArrowLeft /></button>
              <span>{activeIndex + 1} / {images.length}</span>
              <button type="button" className="icon-button" onClick={() => move(1)} aria-label="Imagem seguinte"><ArrowRight /></button>
            </footer>
          </section>
        </div>
      )}
    </>
  )
}
