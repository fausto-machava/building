import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Maximize, Pause, Play, ZoomIn, ZoomOut } from 'lucide-react'
import BrandLoader from '../ui/BrandLoader'

const TourPanoramaCanvas = lazy(() => import('./TourPanoramaCanvas'))

export default function ProjectTourViewer({ tour, title }) {
  const experienceRef = useRef(null)
  const panoramaRef = useRef(null)
  const rooms = useMemo(
    () => (tour?.rooms || []).filter(room => room.panorama?.url).sort((a, b) => a.order - b.order),
    [tour],
  )
  const floors = useMemo(() => {
    const roomFloorIds = new Set(rooms.map(room => room.floorId))
    return (tour?.floors || [])
      .filter(floor => roomFloorIds.has(floor.id))
      .sort((a, b) => a.order - b.order)
  }, [rooms, tour])
  const startRoom = rooms.find(room => room.id === tour?.initialRoomId) || rooms[0]
  const [activeRoomId, setActiveRoomId] = useState(startRoom?.id || '')
  const [panoramaLoaded, setPanoramaLoaded] = useState(false)
  const [autoTour, setAutoTour] = useState(false)
  const [autoTourCycle, setAutoTourCycle] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [fullscreenError, setFullscreenError] = useState('')
  const activeRoom = rooms.find(room => room.id === activeRoomId) || startRoom
  const activeFloor = floors.find(floor => floor.id === activeRoom?.floorId)
  const [selectedFloorId, setSelectedFloorId] = useState(activeFloor?.id || '')
  const roomsOnFloor = rooms.filter(room => room.floorId === selectedFloorId)
  const floor = floors.find(item => item.id === selectedFloorId)

  useEffect(() => {
    setActiveRoomId(startRoom?.id || '')
    setSelectedFloorId(startRoom?.floorId || '')
    setPanoramaLoaded(false)
    setAutoTour(false)
  }, [tour, startRoom?.id, startRoom?.floorId])

  useEffect(() => {
    if (activeRoom?.floorId && activeRoom.floorId !== selectedFloorId) {
      setSelectedFloorId(activeRoom.floorId)
    }
    setPanoramaLoaded(false)
  }, [activeRoom?.id, activeRoom?.floorId, selectedFloorId])

  useEffect(() => {
    if (!autoTour || !panoramaLoaded || rooms.length === 0) return undefined
    let active = true
    async function rotateAndAdvance() {
      const completed = await panoramaRef.current?.rotateFullCircle()
      if (!active || !completed) return
      if (rooms.length === 1) {
        setAutoTourCycle(cycle => cycle + 1)
        return
      }
      setActiveRoomId(currentRoomId => {
        const index = rooms.findIndex(room => room.id === currentRoomId)
        return rooms[(index + 1 + rooms.length) % rooms.length].id
      })
    }
    rotateAndAdvance()
    return () => {
      active = false
      panoramaRef.current?.stopAnimation()
    }
  }, [autoTour, autoTourCycle, panoramaLoaded, activeRoom?.id, rooms])

  useEffect(() => {
    function updateFullscreenState() {
      setIsFullscreen(document.fullscreenElement === experienceRef.current)
    }
    document.addEventListener('fullscreenchange', updateFullscreenState)
    return () => document.removeEventListener('fullscreenchange', updateFullscreenState)
  }, [])

  const roomById = useMemo(() => new Map(rooms.map(room => [room.id, room])), [rooms])
  const links = useMemo(
    () => (tour?.links || [])
      .filter(link => link.fromRoomId === activeRoom?.id && roomById.has(link.toRoomId))
      .map(link => {
        const destinationName = roomById.get(link.toRoomId)?.name || 'Compartimento'
        return {
          id: link.id,
          toRoomId: link.toRoomId,
          yaw: link.yaw,
          pitch: link.pitch,
          label: link.text?.trim() || destinationName,
          destinationName,
        }
      }),
    [activeRoom?.id, roomById, tour],
  )

  if (!activeRoom) return null

  function chooseRoom(roomId) {
    const room = roomById.get(roomId)
    if (!room) return
    setAutoTour(false)
    setActiveRoomId(room.id)
    setSelectedFloorId(room.floorId)
  }

  async function toggleFullscreen() {
    if (!experienceRef.current) return
    setFullscreenError('')
    try {
      if (document.fullscreenElement === experienceRef.current) {
        await document.exitFullscreen()
      } else {
        await experienceRef.current.requestFullscreen()
      }
    } catch {
      setFullscreenError('Não foi possível activar o ecrã inteiro neste navegador.')
    }
  }

  function chooseNearestRoom(event) {
    if (!roomsOnFloor.length) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - bounds.left) / bounds.width * 100
    const y = (event.clientY - bounds.top) / bounds.height * 100
    const nearest = roomsOnFloor.reduce((best, room) => {
      const distance = (room.x - x) ** 2 + (room.y - y) ** 2
      return !best || distance < best.distance ? { room, distance } : best
    }, null)
    if (nearest) chooseRoom(nearest.room.id)
  }

  return (
    <section ref={experienceRef} className="tour-experience" aria-labelledby="public-tour-title">
      <h2 id="public-tour-title" className="sr-only">Apresentação imersiva de {title}</h2>
      <div className="tour-public-panorama">
        <Suspense fallback={<BrandLoader className="tour-panorama-stage tour-panorama-loading" label="A carregar o visualizador 360°..." inverse />}>
          <>
            <TourPanoramaCanvas
              ref={panoramaRef}
              panorama={activeRoom.panorama.url}
              initialYaw={activeRoom.initialYaw}
              initialPitch={activeRoom.initialPitch}
              markers={links}
              onPanoramaReady={() => setPanoramaLoaded(true)}
              onMarkerSelect={(_markerId, markerData) => chooseRoom(markerData?.toRoomId)}
            />
            <div className="tour-current-room" aria-live="polite">
              <img src="/ico.png" alt="" />
              <span className="tour-current-room-copy">
                <strong>{activeRoom.name}</strong>
                <small>{title}</small>
              </span>
            </div>
            <aside className="tour-floor-panel" aria-label="Planta e pisos do projecto">
              <nav className="tour-floor-tabs" aria-label="Pisos">
                {floors.map(item => (
                  <button
                    key={item.id}
                    className={item.id === selectedFloorId ? 'active' : ''}
                    type="button"
                    aria-pressed={item.id === selectedFloorId}
                    onClick={() => {
                      const firstRoom = rooms.find(room => room.floorId === item.id)
                      if (firstRoom) chooseRoom(firstRoom.id)
                    }}
                  >{item.name}</button>
                ))}
              </nav>
              {floor?.plan?.url ? (
                <>
                  <div className="tour-plan-map tour-public-plan-map">
                    <div className="tour-public-plan-image" role="group" aria-label={`Seleccione um marcador na planta do piso ${floor.name} para abrir um compartimento`} onClick={chooseNearestRoom}>
                      <img src={floor.plan.url} alt={`Planta do piso ${floor.name}`} loading="lazy" />
                      {roomsOnFloor.map((room, index) => (
                        <button
                          key={room.id}
                          className={`tour-plan-room-marker is-clickable${room.id === activeRoom.id ? ' is-positioning' : ''}`}
                          style={{ left: `${room.x}%`, top: `${room.y}%` }}
                          type="button"
                          title={room.name}
                          aria-label={`Abrir ${room.name}`}
                          aria-current={room.id === activeRoom.id ? 'location' : undefined}
                          onClick={event => { event.stopPropagation(); chooseRoom(room.id) }}
                        >{index + 1}</button>
                      ))}
                    </div>
                  </div>
                  <p className="tour-plan-hint">Seleccione um número na planta para abrir esse compartimento.</p>
                </>
              ) : (
                <div className="tour-plan-empty">A planta deste piso estará disponível em breve.</div>
              )}
            </aside>
            {fullscreenError && <p className="tour-fullscreen-error" role="alert">{fullscreenError}</p>}
            {links.length > 0 && (
              <nav className="tour-exit-links" aria-label={`Setas a partir de ${activeRoom.name}`}>
                {links.map(link => (
                  <button key={link.id} type="button" aria-label={`Abrir ${link.destinationName}${link.label !== link.destinationName ? ` — ${link.label}` : ''}`} onClick={() => chooseRoom(link.toRoomId)}>
                    <ArrowRight size={16} aria-hidden="true" />
                    <span className="tour-exit-link-copy">
                      <strong>{link.label}</strong>
                      {link.label !== link.destinationName && <small aria-hidden="true">{link.destinationName}</small>}
                    </span>
                  </button>
                ))}
              </nav>
            )}
            <p className="tour-interaction-hint">Arraste para explorar. Use as setas, a planta ou os nomes abaixo para mudar de compartimento.</p>
          </>
        </Suspense>
      </div>
      <nav className="tour-bottom-bar" aria-label="Controlos do tour">
        <div className="tour-room-tabs" aria-label="Compartimentos">
          {rooms.map(room => (
            <button
              key={room.id}
              className={room.id === activeRoom.id ? 'active' : ''}
              type="button"
              aria-current={room.id === activeRoom.id ? 'location' : undefined}
              onClick={() => chooseRoom(room.id)}
            >{room.name}</button>
          ))}
        </div>
        <div className="tour-actions">
          <button
            type="button"
            className={autoTour ? 'active' : ''}
            aria-pressed={autoTour}
            onClick={() => setAutoTour(value => !value)}
          >{autoTour ? <Pause size={16} /> : <Play size={16} />}<span>{autoTour ? 'Pausar tour' : 'Tour automático'}</span></button>
          <button type="button" aria-label="Afastar" title="Afastar" onClick={() => panoramaRef.current?.zoomOut()}><ZoomOut size={17} /></button>
          <button type="button" aria-label="Aproximar" title="Aproximar" onClick={() => panoramaRef.current?.zoomIn()}><ZoomIn size={17} /></button>
          <button type="button" aria-label={isFullscreen ? 'Sair do ecrã inteiro' : 'Ecrã inteiro'} title={isFullscreen ? 'Sair do ecrã inteiro' : 'Ecrã inteiro'} onClick={toggleFullscreen}><Maximize size={17} /></button>
        </div>
      </nav>
    </section>
  )
}
