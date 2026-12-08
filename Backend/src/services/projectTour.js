import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { v2 as cloudinary } from 'cloudinary'

const defaultTourImageMaxBytes = 25 * 1024 * 1024
const acceptedImageFormats = new Set(['jpeg', 'png', 'webp'])
const acceptedMimeTypes = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

export function getTourImageMaxBytes(value = process.env.TOUR_IMAGE_MAX_BYTES) {
  if (value === undefined || value === '') return defaultTourImageMaxBytes
  const maxBytes = Number(value)
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new Error('TOUR_IMAGE_MAX_BYTES deve ser um número inteiro positivo de bytes.')
  }
  return maxBytes
}

export const tourImageMaxBytes = getTourImageMaxBytes()

function invalidTour(message) {
  const error = new Error(message)
  error.statusCode = 400
  return error
}

function isValidTourId(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value)
}

function validateAngle(value, min, max, label, fallback = 0) {
  const angle = value === undefined ? fallback : value
  if (typeof angle !== 'number' || !Number.isFinite(angle) || angle < min || angle > max) {
    throw invalidTour(`${label} deve estar entre ${min} e ${max} graus.`)
  }
  return angle
}

function validateOrder(value, fallback) {
  const order = value === undefined ? fallback : value
  if (!Number.isInteger(order) || order < 0) throw invalidTour('A ordem deve ser um número inteiro igual ou superior a zero.')
  return order
}

export function validateProjectTour(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw invalidTour('Os dados do tour são inválidos.')
  }
  const floors = input.floors ?? []
  const rooms = input.rooms ?? []
  const links = input.links ?? []
  if (!Array.isArray(floors) || !Array.isArray(rooms) || !Array.isArray(links)) {
    throw invalidTour('Pisos, compartimentos e ligações têm de ser listas.')
  }
  if (floors.length > 30 || rooms.length > 200 || links.length > 1000) {
    throw invalidTour('O tour excede o limite de pisos, compartimentos ou ligações.')
  }

  const floorIds = new Set()
  const normalizedFloors = floors.map((floor, index) => {
    if (!floor || typeof floor !== 'object' || !isValidTourId(floor.id)) {
      throw invalidTour(`O piso ${index + 1} tem um identificador inválido.`)
    }
    if (floorIds.has(floor.id)) throw invalidTour('Os identificadores dos pisos têm de ser únicos.')
    floorIds.add(floor.id)
    if (typeof floor.name !== 'string' || !floor.name.trim() || floor.name.trim().length > 100) {
      throw invalidTour(`Indique um nome válido para o piso ${index + 1}.`)
    }
    return {
      id: floor.id,
      name: floor.name.trim(),
      order: validateOrder(floor.order, index),
    }
  })

  const roomIds = new Set()
  const normalizedRooms = rooms.map((room, index) => {
    if (!room || typeof room !== 'object' || !isValidTourId(room.id)) {
      throw invalidTour(`O compartimento ${index + 1} tem um identificador inválido.`)
    }
    if (roomIds.has(room.id)) throw invalidTour('Os identificadores dos compartimentos têm de ser únicos.')
    roomIds.add(room.id)
    if (typeof room.name !== 'string' || !room.name.trim() || room.name.trim().length > 100) {
      throw invalidTour(`Indique um nome válido para o compartimento ${index + 1}.`)
    }
    if (!floorIds.has(room.floorId)) {
      throw invalidTour(`O piso do compartimento "${room.name.trim()}" não existe.`)
    }
    const x = room.x === undefined ? 50 : room.x
    const y = room.y === undefined ? 50 : room.y
    if (typeof x !== 'number' || !Number.isFinite(x) || x < 0 || x > 100
      || typeof y !== 'number' || !Number.isFinite(y) || y < 0 || y > 100) {
      throw invalidTour(`A posição do compartimento "${room.name.trim()}" tem de estar entre 0 e 100%.`)
    }
    return {
      id: room.id,
      name: room.name.trim(),
      floorId: room.floorId,
      x,
      y,
      initialYaw: validateAngle(room.initialYaw, -360, 360, 'A direcção inicial horizontal'),
      initialPitch: validateAngle(room.initialPitch, -90, 90, 'A direcção inicial vertical'),
      order: validateOrder(room.order, index),
    }
  })

  const linkIds = new Set()
  const normalizedLinks = links.map((link, index) => {
    if (!link || typeof link !== 'object' || !isValidTourId(link.id)) {
      throw invalidTour(`A ligação ${index + 1} tem um identificador inválido.`)
    }
    if (linkIds.has(link.id)) throw invalidTour('Os identificadores das ligações têm de ser únicos.')
    linkIds.add(link.id)
    if (!roomIds.has(link.fromRoomId) || !roomIds.has(link.toRoomId)) {
      throw invalidTour(`A ligação ${index + 1} tem um compartimento de origem ou destino inexistente.`)
    }
    if (link.fromRoomId === link.toRoomId) throw invalidTour('Uma ligação não pode apontar para o mesmo compartimento.')
    const text = link.text === undefined ? '' : link.text
    if (typeof text !== 'string' || text.trim().length > 100) {
      throw invalidTour(`O texto da ligação ${index + 1} não pode exceder 100 caracteres.`)
    }
    return {
      id: link.id,
      fromRoomId: link.fromRoomId,
      toRoomId: link.toRoomId,
      text: text.trim(),
      yaw: validateAngle(link.yaw, -360, 360, 'A direcção horizontal da ligação'),
      pitch: validateAngle(link.pitch, -90, 90, 'A direcção vertical da ligação'),
    }
  })

  const initialRoomId = input.initialRoomId || null
  if (initialRoomId !== null && (!isValidTourId(initialRoomId) || !roomIds.has(initialRoomId))) {
    throw invalidTour('O compartimento inicial não existe.')
  }

  return {
    floors: normalizedFloors,
    rooms: normalizedRooms,
    links: normalizedLinks,
    initialRoomId,
  }
}

export async function processTourImage(file, kind) {
  if (!file?.buffer?.length) throw invalidTour('Seleccione uma imagem para carregar.')
  if (!['panorama', 'plan'].includes(kind)) throw new Error('Tipo de imagem do tour inválido.')

  let oriented
  try {
    oriented = await sharp(file.buffer, { failOn: 'error', limitInputPixels: 80000000 })
      .rotate()
      .toBuffer({ resolveWithObject: true })
  } catch {
    throw invalidTour('O ficheiro enviado não contém uma imagem válida.')
  }
  const { format, width, height } = oriented.info
  if (!acceptedImageFormats.has(format) || file.mimetype !== acceptedMimeTypes[format]) {
    throw invalidTour('Envie uma imagem JPG, PNG ou WebP válida.')
  }
  if (kind === 'panorama' && width !== height * 2) {
    throw invalidTour('A imagem 360° tem de ter proporção 2:1.')
  }

  const resized = await sharp(oriented.data)
    .resize({
      width: 4096,
      height: kind === 'panorama' ? 2048 : 4096,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 92, effort: 5 })
    .toBuffer({ resolveWithObject: true })
  const thumbnail = await sharp(oriented.data)
    .resize({
      width: 640,
      height: kind === 'panorama' ? 320 : 640,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 82, effort: 4 })
    .toBuffer()

  return {
    image: resized.data,
    thumbnail,
    width: resized.info.width,
    height: resized.info.height,
  }
}

function uploadBuffer(buffer, folder, publicId) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      resource_type: 'image',
      folder,
      public_id: publicId,
      format: 'webp',
      overwrite: false,
    }, (error, result) => {
      if (error) return reject(error)
      resolve(result)
    })
    stream.end(buffer)
  })
}

export async function uploadTourImage(file, projectId, entityType, entityId) {
  const processed = await processTourImage(file, entityType === 'room' ? 'panorama' : 'plan')
  const folder = `arqcons/projects/${projectId}/tour/${entityType === 'room' ? 'panoramas' : 'plans'}`
  const assetId = `${entityId}-${randomUUID()}`
  const image = await uploadBuffer(processed.image, folder, assetId)
  let thumbnail
  try {
    thumbnail = await uploadBuffer(processed.thumbnail, folder, `${assetId}-thumbnail`)
  } catch (error) {
    try {
      await deleteTourImage({ publicId: image.public_id })
    } catch (cleanupError) {
      error.message = `${error.message} A limpeza da imagem incompleta também falhou: ${cleanupError.message}`
    }
    throw error
  }

  return {
    url: image.secure_url,
    publicId: image.public_id,
    thumbnail: { url: thumbnail.secure_url, publicId: thumbnail.public_id },
    name: file.originalname,
    type: file.mimetype,
    size: file.size,
    width: processed.width,
    height: processed.height,
  }
}

export async function deleteTourImage(image) {
  if (!image) return
  const publicIds = [image.publicId, image.thumbnail?.publicId].filter(Boolean)
  for (const publicId of publicIds) {
    const result = await cloudinary.uploader.destroy(publicId, { resource_type: 'image' })
    if (!['ok', 'not found'].includes(result.result)) {
      throw new Error(`O Cloudinary não conseguiu remover a imagem ${publicId}.`)
    }
  }
}

export async function deleteTourAssets(tour) {
  const images = [
    ...(tour?.floors || []).map(floor => floor.plan),
    ...(tour?.rooms || []).map(room => room.panorama),
  ].filter(Boolean)
  for (const image of images) await deleteTourImage(image)
}
