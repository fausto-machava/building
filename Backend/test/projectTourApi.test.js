import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import jwt from 'jsonwebtoken'

process.env.NODE_ENV = 'test'
const { default: app } = await import('../src/app.js')

test('tour upload, edit and delete routes require authentication', async context => {
  const server = app.listen(0)
  await once(server, 'listening')
  context.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve())
    server.closeAllConnections()
  }))

  const { port } = server.address()
  const baseUrl = `http://127.0.0.1:${port}/api/projects/507f1f77bcf86cd799439011`
  const requests = [
    ['PUT', `${baseUrl}/tour`],
    ['POST', `${baseUrl}/tour/floors/floor-one/plan`],
    ['DELETE', `${baseUrl}/tour/floors/floor-one/plan`],
    ['POST', `${baseUrl}/tour/rooms/room-one/panorama`],
    ['DELETE', `${baseUrl}/tour/rooms/room-one/panorama`],
    ['DELETE', baseUrl],
  ]

  for (const [method, url] of requests) {
    const response = await fetch(url, { method })
    assert.equal(response.status, 401, `${method} ${url} must reject anonymous requests`)
  }

  const token = jwt.sign({
    sub: '507f1f77bcf86cd799439012',
    role: 'commercial-manager',
  }, process.env.JWT_SECRET || 'development-secret-key-do-not-use-in-production', {
    issuer: 'arqcons-platform',
  })
  const forbidden = await fetch(`${baseUrl}/tour`, {
    method: 'PUT',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ floors: [], rooms: [], links: [] }),
  })
  assert.equal(forbidden.status, 403, 'roles without project access must be denied')
})

test('3D model upload routes are no longer available', async context => {
  const server = app.listen(0)
  await once(server, 'listening')
  context.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve())
    server.closeAllConnections()
  }))

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/projects/507f1f77bcf86cd799439011/3d-assets`
  const responses = await Promise.all([
    fetch(`${baseUrl}/model`, { method: 'POST' }),
    fetch(`${baseUrl}/tileset/presign`, { method: 'POST' }),
    fetch(`${baseUrl}/model-multipart/initiate`, { method: 'POST' }),
  ])
  assert.deepEqual(responses.map(response => response.status), [404, 404, 404])
})
