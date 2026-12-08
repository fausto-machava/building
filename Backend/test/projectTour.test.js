import assert from 'node:assert/strict'
import test from 'node:test'
import sharp from 'sharp'
import { Project } from '../src/models/index.js'
import {
  getTourImageMaxBytes,
  processTourImage,
  validateProjectTour,
} from '../src/services/projectTour.js'

const validTour = {
  floors: [
    { id: 'ground', name: 'Rés-do-chão', order: 0 },
    { id: 'upper', name: 'Primeiro piso', order: 1 },
  ],
  rooms: [
    { id: 'lounge', name: 'Sala', floorId: 'ground', x: 25, y: 50, order: 0 },
    { id: 'bedroom', name: 'Quarto', floorId: 'upper', x: 75, y: 35, order: 0 },
  ],
  links: [
    { id: 'door', fromRoomId: 'lounge', toRoomId: 'bedroom', text: 'Quarto', yaw: 15, pitch: -2 },
  ],
  initialRoomId: 'lounge',
}

test('adds an empty tour without changing existing project data', async () => {
  const project = new Project({
    title: 'Projecto existente',
    description: 'Descrição já guardada.',
    coverImage: 'https://example.com/cover.jpg',
    gallery: [{ url: 'https://example.com/gallery.jpg', name: 'Sala' }],
  })

  await project.validate()
  assert.equal(project.description, 'Descrição já guardada.')
  assert.equal(project.coverImage, 'https://example.com/cover.jpg')
  assert.equal(project.gallery[0].url, 'https://example.com/gallery.jpg')
  assert.equal(project.tour.floors.length, 0)
  assert.equal(project.tour.rooms.length, 0)
  assert.equal(project.tour.links.length, 0)
})

test('validates floor, room, link and initial-room references', () => {
  const tour = validateProjectTour(validTour)

  assert.equal(tour.rooms[1].floorId, 'upper')
  assert.equal(tour.links[0].toRoomId, 'bedroom')
  assert.equal(tour.initialRoomId, 'lounge')
  assert.throws(() => validateProjectTour({
    ...validTour,
    rooms: [{ ...validTour.rooms[0], floorId: 'missing' }],
  }), /piso.*não existe/i)
  assert.throws(() => validateProjectTour({
    ...validTour,
    links: [{ ...validTour.links[0], toRoomId: 'missing' }],
  }), /compartimento.*inexistente/i)
})

test('rejects invalid coordinates and angles', () => {
  assert.throws(() => validateProjectTour({
    ...validTour,
    rooms: [{ ...validTour.rooms[0], x: 101 }],
  }), /posição.*0 e 100%/i)
  assert.throws(() => validateProjectTour({
    ...validTour,
    links: [{ ...validTour.links[0], pitch: 91 }],
  }), /vertical.*-90 e 90 graus/i)
})

test('uses the configurable panorama size limit in bytes', () => {
  assert.equal(getTourImageMaxBytes(''), 25 * 1024 * 1024)
  assert.equal(getTourImageMaxBytes('1048576'), 1024 * 1024)
  assert.throws(() => getTourImageMaxBytes('not-a-number'), /TOUR_IMAGE_MAX_BYTES/)
})

test('accepts 2:1 panoramas and generates bounded WebP variants', async () => {
  const buffer = await sharp({
    create: { width: 600, height: 300, channels: 3, background: '#557799' },
  }).png().toBuffer()
  const result = await processTourImage({
    buffer,
    mimetype: 'image/png',
    originalname: 'room.png',
  }, 'panorama')
  const panoramaMetadata = await sharp(result.image).metadata()
  const thumbnailMetadata = await sharp(result.thumbnail).metadata()

  assert.equal(panoramaMetadata.format, 'webp')
  assert.equal(panoramaMetadata.width, 600)
  assert.equal(panoramaMetadata.height, 300)
  assert.ok(panoramaMetadata.width <= 4096)
  assert.ok(panoramaMetadata.height <= 2048)
  assert.ok(thumbnailMetadata.width <= 640)
  assert.ok(thumbnailMetadata.height <= 320)
})

test('caps large panorama output at 4096x2048', async () => {
  const buffer = await sharp({
    create: { width: 5000, height: 2500, channels: 3, background: '#557799' },
  }).png().toBuffer()
  const result = await processTourImage({
    buffer,
    mimetype: 'image/png',
    originalname: 'large-room.png',
  }, 'panorama')
  const metadata = await sharp(result.image).metadata()

  assert.equal(metadata.width, 4096)
  assert.equal(metadata.height, 2048)
  assert.ok(result.thumbnail.length > 0)
})

test('rejects non-2:1 panoramas and mismatched image MIME types', async () => {
  const square = await sharp({
    create: { width: 300, height: 300, channels: 3, background: '#557799' },
  }).png().toBuffer()
  const panorama = { buffer: square, mimetype: 'image/png', originalname: 'square.png' }
  await assert.rejects(processTourImage(panorama, 'panorama'), /proporção 2:1/)
  await assert.rejects(processTourImage({
    ...panorama,
    mimetype: 'image/jpeg',
  }, 'plan'), /JPG, PNG ou WebP/)
})
