import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Check, ImagePlus, LoaderCircle, Plus, Trash2, X } from 'lucide-react'
import api, { getErrorMessage } from '../../services/api'

const TourPanoramaCanvas = lazy(() => import('../tour/TourPanoramaCanvas'))

function emptyTour(tour = {}) {
  return {
    floors: (tour.floors || []).map(floor => ({ ...floor })),
    rooms: (tour.rooms || []).map(room => ({ ...room })),
    links: (tour.links || []).map(link => ({ ...link })),
    initialRoomId: tour.initialRoomId || '',
  }
}

function assetPreview(image) {
  return image?.thumbnail?.url || image?.url || ''
}

function UploadProgress({ label, progress }) {
  return (
    <div className="w-full max-w-xs">
      <div className="mb-1 flex items-center justify-between gap-2 text-xs text-slate-600" role="status">
        <span className="flex items-center gap-2"><LoaderCircle className="animate-spin" size={14} />{label}</span>
        <span>{progress}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label={label} aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress}>
        <div className="h-full rounded-full bg-gold transition-[width] duration-200" style={{ width: `${progress}%` }} />
      </div>
    </div>
  )
}

function reorder(items, id, direction) {
  const sorted = [...items].sort((a, b) => a.order - b.order)
  const index = sorted.findIndex(item => item.id === id)
  const targetIndex = index + direction
  if (index < 0 || targetIndex < 0 || targetIndex >= sorted.length) return items
  const current = sorted[index]
  sorted[index] = sorted[targetIndex]
  sorted[targetIndex] = current
  return sorted.map((item, order) => ({ ...item, order }))
}

export default function ProjectTourEditor({ projectId, initialTour, onDirtyChange }) {
  const [tour, setTour] = useState(() => emptyTour(initialTour))
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState('')
  const [progress, setProgress] = useState(0)
  const [notice, setNotice] = useState('')
  const [planEditorFloorId, setPlanEditorFloorId] = useState('')
  const [planMapFocusVersion, setPlanMapFocusVersion] = useState(0)
  const [positioningRoomId, setPositioningRoomId] = useState('')
  const [editingLinksRoomId, setEditingLinksRoomId] = useState('')
  const [placingArrow, setPlacingArrow] = useState(false)
  const [movingLinkId, setMovingLinkId] = useState('')
  const [selectedLinkId, setSelectedLinkId] = useState('')
  const [destinationRoomId, setDestinationRoomId] = useState('')
  const [linkText, setLinkText] = useState('')
  const [previewRoomId, setPreviewRoomId] = useState('')
  const planMapRef = useRef(null)
  const arrowEditorRef = useRef(null)
  const panoramaEditorRef = useRef(null)
  const previewTriggerRef = useRef(null)
  const previewCloseRef = useRef(null)
  const previewDialogRef = useRef(null)

  useEffect(() => {
    setTour(emptyTour(initialTour))
    setDirty(false)
    onDirtyChange?.(false)
    setNotice('')
    setPlanEditorFloorId('')
    setPositioningRoomId('')
    setEditingLinksRoomId('')
    setPlacingArrow(false)
    setMovingLinkId('')
    setSelectedLinkId('')
    setDestinationRoomId('')
    setLinkText('')
    setPreviewRoomId('')
  }, [projectId, initialTour, onDirtyChange])

  useEffect(() => {
    if (!planEditorFloorId) return undefined
    const frame = window.requestAnimationFrame(() => {
      planMapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [planEditorFloorId, planMapFocusVersion, positioningRoomId])

  useEffect(() => {
    if (!editingLinksRoomId) return undefined
    const frame = window.requestAnimationFrame(() => {
      arrowEditorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [editingLinksRoomId])

  const sortedFloors = useMemo(
    () => [...tour.floors].sort((a, b) => a.order - b.order),
    [tour.floors],
  )
  const sortedRooms = useMemo(
    () => [...tour.rooms].sort((a, b) => a.order - b.order),
    [tour.rooms],
  )
  const busy = saving || Boolean(uploading)
  const canUpload = Boolean(projectId) && !dirty && !busy
  const positioningRoom = tour.rooms.find(room => room.id === positioningRoomId)
  const editingLinksRoom = tour.rooms.find(room => room.id === editingLinksRoomId)
  const roomLinks = tour.links.filter(link => link.fromRoomId === editingLinksRoomId)
  const availableDestinationRooms = tour.rooms.filter(room => room.id !== editingLinksRoomId && room.panorama?.url)
  const panoramaRoomCount = tour.rooms.filter(room => room.panorama?.url).length
  const missingPanoramaCount = tour.rooms.length - panoramaRoomCount
  const floorPlanCount = tour.floors.filter(floor => floor.plan?.url).length
  const missingFloorPlanCount = tour.floors.length - floorPlanCount
  const initialRoomReady = tour.rooms.some(room => room.id === tour.initialRoomId && room.panorama?.url)
  const nextStep = dirty
    ? 'Guarde as alterações para continuar a carregar imagens ou editar setas.'
    : !tour.floors.length
      ? 'Comece por adicionar o primeiro piso.'
      : missingFloorPlanCount > 0
        ? `Carregue a planta de ${missingFloorPlanCount} piso${missingFloorPlanCount === 1 ? '' : 's'}.`
      : !tour.rooms.length
        ? 'Adicione compartimentos e associe-os aos pisos.'
        : missingPanoramaCount > 0
          ? `Carregue a imagem 360° de ${missingPanoramaCount} compartimento${missingPanoramaCount === 1 ? '' : 's'}.`
          : !initialRoomReady
            ? 'Defina o compartimento inicial do tour.'
            : panoramaRoomCount > 1 && !tour.links.length
              ? 'Adicione setas para ligar os compartimentos.'
              : 'Pré-visualize o tour para confirmar o percurso.'
  const arrowMarkers = useMemo(() => roomLinks.map(link => ({
    id: link.id,
    yaw: link.yaw,
    pitch: link.pitch,
    label: tour.rooms.find(room => room.id === link.toRoomId)?.name || 'Compartimento',
  })), [roomLinks, tour.rooms])
  const previewRoom = tour.rooms.find(room => room.id === previewRoomId)
  const previewFloor = tour.floors.find(floor => floor.id === previewRoom?.floorId)
  const previewStartRoom = tour.rooms.find(room => room.id === tour.initialRoomId && room.panorama?.url)
  const previewFloors = sortedFloors.filter(floor => tour.rooms.some(room => room.floorId === floor.id && room.panorama?.url))
  const previewLinks = tour.links.filter(link => link.fromRoomId === previewRoomId).map(link => ({
    id: link.id,
    yaw: link.yaw,
    pitch: link.pitch,
    label: link.text?.trim() || tour.rooms.find(room => room.id === link.toRoomId)?.name || 'Compartimento',
  }))

  useEffect(() => {
    if (!previewRoom) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    previewCloseRef.current?.focus()

    function handlePreviewKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setPreviewRoomId('')
        return
      }
      if (event.key !== 'Tab') return
      const focusable = [...(previewDialogRef.current?.querySelectorAll(
        'button:not(:disabled), select:not(:disabled), input:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
      ) || [])].filter(element => element.getClientRects().length > 0)
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handlePreviewKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handlePreviewKeyDown)
      previewTriggerRef.current?.focus()
    }
  }, [Boolean(previewRoom)])

  function updateTour(change) {
    setTour(current => ({ ...current, ...change }))
    setDirty(true)
    onDirtyChange?.(true)
    setNotice('')
  }

  async function saveStructure() {
    if (!projectId) return
    setSaving(true)
    setNotice('')
    try {
      const { data } = await api.put(`/projects/${projectId}/tour`, tour)
      setTour(emptyTour(data.item.tour))
      setDirty(false)
      onDirtyChange?.(false)
      setNotice('A estrutura do tour foi guardada.')
    } catch (error) {
      setNotice(getErrorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  async function uploadImage(entity, entityId, file) {
    if (!file || !projectId) return
    const body = new FormData()
    body.append('image', file)
    setUploading(`${entityId}-${entity}`)
    setProgress(0)
    setNotice('')
    try {
      const path = entity === 'plan'
        ? `/projects/${projectId}/tour/floors/${entityId}/plan`
        : `/projects/${projectId}/tour/rooms/${entityId}/panorama`
      const { data } = await api.post(path, body, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 300000,
        onUploadProgress(event) {
          if (event.total) setProgress(Math.round((event.loaded / event.total) * 100))
        },
      })
      setTour(emptyTour(data.item.tour))
      setDirty(false)
      onDirtyChange?.(false)
      setNotice(entity === 'plan' ? 'Planta carregada.' : 'Imagem 360° carregada.')
    } catch (error) {
      setNotice(getErrorMessage(error))
    } finally {
      setUploading('')
      setProgress(0)
    }
  }

  async function removeImage(entity, entityId) {
    if (!projectId) return
    const floor = entity === 'plan' ? tour.floors.find(item => item.id === entityId) : null
    const room = entity === 'panorama' ? tour.rooms.find(item => item.id === entityId) : null
    const confirmation = entity === 'plan'
      ? `Remover a planta de "${floor?.name || 'este piso'}"? A posição dos compartimentos será mantida, mas a planta deixará de aparecer no tour.`
      : `Remover a imagem 360° de "${room?.name || 'este compartimento'}"? O compartimento e as setas serão mantidos, mas não estarão disponíveis no tour público até carregar outra imagem.`
    if (!window.confirm(confirmation)) return
    setUploading(`${entityId}-${entity}`)
    setNotice('')
    try {
      const path = entity === 'plan'
        ? `/projects/${projectId}/tour/floors/${entityId}/plan`
        : `/projects/${projectId}/tour/rooms/${entityId}/panorama`
      await api.delete(path)
      if (entity === 'plan' && planEditorFloorId === entityId) {
        setPlanEditorFloorId('')
        setPositioningRoomId('')
      }
      if (entity === 'panorama' && editingLinksRoomId === entityId) {
        setEditingLinksRoomId('')
        setPlacingArrow(false)
        setMovingLinkId('')
        setSelectedLinkId('')
      }
      setTour(current => entity === 'plan'
        ? { ...current, floors: current.floors.map(floor => floor.id === entityId ? { ...floor, plan: null } : floor) }
        : { ...current, rooms: current.rooms.map(room => room.id === entityId ? { ...room, panorama: null } : room) })
      setNotice(entity === 'plan' ? 'Planta removida.' : 'Imagem 360° removida.')
    } catch (error) {
      setNotice(getErrorMessage(error))
    } finally {
      setUploading('')
    }
  }

  function addFloor() {
    const order = tour.floors.length
    const floor = { id: crypto.randomUUID(), name: `Piso ${order + 1}`, order, plan: null }
    updateTour({ floors: [...tour.floors, floor] })
  }

  function addRoom() {
    if (!tour.floors.length) {
      setNotice('Crie primeiro um piso para adicionar compartimentos.')
      return
    }
    const order = sortedRooms.length
    const room = {
      id: crypto.randomUUID(),
      name: `Compartimento ${order + 1}`,
      floorId: sortedFloors[0].id,
      x: 50,
      y: 50,
      initialYaw: 0,
      initialPitch: 0,
      order,
      panorama: null,
    }
    updateTour({ rooms: [...tour.rooms, room] })
  }

  function removeFloor(floorId) {
    if (tour.rooms.some(room => room.floorId === floorId)) return
    const floor = tour.floors.find(item => item.id === floorId)
    if (floor && !window.confirm(`Remover o piso "${floor.name}" e a respectiva planta?`)) return
    const floors = tour.floors.filter(floor => floor.id !== floorId)
      .sort((a, b) => a.order - b.order)
      .map((item, order) => ({ ...item, order }))
    updateTour({ floors })
  }

  function removeRoom(roomId) {
    const room = tour.rooms.find(item => item.id === roomId)
    if (room && !window.confirm(`Remover o compartimento "${room.name}", a imagem 360° e as setas associadas?`)) return
    updateTour({
      rooms: tour.rooms.filter(room => room.id !== roomId)
        .sort((a, b) => a.order - b.order)
        .map((item, order) => ({ ...item, order })),
      links: tour.links.filter(link => link.fromRoomId !== roomId && link.toRoomId !== roomId),
      initialRoomId: tour.initialRoomId === roomId ? '' : tour.initialRoomId,
    })
  }

  function setCurrentViewAsInitial() {
    const position = panoramaEditorRef.current?.getPosition()
    if (!position || !editingLinksRoom) {
      setNotice('Aguarde até a imagem 360° estar carregada e tente novamente.')
      return
    }
    updateTour({
      rooms: tour.rooms.map(room => room.id === editingLinksRoom.id
        ? { ...room, initialYaw: position.yaw, initialPitch: position.pitch }
        : room),
    })
    setNotice(`Direcção inicial de ${editingLinksRoom.name} actualizada. Guarde a estrutura do tour.`)
  }

  function positionRoomOnPlan(event, floor) {
    if (!positioningRoom || positioningRoom.floorId !== floor.id) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = Math.round(Math.max(0, Math.min(100, (event.clientX - bounds.left) / bounds.width * 100)) * 100) / 100
    const y = Math.round(Math.max(0, Math.min(100, (event.clientY - bounds.top) / bounds.height * 100)) * 100) / 100
    updateTour({ rooms: tour.rooms.map(room => room.id === positioningRoom.id ? { ...room, x, y } : room) })
    setPositioningRoomId('')
    setNotice(`Posição de ${positioningRoom.name} actualizada. Guarde a estrutura do tour.`)
  }

  function openPlanEditor(floorId, roomId = '') {
    setPlanEditorFloorId(floorId)
    setPositioningRoomId(roomId)
    setPlanMapFocusVersion(version => version + 1)
  }

  function placeArrow(position) {
    if (movingLinkId) {
      updateTour({
        links: tour.links.map(link => link.id === movingLinkId ? { ...link, yaw: position.yaw, pitch: position.pitch } : link),
      })
      setMovingLinkId('')
      setPlacingArrow(false)
      setNotice('Seta movida. Guarde a estrutura do tour.')
      return
    }
    if (!placingArrow || !destinationRoomId) return
    updateTour({
      links: [...tour.links, {
        id: crypto.randomUUID(),
        fromRoomId: editingLinksRoomId,
        toRoomId: destinationRoomId,
        text: linkText.trim(),
        yaw: position.yaw,
        pitch: position.pitch,
      }],
    })
    setPlacingArrow(false)
    setDestinationRoomId('')
    setLinkText('')
    setNotice('Seta adicionada. Guarde a estrutura do tour.')
  }

  return (
    <section className="project-tour-editor space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="project-tour-title" onChange={event => event.stopPropagation()}>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-[0.18em] text-gold">APRESENTAÇÃO IMERSIVA</span>
          <h3 id="project-tour-title" className="mt-1 text-xl font-semibold text-navy">Tour 360°</h3>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">Adicione pisos, plantas e compartimentos. O limite de carregamento é configurado no servidor (25 MiB por omissão).</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="button button-quiet" type="button" onClick={addFloor} disabled={!projectId || busy}>
            <Plus size={16} /> Adicionar piso
          </button>
          <button
            className="button button-quiet"
            type="button"
            disabled={!previewStartRoom || busy}
            ref={previewTriggerRef}
            onClick={() => setPreviewRoomId(previewStartRoom.id)}
          >Pré-visualizar tour</button>
          {dirty && (
            <button className="button button-dark" type="button" disabled={busy} onClick={saveStructure}>
              {saving ? <LoaderCircle className="animate-spin" size={15} /> : <Check size={15} />}
              {saving ? 'A guardar...' : 'Guardar alterações'}
            </button>
          )}
        </div>
      </header>

      {projectId && (
        <div className={`rounded-lg border p-3 text-sm ${dirty ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-slate-200 bg-slate-50 text-slate-700'}`} role="status" aria-live="polite">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium">
            <span>{tour.floors.length} {tour.floors.length === 1 ? 'piso' : 'pisos'}</span>
            <span>{floorPlanCount} {floorPlanCount === 1 ? 'planta' : 'plantas'}</span>
            <span>{tour.rooms.length} {tour.rooms.length === 1 ? 'compartimento' : 'compartimentos'}</span>
            <span>{panoramaRoomCount} imagens 360°</span>
            <span>{tour.links.length} {tour.links.length === 1 ? 'seta' : 'setas'}</span>
          </div>
          <p className="mt-1">{nextStep}</p>
        </div>
      )}

      {!projectId && (
        <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900" role="status">
          Guarde primeiro os dados do projecto. Depois, o editor permite configurar o tour e carregar as imagens.
        </p>
      )}

      {projectId && <>
        <div className="grid gap-4 lg:grid-cols-2">
          {sortedFloors.map(floor => {
            const busyKey = `${floor.id}-plan`
            const floorIndex = sortedFloors.findIndex(item => item.id === floor.id)
            return (
              <article key={floor.id} className="space-y-3 rounded-lg border border-slate-200 p-4">
                <div className="flex items-center gap-2">
                  <label className="min-w-0 flex-1 text-xs font-medium text-slate-600">
                    Nome do piso
                    <input
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-gold focus:outline-none"
                      value={floor.name}
                      disabled={busy}
                      onChange={event => updateTour({
                        floors: tour.floors.map(item => item.id === floor.id ? { ...item, name: event.target.value } : item),
                      })}
                    />
                  </label>
                  <button className="icon-button" type="button" aria-label={`Subir ${floor.name}`} disabled={busy || floorIndex === 0} onClick={() => updateTour({ floors: reorder(tour.floors, floor.id, -1) })}><ArrowUp size={15} /></button>
                  <button className="icon-button" type="button" aria-label={`Descer ${floor.name}`} disabled={busy || floorIndex === sortedFloors.length - 1} onClick={() => updateTour({ floors: reorder(tour.floors, floor.id, 1) })}><ArrowDown size={15} /></button>
                  <button
                    className="icon-button text-rose-700"
                    type="button"
                    title="Remover piso"
                    aria-label={`Remover ${floor.name}`}
                    disabled={busy || tour.rooms.some(room => room.floorId === floor.id)}
                    onClick={() => removeFloor(floor.id)}
                  ><Trash2 size={16} /></button>
                </div>
                {assetPreview(floor.plan) && <img className="max-h-44 w-full rounded-md border border-slate-200 object-contain" src={assetPreview(floor.plan)} alt={`Planta de ${floor.name}`} loading="lazy" />}
                {floor.plan && <button
                  className="button button-quiet"
                  type="button"
                  disabled={!tour.rooms.some(room => room.floorId === floor.id) || busy}
                  onClick={() => {
                    if (planEditorFloorId === floor.id) {
                      setPlanEditorFloorId('')
                      setPositioningRoomId('')
                    } else {
                      openPlanEditor(floor.id)
                    }
                  }}
                >{planEditorFloorId === floor.id ? 'Fechar editor da planta' : 'Posicionar compartimentos na planta'}</button>}
                {floor.plan && planEditorFloorId === floor.id && (
                  <div className="space-y-2">
                    <p className="text-xs text-slate-600" role="status">
                      {positioningRoom
                        ? `Clique na planta para posicionar ${positioningRoom.name}.`
                        : 'Escolha “Posicionar” num compartimento e clique no respectivo local da planta.'}
                    </p>
                    <div ref={planMapRef} className="tour-plan-map" onClick={event => positionRoomOnPlan(event, floor)}>
                      <img src={floor.plan.url} alt={`Editor de planta de ${floor.name}`} draggable="false" />
                      {tour.rooms.filter(room => room.floorId === floor.id).map((room, index) => (
                        <span
                          key={room.id}
                          className={`tour-plan-room-marker${positioningRoomId === room.id ? ' is-positioning' : ''}`}
                          style={{ left: `${room.x}%`, top: `${room.y}%` }}
                          title={room.name}
                        >{index + 1}</span>
                      ))}
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <label className={`button button-quiet cursor-pointer${!canUpload ? ' pointer-events-none opacity-50' : ''}`}>
                    <ImagePlus size={15} /> {floor.plan ? 'Substituir planta' : 'Carregar planta'}
                    <input
                      className="sr-only"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={!canUpload}
                      onChange={event => {
                        uploadImage('plan', floor.id, event.target.files?.[0])
                        event.target.value = ''
                      }}
                    />
                  </label>
                  {floor.plan && <button className="button button-quiet text-rose-700" type="button" disabled={busy} onClick={() => removeImage('plan', floor.id)}>Remover</button>}
                  {uploading === busyKey && <UploadProgress label="A carregar planta" progress={progress} />}
                </div>
                {tour.rooms.some(room => room.floorId === floor.id) && <p className="text-xs text-slate-500">Mova ou remova os compartimentos deste piso antes de o apagar.</p>}
              </article>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
          <div>
            <h4 className="font-semibold text-navy">Compartimentos</h4>
            <p className="text-xs text-slate-500">Carregue uma panorâmica e defina o compartimento inicial.</p>
          </div>
          <button className="button button-quiet" type="button" onClick={addRoom} disabled={busy || !tour.floors.length}>
            <Plus size={15} /> Adicionar compartimento
          </button>
        </div>

        {tour.rooms.length > 0 && (
          <div className="max-w-md">
            <label className="block text-xs font-medium text-slate-600">
              Compartimento inicial do tour
              <select
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-gold focus:outline-none"
                value={tour.initialRoomId}
                disabled={busy}
                onChange={event => updateTour({ initialRoomId: event.target.value })}
              >
                <option value="">Seleccione o início do tour</option>
                {tour.rooms.map(room => <option key={room.id} value={room.id} disabled={!room.panorama?.url}>
                  {room.name}{room.panorama?.url ? '' : ' — carregue uma imagem 360° primeiro'}
                </option>)}
              </select>
            </label>
            <p className="mt-1 text-xs text-slate-500">Só compartimentos com imagem 360° podem ser o ponto de início.</p>
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          {sortedRooms.map((room, roomIndex) => {
            const floor = tour.floors.find(item => item.id === room.floorId)
            const busyKey = `${room.id}-panorama`
            return (
              <article key={room.id} className={`space-y-3 rounded-lg border border-slate-200 p-4${editingLinksRoomId === room.id ? ' lg:col-span-2' : ''}`}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-medium text-slate-600">
                    Nome do compartimento
                    <input
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-gold focus:outline-none"
                      value={room.name}
                      disabled={busy}
                      onChange={event => updateTour({
                        rooms: tour.rooms.map(item => item.id === room.id ? { ...item, name: event.target.value } : item),
                      })}
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-600">
                    Piso
                    <select
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-gold focus:outline-none"
                      value={room.floorId}
                      disabled={busy}
                      onChange={event => updateTour({
                        rooms: tour.rooms.map(item => item.id === room.id ? { ...item, floorId: event.target.value } : item),
                      })}
                    >
                      {sortedFloors.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                  </label>
                </div>
                {assetPreview(room.panorama) && <img className="aspect-[2/1] w-full rounded-md border border-slate-200 object-cover" src={assetPreview(room.panorama)} alt={`Pré-visualização 360° de ${room.name}`} loading="lazy" />}
                <div className="flex flex-wrap items-center gap-2">
                  {floor?.plan && <button
                    className="button button-quiet"
                    type="button"
                    disabled={busy}
                    onClick={() => openPlanEditor(floor.id, room.id)}
                  >Posicionar na planta</button>}
                  <label className={`button button-quiet cursor-pointer${!canUpload ? ' pointer-events-none opacity-50' : ''}`}>
                    <ImagePlus size={15} /> {room.panorama ? 'Substituir imagem 360°' : 'Carregar imagem 360°'}
                    <input
                      className="sr-only"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={!canUpload}
                      onChange={event => {
                        uploadImage('panorama', room.id, event.target.files?.[0])
                        event.target.value = ''
                      }}
                    />
                  </label>
                  {room.panorama && <button className="button button-quiet text-rose-700" type="button" disabled={busy} onClick={() => removeImage('panorama', room.id)}>Remover imagem</button>}
                  {uploading === busyKey && <UploadProgress label="A carregar imagem 360°" progress={progress} />}
                  <button
                    className="button button-quiet"
                    type="button"
                    disabled={!room.panorama || busy || dirty}
                    aria-expanded={editingLinksRoomId === room.id}
                    aria-controls={`tour-arrow-editor-${room.id}`}
                    onClick={() => {
                      if (editingLinksRoomId === room.id) {
                        setEditingLinksRoomId('')
                        setPlacingArrow(false)
                        setMovingLinkId('')
                        return
                      }
                      setEditingLinksRoomId(room.id)
                      setSelectedLinkId('')
                      setDestinationRoomId('')
                      setLinkText('')
                      setPlacingArrow(false)
                      setMovingLinkId('')
                    }}
                  >{editingLinksRoomId === room.id ? 'Fechar setas' : 'Editar setas'}</button>
                  <button className="icon-button" type="button" aria-label={`Subir ${room.name}`} disabled={busy || roomIndex === 0} onClick={() => updateTour({ rooms: reorder(tour.rooms, room.id, -1) })}><ArrowUp size={15} /></button>
                  <button className="icon-button" type="button" aria-label={`Descer ${room.name}`} disabled={busy || roomIndex === sortedRooms.length - 1} onClick={() => updateTour({ rooms: reorder(tour.rooms, room.id, 1) })}><ArrowDown size={15} /></button>
                  <button className="icon-button ml-auto text-rose-700" type="button" title="Remover compartimento" aria-label={`Remover ${room.name}`} disabled={busy} onClick={() => removeRoom(room.id)}><Trash2 size={16} /></button>
                </div>
                <p className="text-xs text-slate-500">{floor?.name || 'Piso por definir'}</p>
                {editingLinksRoomId === room.id && editingLinksRoom?.panorama?.url && (
                  <section id={`tour-arrow-editor-${room.id}`} ref={arrowEditorRef} className="space-y-4 rounded-lg border border-slate-200 bg-white p-4" aria-labelledby={`tour-arrow-editor-title-${room.id}`}>
                    <header className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-gold">EDITOR VISUAL</span>
                        <h4 id={`tour-arrow-editor-title-${room.id}`} className="mt-1 font-semibold text-navy">Ligações a partir de {editingLinksRoom.name}</h4>
                        <p className="text-xs text-slate-500">Seleccione o destino, active a colocação e clique no local da porta na imagem.</p>
                      </div>
                      <button className="icon-button" type="button" aria-label="Fechar editor de setas" onClick={() => { setEditingLinksRoomId(''); setPlacingArrow(false); setMovingLinkId('') }}><X size={18} /></button>
                    </header>
                    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(260px,0.8fr)]">
                      <div className="min-w-0">
                        <Suspense fallback={<div className="tour-panorama-stage grid place-items-center text-sm text-white">A preparar o editor 360°...</div>}>
                          <TourPanoramaCanvas
                            ref={panoramaEditorRef}
                            panorama={editingLinksRoom.panorama.url}
                            initialYaw={editingLinksRoom.initialYaw}
                            initialPitch={editingLinksRoom.initialPitch}
                            markers={arrowMarkers}
                            onPositionClick={placeArrow}
                            onMarkerSelect={setSelectedLinkId}
                          />
                        </Suspense>
                        <button className="button button-quiet mt-2" type="button" disabled={busy} onClick={setCurrentViewAsInitial}>Usar a vista actual como direcção inicial</button>
                        <p className="mt-1 text-xs text-slate-500">Rode a imagem até à direcção desejada e guarde-a como vista inicial deste compartimento.</p>
                        {placingArrow && <p className="mt-2 text-sm font-medium text-gold" role="status">Clique na imagem para {movingLinkId ? 'mover a seta seleccionada' : 'colocar a nova seta'}.</p>}
                      </div>
                      <aside className="space-y-4">
                        <div className="space-y-3 rounded-lg bg-slate-50 p-3">
                          <label className="block text-xs font-medium text-slate-600">
                            Compartimento de destino
                            <select
                              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-gold focus:outline-none"
                              value={destinationRoomId}
                              disabled={busy || placingArrow}
                              onChange={event => setDestinationRoomId(event.target.value)}
                            >
                              <option value="">Seleccione um destino</option>
                              {availableDestinationRooms.map(destination => <option key={destination.id} value={destination.id}>{destination.name}</option>)}
                            </select>
                          </label>
                          {availableDestinationRooms.length === 0 && (
                            <p className="text-xs leading-relaxed text-amber-800">Carregue primeiro uma imagem 360° noutro compartimento para o escolher como destino.</p>
                          )}
                          <label className="block text-xs font-medium text-slate-600">
                            Texto da seta <span className="font-normal text-slate-500">(opcional)</span>
                            <input
                              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-gold focus:outline-none"
                              value={linkText}
                              maxLength={100}
                              disabled={busy || placingArrow}
                              onChange={event => setLinkText(event.target.value)}
                              placeholder="Ex.: Sala de jantar"
                            />
                          </label>
                          <button
                            className="button button-dark w-full"
                            type="button"
                            disabled={busy || !destinationRoomId || placingArrow || availableDestinationRooms.length === 0}
                            onClick={() => { setMovingLinkId(''); setPlacingArrow(true) }}
                          >{placingArrow ? 'Clique numa posição da imagem' : 'Adicionar seta na imagem'}</button>
                        </div>
                        {roomLinks.some(link => !tour.rooms.some(destination => destination.id === link.toRoomId && destination.panorama?.url)) && (
                          <p className="text-xs leading-relaxed text-amber-800">As setas para compartimentos sem imagem 360° não aparecem no tour público. Carregue a imagem de destino ou remova a ligação.</p>
                        )}
                        {roomLinks.length > 0 ? (
                          <div>
                            <h5 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Setas deste compartimento</h5>
                            {roomLinks.map(link => {
                              const destination = tour.rooms.find(item => item.id === link.toRoomId)
                              return (
                                <div className={`tour-arrow-row${selectedLinkId === link.id ? ' bg-amber-50' : ''}`} key={link.id}>
                                  <button
                                    className="min-w-0 flex-1 truncate text-left text-sm text-navy"
                                    type="button"
                                    onClick={() => setSelectedLinkId(link.id)}
                                  >{link.text || destination?.name || 'Compartimento'} <span className="text-xs text-slate-500">→ {destination?.name}</span></button>
                                  <button
                                    className="text-xs font-semibold text-navy underline"
                                    type="button"
                                    disabled={busy || placingArrow}
                                    onClick={() => { setSelectedLinkId(link.id); setMovingLinkId(link.id); setPlacingArrow(true) }}
                                  >Mover</button>
                                  <button
                                    className="icon-button text-rose-700"
                                    type="button"
                                    title="Apagar seta"
                                    aria-label={`Apagar seta para ${destination?.name || 'compartimento'}`}
                                    disabled={busy}
                                    onClick={() => {
                                      updateTour({ links: tour.links.filter(item => item.id !== link.id) })
                                      if (selectedLinkId === link.id) setSelectedLinkId('')
                                    }}
                                  ><Trash2 size={15} /></button>
                                </div>
                              )
                            })}
                          </div>
                        ) : <p className="text-sm text-slate-500">Ainda não existem setas neste compartimento.</p>}
                        <button className="button button-dark w-full" type="button" disabled={busy || !dirty} onClick={saveStructure}>
                          {saving ? <LoaderCircle className="animate-spin" size={15} /> : <Check size={15} />}
                          {saving ? 'A guardar tour...' : 'Guardar setas'}
                        </button>
                      </aside>
                    </div>
                  </section>
                )}
              </article>
            )
          })}
        </div>

        {previewRoom && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-2 sm:p-5" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setPreviewRoomId('') }}>
            <section ref={previewDialogRef} className="max-h-full w-full max-w-6xl overflow-auto rounded-xl bg-white shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="tour-preview-title" aria-describedby="tour-preview-help">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-[0.16em] text-gold">PRÉ-VISUALIZAÇÃO</span>
                  <h4 id="tour-preview-title" className="mt-1 text-lg font-semibold text-navy">{previewRoom.name}</h4>
                </div>
                <button ref={previewCloseRef} className="icon-button" type="button" onClick={() => setPreviewRoomId('')} aria-label="Fechar pré-visualização"><X /></button>
              </header>
              <div className="grid gap-4 p-3 sm:p-5 lg:grid-cols-[minmax(0,1fr)_260px]">
                <div className="min-w-0">
                  <div className="mb-3 flex gap-2 overflow-x-auto">
                    {tour.rooms.map(room => <button key={room.id} className={`filter-chip whitespace-nowrap${previewRoomId === room.id ? ' active' : ''}`} type="button" disabled={!room.panorama?.url} onClick={() => setPreviewRoomId(room.id)}>{room.name}</button>)}
                  </div>
                  {previewRoom.panorama?.url
                    ? <TourPanoramaCanvas
                      panorama={previewRoom.panorama.url}
                      initialYaw={previewRoom.initialYaw}
                      initialPitch={previewRoom.initialPitch}
                      markers={previewLinks}
                      onMarkerSelect={markerId => {
                        const link = tour.links.find(item => item.id === markerId)
                        if (link) setPreviewRoomId(link.toRoomId)
                      }}
                    />
                    : <div className="tour-panorama-stage grid place-items-center p-5 text-center text-sm text-white">Carregue a imagem 360° deste compartimento para pré-visualizar.</div>}
                </div>
                <aside className="space-y-3">
                  <label className="block text-xs font-medium text-slate-600">
                    Piso
                    <select
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                      value={previewRoom.floorId}
                      onChange={event => {
                        const firstRoom = tour.rooms.find(room => room.floorId === event.target.value && room.panorama?.url)
                        if (firstRoom) setPreviewRoomId(firstRoom.id)
                      }}
                    >{previewFloors.map(floor => <option key={floor.id} value={floor.id}>{floor.name}</option>)}</select>
                  </label>
                  {previewFloor?.plan?.url && (
                    <div className="tour-plan-map">
                      <img src={previewFloor.plan.url} alt={`Planta de ${previewFloor.name}`} loading="lazy" />
                      {tour.rooms.filter(room => room.floorId === previewFloor.id && room.panorama?.url).map((room, index) => (
                        <button
                          key={room.id}
                          className={`tour-plan-room-marker is-clickable${room.id === previewRoomId ? ' is-positioning' : ''}`}
                          style={{ left: `${room.x}%`, top: `${room.y}%` }}
                          type="button"
                          title={room.name}
                          aria-label={`Ir para ${room.name}`}
                          onClick={() => setPreviewRoomId(room.id)}
                        >{index + 1}</button>
                      ))}
                    </div>
                  )}
                  <p id="tour-preview-help" className="text-xs leading-relaxed text-slate-500">Arraste para olhar à volta, use os controlos de zoom e toque nas setas para mudar de compartimento. Prima Escape para fechar.</p>
                </aside>
              </div>
            </section>
          </div>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
          {notice && <p className="text-sm text-slate-600" role="status" aria-live="polite">{notice}</p>}
          <button className="button button-dark ml-auto" type="button" disabled={busy || !dirty} onClick={saveStructure}>
            {saving ? <LoaderCircle className="animate-spin" size={15} /> : <Check size={15} />}
            {saving ? 'A guardar tour...' : 'Guardar pisos e compartimentos'}
          </button>
        </footer>
      </>}
    </section>
  )
}
