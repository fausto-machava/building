import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Viewer } from '@photo-sphere-viewer/core'
import { MarkersPlugin } from '@photo-sphere-viewer/markers-plugin'
import '@photo-sphere-viewer/core/index.css'
import '@photo-sphere-viewer/markers-plugin/index.css'
import BrandLoader from '../ui/BrandLoader'

function degrees(value) {
  const result = ((value * 180 / Math.PI + 180) % 360 + 360) % 360 - 180
  return Math.round(result * 100) / 100
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character])
}

function toMarker(marker) {
  const label = marker.label || 'Abrir compartimento'
  return {
    id: marker.id,
    html: `<span class="tour-panorama-marker-content"><span class="tour-panorama-marker-icon" aria-hidden="true">➜</span><span class="tour-panorama-marker-label">${escapeHtml(label)}</span></span>`,
    className: 'tour-panorama-marker',
    anchor: 'center center',
    visible: true,
    zIndex: 10,
    size: { width: Math.min(280, 62 + label.length * 8), height: 46 },
    data: { toRoomId: marker.toRoomId },
    position: { yaw: `${marker.yaw}deg`, pitch: `${marker.pitch}deg` },
  }
}

const TourPanoramaCanvas = forwardRef(function TourPanoramaCanvas({
  panorama,
  initialYaw = 0,
  initialPitch = 0,
  markers = [],
  onPositionClick,
  onMarkerSelect,
  onPanoramaReady,
  className = '',
}, ref) {
  const containerRef = useRef(null)
  const viewerRef = useRef(null)
  const markersPluginRef = useRef(null)
  const markersRef = useRef(markers)
  const currentPanoramaRef = useRef('')
  const panoramaRequestRef = useRef(0)
  const readyRef = useRef(false)
  const clickHandlerRef = useRef(onPositionClick)
  const markerHandlerRef = useRef(onMarkerSelect)
  const readyHandlerRef = useRef(onPanoramaReady)
  const positionRef = useRef({ yaw: initialYaw, pitch: initialPitch })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  markersRef.current = markers

  function syncMarkers() {
    markersPluginRef.current?.setMarkers(markersRef.current.map(toMarker))
  }

  function loadPanorama(viewer, source, yaw, pitch, transition = false, retry = 0) {
    const requestId = ++panoramaRequestRef.current
    currentPanoramaRef.current = source
    setLoading(true)
    setError('')
    viewer.setPanorama(source, {
      position: { yaw: `${yaw}deg`, pitch: `${pitch}deg` },
      zoom: 0,
      ...(transition ? { transition: { rotation: true, effect: 'fade' } } : {}),
    }).then(loaded => {
      if (requestId !== panoramaRequestRef.current) return
      if (!loaded) {
        currentPanoramaRef.current = ''
        if (retry < 1) {
          window.requestAnimationFrame(() => {
            if (requestId === panoramaRequestRef.current && viewerRef.current === viewer) {
              loadPanorama(viewer, source, yaw, pitch, transition, retry + 1)
            }
          })
          return
        }
        viewer.loader.hide()
        setError('O carregamento da imagem 360° foi interrompido.')
        setLoading(false)
        return
      }
      syncMarkers()
      setLoading(false)
      readyHandlerRef.current?.()
    }).catch(() => {
      if (requestId !== panoramaRequestRef.current) return
      currentPanoramaRef.current = ''
      viewer.loader.hide()
      setError('Não foi possível carregar esta imagem 360°.')
      setLoading(false)
    })
  }

  useEffect(() => { clickHandlerRef.current = onPositionClick }, [onPositionClick])
  useEffect(() => { markerHandlerRef.current = onMarkerSelect }, [onMarkerSelect])
  useEffect(() => { readyHandlerRef.current = onPanoramaReady }, [onPanoramaReady])
  useEffect(() => {
    positionRef.current = { yaw: initialYaw, pitch: initialPitch }
    if (readyRef.current && viewerRef.current) {
      viewerRef.current.rotate({ yaw: `${initialYaw}deg`, pitch: `${initialPitch}deg` })
    }
  }, [initialYaw, initialPitch])

  useImperativeHandle(ref, () => ({
    getPosition() {
      const position = viewerRef.current?.getPosition()
      if (!position) return null
      return {
        yaw: degrees(position.yaw),
        pitch: Math.round(position.pitch * 180 / Math.PI * 100) / 100,
      }
    },
    zoomIn() {
      viewerRef.current?.zoomIn()
    },
    zoomOut() {
      viewerRef.current?.zoomOut()
    },
    async rotateFullCircle() {
      const viewer = viewerRef.current
      if (!viewer || !readyRef.current) return false
      for (let quarter = 0; quarter < 4; quarter += 1) {
        const position = viewer.getPosition()
        const completed = await viewer.animate({
          yaw: position.yaw + Math.PI / 2,
          pitch: position.pitch,
          speed: '4rpm',
          easing: 'linear',
        })
        if (!completed) return false
      }
      return true
    },
    stopAnimation() {
      viewerRef.current?.stopAnimation()
    },
  }), [])

  useEffect(() => {
    if (!containerRef.current || !panorama) return
    if (!viewerRef.current) {
      const viewer = new Viewer({
        container: containerRef.current,
        navbar: false,
        defaultZoomLvl: 0,
        plugins: [MarkersPlugin.withConfig({
          markers: markersRef.current.map(toMarker),
          clickEventOnMarker: true,
        })],
      })
      viewerRef.current = viewer
      markersPluginRef.current = viewer.getPlugin(MarkersPlugin)
      viewer.addEventListener('ready', () => {
        readyRef.current = true
        viewer.rotate({
          yaw: `${positionRef.current.yaw}deg`,
          pitch: `${positionRef.current.pitch}deg`,
        })
        syncMarkers()
        setLoading(false)
      }, { once: true })
      viewer.addEventListener('click', event => {
        if (event.data.marker || event.data.rightclick) return
        const handler = clickHandlerRef.current
        if (typeof handler !== 'function') return
        handler({
          yaw: degrees(event.data.yaw),
          pitch: Math.round(event.data.pitch * 180 / Math.PI * 100) / 100,
        })
      })
      markersPluginRef.current.addEventListener('select-marker', ({ marker }) => {
        markerHandlerRef.current?.(marker.id, marker.config.data)
      })
      loadPanorama(viewer, panorama, initialYaw, initialPitch)
      return
    }

    if (currentPanoramaRef.current !== panorama) {
      loadPanorama(viewerRef.current, panorama, initialYaw, initialPitch, true)
    } else if (readyRef.current) {
      viewerRef.current.rotate({ yaw: `${initialYaw}deg`, pitch: `${initialPitch}deg` })
      setLoading(false)
    }
  }, [panorama])

  useEffect(() => {
    if (readyRef.current) syncMarkers()
  }, [markers])

  useEffect(() => () => {
    viewerRef.current?.destroy()
    viewerRef.current = null
    markersPluginRef.current = null
    currentPanoramaRef.current = ''
    panoramaRequestRef.current += 1
    readyRef.current = false
  }, [])

  return (
    <div className={`tour-panorama-stage ${className}`}>
      <div ref={containerRef} className="tour-panorama-canvas" />
      {loading && <BrandLoader className="tour-panorama-status" label="A carregar imagem 360°..." inverse />}
      {error && (
        <div className="tour-panorama-status tour-panorama-error" role="alert">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => {
              const viewer = viewerRef.current
              if (viewer) loadPanorama(viewer, panorama, initialYaw, initialPitch)
            }}
          >Tentar novamente</button>
        </div>
      )}
    </div>
  )
})

export default TourPanoramaCanvas
