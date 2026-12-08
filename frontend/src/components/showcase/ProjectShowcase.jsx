import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

const categoryLabels = {
  intro: 'Introdução',
  concept: 'Conceito arquitectónico',
  construction: 'Construção e estrutura',
  exterior: 'Exterior',
  interior: 'Espaços interiores',
  details: 'Detalhes e acabamentos',
  conclusion: 'Conclusão',
}

function getOptimizedImageUrl(url) {
  return url.includes('/image/upload/')
    ? url.replace('/image/upload/', '/image/upload/f_auto,q_auto,w_1800,c_limit/')
    : url
}

export default function ProjectShowcase({ project }) {
  const rootRef = useRef(null)
  const trackRef = useRef(null)
  const stageRef = useRef(null)
  const progressRef = useRef(null)
  const scrollTriggerRef = useRef(null)
  const mobileSceneRefs = useRef([])
  const [activeIndex, setActiveIndex] = useState(0)
  const [failedImages, setFailedImages] = useState(() => new Set())

  const scenes = useMemo(() => (project.showcase?.scenes || [])
    .filter(scene => scene.enabled && scene.title?.trim() && scene.imageUrl)
    .sort((left, right) => left.order - right.order), [project.showcase?.scenes])

  useEffect(() => {
    setActiveIndex(0)
    setFailedImages(new Set())
  }, [project._id, project.showcase])

  useEffect(() => {
    if (!('IntersectionObserver' in window)) return undefined
    const observer = new IntersectionObserver(entries => {
      const visible = entries
        .filter(entry => entry.isIntersecting)
        .sort((left, right) => right.intersectionRatio - left.intersectionRatio)[0]
      if (visible) {
        const index = mobileSceneRefs.current.indexOf(visible.target)
        if (index >= 0) setActiveIndex(index)
      }
    }, { threshold: [0.35, 0.6] })
    mobileSceneRefs.current.forEach(scene => scene && observer.observe(scene))
    return () => observer.disconnect()
  }, [scenes])

  const moveToScene = useCallback(index => {
    const targetIndex = Math.max(0, Math.min(scenes.length - 1, index))
    if (window.matchMedia('(max-width: 899px)').matches) {
      mobileSceneRefs.current[targetIndex]?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setActiveIndex(targetIndex)
      return
    }

    const trigger = scrollTriggerRef.current
    if (trigger && scenes.length > 1) {
      const progress = targetIndex / (scenes.length - 1)
      window.scrollTo({
        top: trigger.start + (trigger.end - trigger.start) * progress,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      })
    } else {
      setActiveIndex(targetIndex)
    }
  }, [scenes.length])

  useLayoutEffect(() => {
    if (!rootRef.current || scenes.length < 2) return undefined

    const context = gsap.context(() => {
      const imageLayers = gsap.utils.toArray('[data-showcase-image]', rootRef.current)
      const textLayers = gsap.utils.toArray('[data-showcase-copy]', rootRef.current)
      gsap.set(imageLayers.slice(1), { autoAlpha: 0, scale: 1.08 })
      gsap.set(textLayers.slice(1), { autoAlpha: 0, y: 22 })
      gsap.set(progressRef.current, { scaleX: 0 })

      const media = gsap.matchMedia()
      media.add('(min-width: 900px) and (prefers-reduced-motion: no-preference)', () => {
        const timeline = gsap.timeline({
          scrollTrigger: {
            trigger: trackRef.current,
            pin: stageRef.current,
            start: 'top top',
            end: () => `+=${window.innerHeight * (scenes.length - 1)}`,
            scrub: 0.8,
            anticipatePin: 1,
            invalidateOnRefresh: true,
            onUpdate: trigger => {
              const nextIndex = Math.min(scenes.length - 1, Math.floor(trigger.progress * (scenes.length - 1) + 0.25))
              setActiveIndex(current => current === nextIndex ? current : nextIndex)
              gsap.set(progressRef.current, { scaleX: trigger.progress })
            },
            onRefresh: trigger => gsap.set(progressRef.current, { scaleX: trigger.progress }),
          },
        })
        scrollTriggerRef.current = timeline.scrollTrigger

        timeline.fromTo(imageLayers[0], {
          scale: 1.16,
          xPercent: -2,
          rotationY: -3,
          transformPerspective: 1400,
        }, {
          scale: 1.09,
          xPercent: 2,
          rotationY: 2,
          duration: 1,
        }, 0)

        for (let index = 1; index < scenes.length; index += 1) {
          const position = index - 1
          const direction = index % 2 === 0 ? -1 : 1
          timeline.to(imageLayers[index - 1], {
            autoAlpha: 0,
            scale: 1.16,
            xPercent: direction * -2,
            rotationY: direction * -3,
            duration: 0.8,
          }, position)
          timeline.fromTo(imageLayers[index], {
            autoAlpha: 0,
            scale: 1.16,
            xPercent: direction * 2,
            rotationY: direction * 3,
            transformPerspective: 1400,
          }, {
            autoAlpha: 1,
            scale: 1.09,
            xPercent: direction * -2,
            rotationY: direction * -2,
            duration: 0.9,
          }, position)
          timeline.to(textLayers[index - 1], { autoAlpha: 0, y: -16, duration: 0.4 }, position)
          timeline.fromTo(textLayers[index], { autoAlpha: 0, y: 22 }, { autoAlpha: 1, y: 0, duration: 0.55 }, position + 0.15)
        }

        return () => {
          scrollTriggerRef.current = null
        }
      })

      media.add('(max-width: 899px) and (prefers-reduced-motion: no-preference)', () => {
        gsap.utils.toArray('[data-showcase-mobile-scene]', rootRef.current).forEach(scene => {
          const image = scene.querySelector('.showcase-mobile-image .showcase-image')
          gsap.fromTo(scene, { autoAlpha: 0.55, y: 24 }, {
            autoAlpha: 1,
            y: 0,
            duration: 0.7,
            ease: 'power2.out',
            scrollTrigger: { trigger: scene, start: 'top 82%', once: true },
          })
          if (image) {
            gsap.fromTo(image, {
              scale: 1.12,
              yPercent: 5,
              rotationY: -1,
              transformPerspective: 1000,
            }, {
              scale: 1.04,
              yPercent: -5,
              rotationY: 1,
              ease: 'none',
              scrollTrigger: {
                trigger: scene,
                start: 'top bottom',
                end: 'bottom top',
                scrub: true,
              },
            })
          }
        })
      })

      return () => media.revert()
    }, rootRef)

    return () => {
      context.revert()
      scrollTriggerRef.current = null
    }
  }, [scenes])

  useEffect(() => {
    const nextScene = scenes[activeIndex + 1]
    if (!nextScene) return
    const image = new Image()
    image.src = getOptimizedImageUrl(nextScene.imageUrl)
  }, [activeIndex, scenes])

  if (!project.showcase?.enabled || scenes.length === 0) return null

  function markImageUnavailable(index) {
    setFailedImages(current => current.has(index) ? current : new Set(current).add(index))
  }

  function renderSceneImage(scene, index, className) {
    return failedImages.has(index)
      ? <div className={`${className} showcase-image-fallback`} role="img" aria-label={`Imagem indisponível: ${scene.title}`} />
      : <img
          className={className}
          src={getOptimizedImageUrl(scene.imageUrl)}
          alt={`${project.title || project.name} — ${scene.title}`}
          loading={index === 0 ? 'eager' : 'lazy'}
          fetchPriority={index === 0 ? 'high' : 'auto'}
          decoding="async"
          onError={() => markImageUnavailable(index)}
        />
  }

  function renderConclusionActions(index) {
    if (index !== scenes.length - 1) return null
    return <div className="showcase-actions">
      <a href="#project-information" className="showcase-link">Consultar detalhes <ArrowDown size={15} /></a>
      <Link to="/orcamento" className="showcase-link showcase-link-primary">Solicitar orçamento <ArrowRight size={15} /></Link>
    </div>
  }

  return (
    <section className="project-showcase" ref={rootRef} aria-labelledby="project-showcase-title">
      <header className="showcase-heading">
        <span className="eyebrow">APRESENTAÇÃO IMERSIVA DO IMÓVEL</span>
        <h2 id="project-showcase-title">{project.showcase.title || 'Uma história em cada espaço.'}</h2>
        <p>Descubra os diferentes espaços e perspectivas deste projecto.</p>
      </header>

      {scenes.length > 1 && <nav className="showcase-mobile-nav" aria-label="Etapas da apresentação">
        <button type="button" className="showcase-arrow" onClick={() => moveToScene(activeIndex - 1)} disabled={activeIndex === 0} aria-label="Etapa anterior"><ArrowLeft size={17} /></button>
        <span>{String(activeIndex + 1).padStart(2, '0')} / {String(scenes.length).padStart(2, '0')}</span>
        <button type="button" className="showcase-arrow" onClick={() => moveToScene(activeIndex + 1)} disabled={activeIndex === scenes.length - 1} aria-label="Próxima etapa"><ArrowRight size={17} /></button>
        <div className="showcase-dots">
          {scenes.map((scene, index) => <button type="button" key={`${scene.title}-mobile-dot-${index}`} className={index === activeIndex ? 'showcase-dot is-active' : 'showcase-dot'} aria-label={`Ir para etapa ${index + 1}: ${scene.title}`} aria-current={index === activeIndex ? 'step' : undefined} onClick={() => moveToScene(index)} />)}
        </div>
      </nav>}

      <div className="showcase-track" ref={trackRef}>
        <div className="showcase-stage" ref={stageRef}>
          <div className="showcase-images" aria-hidden="true">
            {scenes.map((scene, index) => (
              <div
                key={`${scene.imageUrl}-${index}`}
                className={`showcase-image-layer${index === activeIndex ? ' is-active' : ''}`}
                data-showcase-image
              >
                {index >= activeIndex - 1 && index <= activeIndex + 1 && renderSceneImage(scene, index, 'showcase-image')}
              </div>
            ))}
            <div className="showcase-image-shade" />
          </div>

          <div className="showcase-stage-content">
            <div className="showcase-scene-copy" aria-live="polite">
              {scenes.map((scene, index) => (
                <article
                  key={`${scene.title}-${index}`}
                  className={`showcase-copy-layer${index === activeIndex ? ' is-active' : ''}`}
                  data-showcase-copy
                  aria-hidden={index !== activeIndex}
                >
                  <span className="showcase-category">{categoryLabels[scene.category] || 'Projecto'}</span>
                  <span className="showcase-scene-number">{String(index + 1).padStart(2, '0')} / {String(scenes.length).padStart(2, '0')}</span>
                  <h3>{scene.title}</h3>
                  {scene.description && <p>{scene.description}</p>}
                  {renderConclusionActions(index)}
                </article>
              ))}
            </div>

            {scenes.length > 1 && (
              <div className="showcase-controls" aria-label="Navegação do Showcase">
                <button type="button" className="showcase-arrow" onClick={() => moveToScene(activeIndex - 1)} disabled={activeIndex === 0} aria-label="Etapa anterior"><ArrowLeft size={17} /></button>
                <div className="showcase-progress" aria-label={`Etapa ${activeIndex + 1} de ${scenes.length}`}>
                  <span>{String(activeIndex + 1).padStart(2, '0')}</span>
                  <div className="showcase-progress-track"><span ref={progressRef} /></div>
                  <span>{String(scenes.length).padStart(2, '0')}</span>
                </div>
                <button type="button" className="showcase-arrow" onClick={() => moveToScene(activeIndex + 1)} disabled={activeIndex === scenes.length - 1} aria-label="Próxima etapa"><ArrowRight size={17} /></button>
                <nav className="showcase-dots" aria-label="Escolher etapa">
                  {scenes.map((scene, index) => (
                    <button
                      type="button"
                      key={`${scene.title}-dot-${index}`}
                      className={index === activeIndex ? 'showcase-dot is-active' : 'showcase-dot'}
                      aria-label={`Ir para etapa ${index + 1}: ${scene.title}`}
                      aria-current={index === activeIndex ? 'step' : undefined}
                      onClick={() => moveToScene(index)}
                    />
                  ))}
                </nav>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="showcase-mobile-scenes">
        {scenes.map((scene, index) => (
          <article
            key={`${scene.imageUrl}-mobile-${index}`}
            className="showcase-mobile-scene"
            data-showcase-mobile-scene
            ref={element => { mobileSceneRefs.current[index] = element }}
            onFocus={() => setActiveIndex(index)}
          >
            <div className="showcase-mobile-image">{renderSceneImage(scene, index, 'showcase-image')}</div>
            <div className="showcase-mobile-copy">
              <span className="showcase-category">{String(index + 1).padStart(2, '0')} / {String(scenes.length).padStart(2, '0')} · {categoryLabels[scene.category] || 'Projecto'}</span>
              <h3>{scene.title}</h3>
              {scene.description && <p>{scene.description}</p>}
              {renderConclusionActions(index)}
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
