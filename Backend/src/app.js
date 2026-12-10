import 'dotenv/config'
import express from 'express'
import mongoose from 'mongoose'
import helmet from 'helmet'
import compression from 'compression'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import rateLimit from 'express-rate-limit'
import multer from 'multer'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import jwt from 'jsonwebtoken'
import PDFDocument from 'pdfkit'
import nodemailer from 'nodemailer'
import { v2 as cloudinary } from 'cloudinary'
import { body, validationResult } from 'express-validator'
import { ActivityLog, Client, Notification, Project, QuoteRequest, Quotation, Service, TechnicalLog, User } from './models/index.js'
import {
  deleteTourAssets,
  deleteTourImage,
  tourImageMaxBytes,
  uploadTourImage,
  validateProjectTour,
} from './services/projectTour.js'

const app = express()
const production = process.env.NODE_ENV === 'production'
const devFallbackJwtSecret = 'development-secret-key-do-not-use-in-production'
const publicDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public')
const demoManifestPath = path.join(publicDirectory, 'demo', 'manifest.json')

function getJwtSecret() {
  const secret = process.env.JWT_SECRET || (production ? undefined : devFallbackJwtSecret)
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters.')
  }
  return secret
}
if (production) getJwtSecret()

const configuredOrigins = (process.env.CLIENT_ORIGIN || (production ? '' : 'http://localhost:5173'))
  .split(',')
  .map(value => value.trim().replace(/\/+$/, ''))
  .filter(Boolean)
const allowedOrigins = [...new Set([
  ...configuredOrigins,
  ...(production ? ['https://arqcons.vercel.app'] : []),
])]

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
})

app.set('trust proxy', 1)
app.use((req, res, next) => {
  const startedAt = Date.now()
  const request = {
    method: req.method,
    path: req.path,
  }

  console.info('[HTTP] Request', JSON.stringify(request))
  res.on('finish', () => {
    console.info('[HTTP] Response', JSON.stringify({
      ...request,
      status: res.statusCode,
      durationMs: Date.now() - startedAt,
    }))
  })

  next()
})
app.use(helmet())
app.use(compression())
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true)
    return callback(new Error('Origin is not allowed by CORS.'))
  },
  credentials: true,
}))
const allowCrossOriginDemoAssets = (_req, res, next) => {
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
  next()
}
const immutableDemoAssets = {
  immutable: true,
  maxAge: '1y',
  setHeaders(res) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  },
}
app.use('/frames', allowCrossOriginDemoAssets, express.static(path.join(publicDirectory, 'frames'), immutableDemoAssets))
app.use('/configurator', allowCrossOriginDemoAssets, express.static(path.join(publicDirectory, 'configurator'), immutableDemoAssets))
app.use((req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const origin = req.get('origin')
    if (origin && !allowedOrigins.includes(origin)) return res.status(403).json({ message: 'Pedido recusado.' })
  }
  next()
})
app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false }))

const roles = {
  admin: ['admin'],
  commercial: ['admin', 'commercial-manager'],
  project: ['admin', 'project-manager'],
  all: ['admin', 'commercial-manager', 'project-manager'],
}
const statusValues = {
  'quote-requests': ['Novo', 'Em análise', 'Em contacto', 'Em elaboração de proposta', 'Proposta enviada', 'Aprovado', 'Rejeitado', 'Cancelado'],
  quotations: ['Rascunho', 'Enviada', 'Em negociação', 'Aceite', 'Rejeitada', 'Expirada'],
  projects: ['Planeamento', 'Em execução', 'Suspenso', 'Concluído', 'Cancelado'],
}
async function authenticate(req, res, next) {
  const token = req.cookies?.session || req.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return res.status(401).json({ message: 'Autenticação necessária.' })
  try {
    req.auth = jwt.verify(token, getJwtSecret(), { issuer: 'arqcons-platform' })
    const user = await User.findById(req.auth.sub).select('role isActive')
    if (!user?.isActive) return res.status(401).json({ message: 'A conta está inactiva.' })
    req.auth.role = user.role
    next()
  } catch (error) {
    if (error?.name !== 'JsonWebTokenError' && error?.name !== 'TokenExpiredError') return next(error)
    return res.status(401).json({ message: 'Sessão inválida ou expirada.' })
  }
}

function authorize(allowed) {
  return (req, res, next) => {
    if (!allowed.includes(req.auth?.role)) return res.status(403).json({ message: 'Não tem permissões para esta operação.' })
    next()
  }
}

function validateRequest(req, res, next) {
  const errors = validationResult(req)
  if (!errors.isEmpty()) return res.status(400).json({ message: errors.array()[0].msg, errors: errors.array() })
  next()
}

async function logActivity(actor, action, entity, entityId, details = '') {
  await ActivityLog.create({ actor, action, entity, entityId, details })
}

async function validateProjectShowcase(projectId, showcase) {
  const allowedCategories = ['intro', 'concept', 'construction', 'exterior', 'interior', 'details', 'conclusion']
  const allowedKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).every(key => keys.includes(key))
  if (!allowedKeys(showcase, ['enabled', 'title', 'scenes'])
    || typeof showcase.enabled !== 'boolean'
    || typeof showcase.title !== 'string'
    || showcase.title.trim().length > 160
    || !Array.isArray(showcase.scenes)
    || showcase.scenes.length > 12) {
    return { error: 'Dados da demonstração de imagens inválidos.' }
  }

  const project = await Project.findById(projectId).select('coverImage gallery')
  if (!project) return { notFound: true }
  const allowedImageUrls = new Set([
    project.coverImage,
    ...project.gallery.map(image => image.url),
  ].filter(Boolean))
  const scenes = []
  for (const [index, scene] of showcase.scenes.entries()) {
    if (!allowedKeys(scene, ['title', 'description', 'category', 'imageUrl', 'order', 'enabled'])
      || typeof scene.title !== 'string' || !scene.title.trim() || scene.title.trim().length > 120
      || (scene.description !== undefined && (typeof scene.description !== 'string' || scene.description.length > 1200))
      || !allowedCategories.includes(scene.category)
      || typeof scene.imageUrl !== 'string' || !allowedImageUrls.has(scene.imageUrl)
      || !Number.isInteger(scene.order) || scene.order < 0 || scene.order > 11
      || typeof scene.enabled !== 'boolean') {
      return { error: `A etapa ${index + 1} da demonstração contém dados inválidos ou uma imagem que não pertence à galeria do projecto.` }
    }
    scenes.push({
      title: scene.title.trim(),
      description: scene.description?.trim() || '',
      category: scene.category,
      imageUrl: scene.imageUrl,
      order: scene.order,
      enabled: scene.enabled,
    })
  }
  if (showcase.enabled && !scenes.some(scene => scene.enabled)) {
    return { error: 'Active pelo menos uma etapa com imagem para publicar a demonstração.' }
  }

  return {
    showcase: {
      enabled: showcase.enabled,
      title: showcase.title.trim() || 'Demonstração do projecto',
      scenes,
    },
  }
}

function cookieOptions() {
  return { httpOnly: true, secure: production, sameSite: production ? 'none' : 'strict', maxAge: 8 * 60 * 60 * 1000, path: '/api' }
}

app.post('/api/auth/login', [
  body('email').isEmail().withMessage('Introduza um email válido.').normalizeEmail(),
  body('password').isString().isLength({ min: 1, max: 200 }).withMessage('Introduza a palavra-passe.'),
  validateRequest,
], async (req, res, next) => {
  try {
    const user = await User.findOne({ email: req.body.email, isActive: true }).select('+password')
    if (!user || !(await user.verifyPassword(req.body.password))) return res.status(401).json({ message: 'Email ou palavra-passe incorrectos.' })
    user.lastLoginAt = new Date()
    await user.save()
    const token = jwt.sign({ sub: user.id, role: user.role }, getJwtSecret(), { expiresIn: '8h', issuer: 'arqcons-platform' })
    res.cookie('session', token, cookieOptions())
    return res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } })
  } catch (error) { next(error) }
})

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('session', { ...cookieOptions(), maxAge: undefined })
  res.status(204).end()
})

app.get('/api/auth/me', authenticate, async (req, res, next) => {
  try {
    const user = await User.findById(req.auth.sub).select('name email role isActive')
    if (!user?.isActive) return res.status(401).json({ message: 'A conta está inactiva.' })
    res.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } })
  } catch (error) { next(error) }
})

const userRoles = ['admin', 'commercial-manager', 'project-manager']

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  }
}

async function ensureNotLastActiveAdmin(user, changes) {
  const removesAdminAccess = user.role === 'admin' && user.isActive
    && (changes.role !== undefined && changes.role !== 'admin' || changes.isActive === false)
  if (!removesAdminAccess) return false
  const activeAdmins = await User.countDocuments({ role: 'admin', isActive: true })
  return activeAdmins <= 1
}

app.get('/api/admin/users', authenticate, authorize(roles.admin), async (req, res, next) => {
  try {
    const query = {}
    if (req.query.role && userRoles.includes(req.query.role)) query.role = req.query.role
    if (req.query.status === 'active') query.isActive = true
    if (req.query.status === 'inactive') query.isActive = false
    if (req.query.search?.trim()) {
      const search = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ]
    }
    const users = await User.find(query).sort({ createdAt: -1 }).select('name email role isActive lastLoginAt createdAt updatedAt')
    res.json({ items: users.map(publicUser) })
  } catch (error) { next(error) }
})

app.post('/api/admin/users', [
  authenticate,
  authorize(roles.admin),
  body('name').trim().isLength({ min: 2, max: 120 }).withMessage('O nome deve ter entre 2 e 120 caracteres.'),
  body('email').isEmail().withMessage('Introduza um email válido.').normalizeEmail(),
  body('password').isLength({ min: 12, max: 200 }).withMessage('A palavra-passe deve ter pelo menos 12 caracteres.'),
  body('role').isIn(userRoles).withMessage('Seleccione um papel válido.'),
  validateRequest,
], async (req, res, next) => {
  try {
    const user = await User.create({
      name: req.body.name,
      email: req.body.email,
      password: req.body.password,
      role: req.body.role,
      isActive: true,
    })
    await logActivity(req.auth.sub, 'user-created', 'users', user.id, req.body.role)
    res.status(201).json({ item: publicUser(user) })
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ message: 'Já existe um utilizador com este email.' })
    next(error)
  }
})

app.patch('/api/admin/users/:id', [
  authenticate,
  authorize(roles.admin),
  body('name').optional().trim().isLength({ min: 2, max: 120 }).withMessage('O nome deve ter entre 2 e 120 caracteres.'),
  body('email').optional().isEmail().withMessage('Introduza um email válido.').normalizeEmail(),
  body('password').optional().isLength({ min: 12, max: 200 }).withMessage('A palavra-passe deve ter pelo menos 12 caracteres.'),
  body('role').optional().isIn(userRoles).withMessage('Seleccione um papel válido.'),
  body('isActive').optional().isBoolean().withMessage('O estado do utilizador é inválido.'),
  validateRequest,
], async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id)
    if (!user) return res.status(404).json({ message: 'Utilizador não encontrado.' })
    const changes = {
      name: req.body.name,
      email: req.body.email,
      role: req.body.role,
      isActive: req.body.isActive,
      password: req.body.password,
    }
    if (user.id === req.auth.sub && (changes.role !== undefined || changes.isActive === false)) {
      return res.status(400).json({ message: 'Não pode alterar o seu próprio papel ou desactivar a sua conta.' })
    }
    if (await ensureNotLastActiveAdmin(user, changes)) {
      return res.status(400).json({ message: 'Não pode remover o último administrador activo.' })
    }
    for (const [key, value] of Object.entries(changes)) {
      if (value !== undefined) user[key] = value
    }
    await user.save()
    await logActivity(req.auth.sub, 'user-updated', 'users', user.id, changes.role || changes.isActive === false ? 'access-updated' : 'profile-updated')
    res.json({ item: publicUser(user) })
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ message: 'Já existe um utilizador com este email.' })
    next(error)
  }
})

app.delete('/api/admin/users/:id', authenticate, authorize(roles.admin), async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id)
    if (!user) return res.status(404).json({ message: 'Utilizador não encontrado.' })
    if (user.id === req.auth.sub) return res.status(400).json({ message: 'Não pode remover a sua própria conta.' })
    if (await ensureNotLastActiveAdmin(user, { isActive: false })) {
      return res.status(400).json({ message: 'Não pode remover o último administrador activo.' })
    }
    await User.findByIdAndDelete(user.id)
    await logActivity(req.auth.sub, 'user-deleted', 'users', user.id)
    res.status(204).end()
  } catch (error) { next(error) }
})

const acceptedMimeTypes = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
  fileFilter(_req, file, callback) {
    if (!acceptedMimeTypes.has(file.mimetype)) return callback(new Error('Formato de ficheiro não permitido.'))
    callback(null, true)
  },
})

function uploadToCloudinary(file, folder = 'arqcons/quote-requests') {
  return new Promise((resolve, reject) => {
    const resourceType = file.mimetype.startsWith('image/') ? 'image' : 'raw'
    const stream = cloudinary.uploader.upload_stream({
      resource_type: resourceType,
      folder,
      use_filename: resourceType === 'raw',
      unique_filename: true,
      filename_override: file.originalname,
    }, (error, result) => {
      if (error) return reject(error)
      resolve({ url: result.secure_url, publicId: result.public_id, name: file.originalname, type: file.mimetype, size: file.size })
    })
    stream.end(file.buffer)
  })
}

app.post('/api/quote-requests', upload.array('files', 5), [
  body('name').trim().isLength({ min: 2, max: 160 }).withMessage('Indique o seu nome completo.'),
  body('email').isEmail().withMessage('Introduza um email válido.').normalizeEmail(),
  body('phone').trim().isLength({ min: 6, max: 40 }).withMessage('Indique um telefone válido.'),
  body('location').trim().isLength({ min: 2, max: 240 }).withMessage('Indique a localização do projecto.'),
  body('service').trim().isLength({ min: 2, max: 160 }).withMessage('Seleccione o serviço pretendido.'),
  body('description').trim().isLength({ min: 5, max: 5000 }).withMessage('Descreva as necessidades do projecto.'),
  body('area').optional({ values: 'falsy' }).isFloat({ min: 0 }).withMessage('A área deve ser um número positivo.'),
  body('privacy').equals('true').withMessage('É necessário aceitar a política de privacidade.'),
  validateRequest,
], async (req, res, next) => {
  try {
    if (req.files?.length && !process.env.CLOUDINARY_CLOUD_NAME) {
      return res.status(503).json({ message: 'O envio de documentos está temporariamente indisponível. Tente submeter sem anexos ou contacte a empresa.' })
    }
    const files = await Promise.all((req.files || []).map(file => uploadToCloudinary(file)))
    const client = await Client.findOneAndUpdate(
      { email: req.body.email },
      { $set: { name: req.body.name, company: req.body.company || '', phone: req.body.phone, address: req.body.location }, $setOnInsert: { email: req.body.email, category: req.body.company ? 'company' : 'individual' } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
    )
    const request = await QuoteRequest.create({
      reference: `TR-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`,
      client: client.id,
      name: req.body.name,
      company: req.body.company || '',
      email: req.body.email,
      phone: req.body.phone,
      location: req.body.location,
      service: req.body.service,
      constructionType: req.body.constructionType || '',
      area: req.body.area ? Number(req.body.area) : undefined,
      description: req.body.description,
      budget: req.body.budget || '',
      files,
    })
    await Notification.create({
      type: 'quote-request',
      title: 'Novo pedido de orçamento',
      message: `${request.name} solicitou um orçamento para ${request.service}. Referência: ${request.reference}.`,
      relatedType: 'QuoteRequest',
      relatedId: request.id,
    })
    if (process.env.SMTP_HOST && process.env.ADMIN_EMAIL) {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT) || 587,
        secure: process.env.SMTP_SECURE === 'true',
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
      })
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: process.env.ADMIN_EMAIL,
        subject: `Novo pedido ${request.reference}`,
        text: `${request.name} (${request.email}) solicitou ${request.service} em ${request.location}.`,
      })
    }
    return res.status(201).json({ reference: request.reference, message: 'Pedido registado com sucesso.' })
  } catch (error) { next(error) }
})

app.post('/api/contact', [
  body('name').trim().isLength({ min: 2, max: 160 }),
  body('email').isEmail().normalizeEmail(),
  body('subject').trim().isLength({ min: 2, max: 200 }),
  body('message').trim().isLength({ min: 3, max: 4000 }),
  validateRequest,
], async (req, res, next) => {
  try {
    await Notification.create({ type: 'contact-message', title: req.body.subject, message: `${req.body.name} <${req.body.email}>: ${req.body.message}` })
    if (process.env.SMTP_HOST && process.env.ADMIN_EMAIL) {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT) || 587,
        secure: process.env.SMTP_SECURE === 'true',
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
      })
      await transporter.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to: process.env.ADMIN_EMAIL, replyTo: req.body.email, subject: `Contacto: ${req.body.subject}`, text: `${req.body.name}\n${req.body.email}\n\n${req.body.message}` })
    }
    res.status(201).json({ message: 'Mensagem recebida com sucesso.' })
  } catch (error) { next(error) }
})

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function registerCrud(path, Model, allowedRoles, { searchable = [], archiveField = 'status', archiveValue = 'archived', publicFilter, hardDelete = false } = {}) {
  const router = express.Router()
  if (publicFilter) {
    router.get('/public', async (_req, res, next) => {
      try {
        const sort = Model === Project
          ? { isFeatured: -1, order: 1, createdAt: -1 }
          : { order: 1, createdAt: -1 }
        const query = Model.find(publicFilter)
        if (Model === Project) query.select('-tour -model3d -floorPlan')
        const items = await query.sort(sort).limit(50).lean()
        res.json({ items })
      } catch (error) { next(error) }
    })
    router.get('/public/:id', async (req, res, next) => {
      try {
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Projecto não encontrado.' })
        const query = Model.findOne({ _id: req.params.id, ...publicFilter })
        if (Model === Project) query.select('-model3d -floorPlan')
        const item = await query.lean()
        if (!item) return res.status(404).json({ message: 'Projecto não encontrado.' })
        res.json({ item })
      } catch (error) { next(error) }
    })
  }
  router.get('/', authenticate, authorize(allowedRoles), async (req, res, next) => {
    try {
      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1)
      const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25))
      const query = {}
      if (req.query.status && Model.schema.path('status')) query.status = req.query.status
      if (req.query.search && searchable.length) {
        const expression = new RegExp(escapeRegex(String(req.query.search).slice(0, 100)), 'i')
        query.$or = searchable.map(field => ({ [field]: expression }))
      }
      if (Model === Client) query.status = { $ne: 'archived' }
      const itemsQuery = Model.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      if (Model === Project) itemsQuery.select('-model3d -floorPlan')
      const [items, total] = await Promise.all([
        itemsQuery.lean(),
        Model.countDocuments(query),
      ])
      res.json({ items, page, limit, total, pages: Math.ceil(total / limit) })
    } catch (error) { next(error) }
  })
  router.post('/', authenticate, authorize(allowedRoles), async (req, res, next) => {
    try {
      const payload = { ...req.body }
      if (Model === Project && payload.tour !== undefined) {
        return res.status(400).json({ message: 'Configure o tour através dos endpoints próprios do projecto.' })
      }
      if (Model === Project && payload.showcase !== undefined) {
        return res.status(400).json({ message: 'A demonstração de imagens será configurada depois de guardar o projecto e carregar as imagens.' })
      }
      if (Model === Quotation) {
        payload.createdBy = req.auth.sub
        payload.items = (payload.items || []).map(item => ({ ...item, subtotal: Number(item.quantity) * Number(item.unitPrice) }))
        const subtotal = payload.items.reduce((sum, item) => sum + item.subtotal, 0)
        const discount = Number(payload.discount) || 0
        const taxRate = Number(payload.taxRate) || 0
        payload.total = Math.max(0, (subtotal - discount) * (1 + taxRate / 100))
      }
      const item = await Model.create(payload)
      await logActivity(req.auth.sub, 'created', path, item.id)
      res.status(201).json({ item })
    } catch (error) { next(error) }
  })
  if (Model === Project) {
    const projectTourUpload = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: tourImageMaxBytes, files: 1 },
      fileFilter(_req, file, callback) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
          return callback(new Error('Envie uma imagem JPG, PNG ou WebP para o tour.'))
        }
        callback(null, true)
      },
    })
    router.put('/:id/tour', authenticate, authorize(allowedRoles), async (req, res, next) => {
      try {
        const tour = validateProjectTour(req.body)
        const project = await Project.findById(req.params.id)
        if (!project) return res.status(404).json({ message: 'Projecto não encontrado.' })

        const previousFloors = project.tour?.floors || []
        const previousRooms = project.tour?.rooms || []
        const floorIds = new Set(tour.floors.map(floor => floor.id))
        const roomIds = new Set(tour.rooms.map(room => room.id))
        const removedImages = [
          ...previousFloors.filter(floor => !floorIds.has(floor.id)).map(floor => floor.plan),
          ...previousRooms.filter(room => !roomIds.has(room.id)).map(room => room.panorama),
        ].filter(Boolean)

        const previousFloorPlans = new Map(previousFloors.map(floor => [floor.id, floor.plan]))
        const previousPanoramas = new Map(previousRooms.map(room => [room.id, room.panorama]))
        project.tour = {
          ...tour,
          floors: tour.floors.map(floor => ({ ...floor, plan: previousFloorPlans.get(floor.id) || null })),
          rooms: tour.rooms.map(room => ({ ...room, panorama: previousPanoramas.get(room.id) || null })),
        }
        await project.save()
        for (const image of removedImages) await deleteTourImage(image)
        await logActivity(req.auth.sub, 'project-tour-updated', path, project.id)
        res.json({ item: project })
      } catch (error) { next(error) }
    })
    router.post('/:id/tour/floors/:floorId/plan', authenticate, authorize(allowedRoles), projectTourUpload.single('image'), async (req, res, next) => {
      let uploadedImage
      let saved = false
      try {
        if (!req.file) return res.status(400).json({ message: 'Seleccione uma planta para carregar.' })
        if (!process.env.CLOUDINARY_CLOUD_NAME) return res.status(503).json({ message: 'O carregamento das plantas do tour requer a configuração do Cloudinary.' })
        const project = await Project.findById(req.params.id)
        if (!project) return res.status(404).json({ message: 'Projecto não encontrado.' })
        const floor = project.tour?.floors.find(item => item.id === req.params.floorId)
        if (!floor) return res.status(404).json({ message: 'Piso não encontrado no tour.' })

        uploadedImage = await uploadTourImage(req.file, project.id, 'floor', floor.id)
        const previousImage = floor.plan
        floor.plan = uploadedImage
        await project.save()
        saved = true
        await deleteTourImage(previousImage)
        await logActivity(req.auth.sub, 'project-tour-plan-updated', path, project.id, floor.name)
        res.json({ item: project })
      } catch (error) {
        if (uploadedImage && !saved) {
          try { await deleteTourImage(uploadedImage) } catch (cleanupError) {
            error.message = `${error.message} A limpeza da nova imagem também falhou: ${cleanupError.message}`
          }
        }
        next(error)
      }
    })
    router.delete('/:id/tour/floors/:floorId/plan', authenticate, authorize(allowedRoles), async (req, res, next) => {
      try {
        const project = await Project.findById(req.params.id)
        if (!project) return res.status(404).json({ message: 'Projecto não encontrado.' })
        const floor = project.tour?.floors.find(item => item.id === req.params.floorId)
        if (!floor) return res.status(404).json({ message: 'Piso não encontrado no tour.' })
        const previousImage = floor.plan
        floor.plan = null
        await project.save()
        await deleteTourImage(previousImage)
        await logActivity(req.auth.sub, 'project-tour-plan-removed', path, project.id, floor.name)
        res.status(204).end()
      } catch (error) { next(error) }
    })
    router.post('/:id/tour/rooms/:roomId/panorama', authenticate, authorize(allowedRoles), projectTourUpload.single('image'), async (req, res, next) => {
      let uploadedImage
      let saved = false
      try {
        if (!req.file) return res.status(400).json({ message: 'Seleccione uma imagem 360° para carregar.' })
        if (!process.env.CLOUDINARY_CLOUD_NAME) return res.status(503).json({ message: 'O carregamento das imagens do tour requer a configuração do Cloudinary.' })
        const project = await Project.findById(req.params.id)
        if (!project) return res.status(404).json({ message: 'Projecto não encontrado.' })
        const room = project.tour?.rooms.find(item => item.id === req.params.roomId)
        if (!room) return res.status(404).json({ message: 'Compartimento não encontrado no tour.' })

        uploadedImage = await uploadTourImage(req.file, project.id, 'room', room.id)
        const previousImage = room.panorama
        room.panorama = uploadedImage
        await project.save()
        saved = true
        await deleteTourImage(previousImage)
        await logActivity(req.auth.sub, 'project-tour-panorama-updated', path, project.id, room.name)
        res.json({ item: project })
      } catch (error) {
        if (uploadedImage && !saved) {
          try { await deleteTourImage(uploadedImage) } catch (cleanupError) {
            error.message = `${error.message} A limpeza da nova imagem também falhou: ${cleanupError.message}`
          }
        }
        next(error)
      }
    })
    router.delete('/:id/tour/rooms/:roomId/panorama', authenticate, authorize(allowedRoles), async (req, res, next) => {
      try {
        const project = await Project.findById(req.params.id)
        if (!project) return res.status(404).json({ message: 'Projecto não encontrado.' })
        const room = project.tour?.rooms.find(item => item.id === req.params.roomId)
        if (!room) return res.status(404).json({ message: 'Compartimento não encontrado no tour.' })
        const previousImage = room.panorama
        room.panorama = null
        await project.save()
        await deleteTourImage(previousImage)
        await logActivity(req.auth.sub, 'project-tour-panorama-removed', path, project.id, room.name)
        res.status(204).end()
      } catch (error) { next(error) }
    })
    const projectCoverUpload = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024, files: 1 },
      fileFilter(_req, file, callback) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
          return callback(new Error('Envie uma imagem de capa em JPG, PNG ou WebP.'))
        }
        callback(null, true)
      },
    })
    router.post('/:id/cover', authenticate, authorize(allowedRoles), projectCoverUpload.single('coverImage'), async (req, res, next) => {
      try {
        if (!req.file) return res.status(400).json({ message: 'Seleccione uma imagem de capa.' })
        if (!process.env.CLOUDINARY_CLOUD_NAME) return res.status(503).json({ message: 'O carregamento de imagens requer a configuração do Cloudinary.' })
        const project = await Project.findById(req.params.id)
        if (!project) return res.status(404).json({ message: 'Projecto não encontrado.' })
        const cover = await uploadToCloudinary(req.file, 'arqcons/projects/covers')
        project.coverImage = cover.url
        await project.save()
        await logActivity(req.auth.sub, 'project-cover-updated', path, project.id)
        res.json({ item: project })
      } catch (error) { next(error) }
    })
    const projectGalleryUpload = multer({
      storage: multer.memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024, files: 10 },
      fileFilter(_req, file, callback) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
          return callback(new Error('Envie imagens em JPG, PNG ou WebP.'))
        }
        callback(null, true)
      },
    })
    router.post('/:id/gallery', authenticate, authorize(allowedRoles), projectGalleryUpload.array('images', 10), async (req, res, next) => {
      try {
        if (!req.files?.length) return res.status(400).json({ message: 'Seleccione pelo menos uma imagem para carregar.' })
        if (!process.env.CLOUDINARY_CLOUD_NAME) return res.status(503).json({ message: 'O carregamento de imagens requer a configuração do Cloudinary.' })
        const project = await Project.findById(req.params.id).select('gallery')
        if (!project) return res.status(404).json({ message: 'Projecto não encontrado.' })
        if (project.gallery.length + req.files.length > 20) {
          return res.status(400).json({ message: 'Cada projecto pode ter no máximo 20 imagens na galeria.' })
        }
        const images = await Promise.all(req.files.map(file => uploadToCloudinary(file, 'arqcons/projects/gallery')))
        project.gallery.push(...images)
        await project.save()
        await logActivity(req.auth.sub, 'project-gallery-updated', path, project.id)
        res.json({ item: project })
      } catch (error) { next(error) }
    })
  }
  router.get('/:id', authenticate, authorize(allowedRoles), async (req, res, next) => {
    try {
      const query = Model.findById(req.params.id)
      if (Model === Project) query.select('-model3d -floorPlan')
      const item = await query
      if (!item) return res.status(404).json({ message: 'Registo não encontrado.' })
      res.json({ item })
    } catch (error) { next(error) }
  })
  router.put('/:id', authenticate, authorize(allowedRoles), async (req, res, next) => {
    try {
      const payload = { ...req.body }
      if (Model === Project && payload.tour !== undefined) {
        return res.status(400).json({ message: 'Configure o tour através dos endpoints próprios do projecto.' })
      }
      if (Model === Project && payload.showcase !== undefined) {
        const result = await validateProjectShowcase(req.params.id, payload.showcase)
        if (result.notFound) return res.status(404).json({ message: 'Projecto não encontrado.' })
        if (result.error) return res.status(400).json({ message: result.error })
        payload.showcase = result.showcase
      }
      if (Model === Quotation && Array.isArray(payload.items)) {
        payload.items = payload.items.map(item => ({ ...item, subtotal: Number(item.quantity) * Number(item.unitPrice) }))
        const subtotal = payload.items.reduce((sum, item) => sum + item.subtotal, 0)
        const discount = Number(payload.discount) || 0
        const taxRate = Number(payload.taxRate) || 0
        payload.total = Math.max(0, (subtotal - discount) * (1 + taxRate / 100))
      }
      const item = await Model.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true })
      if (!item) return res.status(404).json({ message: 'Registo não encontrado.' })
      await logActivity(req.auth.sub, 'updated', path, item.id)
      res.json({ item })
    } catch (error) { next(error) }
  })
  router.patch('/:id/status', authenticate, authorize(allowedRoles), async (req, res, next) => {
    try {
      const allowedStatuses = statusValues[path]
      if (!allowedStatuses || !allowedStatuses.includes(req.body.status)) return res.status(400).json({ message: 'Estado inválido.' })
      const item = await Model.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true, runValidators: true })
      if (!item) return res.status(404).json({ message: 'Registo não encontrado.' })
      await logActivity(req.auth.sub, 'status-updated', path, item.id, req.body.status)
      res.json({ item })
    } catch (error) { next(error) }
  })
  router.delete('/:id', authenticate, authorize(allowedRoles), async (req, res, next) => {
    try {
      let item
      if (!hardDelete && archiveField && Model.schema.path(archiveField)) {
        item = await Model.findByIdAndUpdate(req.params.id, { [archiveField]: archiveValue }, { new: true, runValidators: true })
      } else if (Model === Project) {
        const project = await Project.findById(req.params.id)
        if (!project) return res.status(404).json({ message: 'Registo não encontrado.' })
        await deleteTourAssets(project.tour)
        item = await Project.findByIdAndDelete(req.params.id)
      } else {
        item = await Model.findByIdAndDelete(req.params.id)
      }
      if (!item) return res.status(404).json({ message: 'Registo não encontrado.' })
      await logActivity(req.auth.sub, hardDelete ? 'deleted' : 'archived', path, item.id)
      res.status(204).end()
    } catch (error) { next(error) }
  })
  app.use(`/api/${path}`, router)
}

registerCrud('clients', Client, roles.commercial, { searchable: ['name', 'email', 'phone', 'company'] })
registerCrud('quote-requests', QuoteRequest, roles.commercial, { searchable: ['name', 'email', 'phone', 'service', 'reference', 'location'], archiveField: null })
registerCrud('quotations', Quotation, roles.commercial, { searchable: ['title', 'clientName'], archiveField: null })
registerCrud('projects', Project, roles.project, {
  searchable: ['title', 'name', 'location', 'category'],
  publicFilter: {
    isPublished: true,
    title: { $type: 'string', $regex: /\S/ },
    category: { $type: 'string', $regex: /\S/ },
    coverImage: { $type: 'string', $regex: /^https?:\/\/\S+/i },
  },
  hardDelete: true,
})
registerCrud('services', Service, roles.admin, { searchable: ['name', 'category'], archiveField: 'isPublished', archiveValue: false, publicFilter: { isPublished: true } })

app.get('/api/quotations/:id/pdf', authenticate, authorize(roles.commercial), async (req, res, next) => {
  try {
    const quotation = await Quotation.findById(req.params.id).lean()
    if (!quotation) return res.status(404).json({ message: 'Proposta não encontrada.' })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="proposta-${quotation.id}.pdf"`)
    const document = new PDFDocument({ margin: 55 })
    document.pipe(res)
    document.fontSize(22).fillColor('#142b45').text('TRAÇO', { characterSpacing: 2 })
    document.moveDown().fontSize(18).text('Proposta comercial')
    document.moveDown().fontSize(11).fillColor('#333b45').text(`Referência: ${quotation.id}`)
    document.text(`Cliente: ${quotation.clientName}`)
    document.text(`Estado: ${quotation.status}`)
    document.moveDown().fontSize(12).text(quotation.title)
    document.moveDown()
    for (const item of quotation.items) {
      document.fontSize(10).text(`${item.description}  |  ${item.quantity} x ${item.unitPrice.toLocaleString('pt-PT')} MZN  |  ${item.subtotal.toLocaleString('pt-PT')} MZN`)
    }
    document.moveDown().fontSize(12).fillColor('#142b45').text(`Total: ${Number(quotation.total).toLocaleString('pt-PT')} MZN`)
    if (quotation.terms) document.moveDown().fontSize(9).fillColor('#555').text(`Condições: ${quotation.terms}`)
    document.end()
  } catch (error) { next(error) }
})

app.get('/api/dashboard/stats', authenticate, authorize(roles.all), async (_req, res, next) => {
  try {
    const [clients, quoteRequests, quotations, activeProjects, recentRequests, monthlyRows, activities] = await Promise.all([
      Client.countDocuments({ status: { $ne: 'archived' } }),
      QuoteRequest.countDocuments(),
      Quotation.countDocuments(),
      Project.countDocuments({ status: 'Em execução' }),
      QuoteRequest.find().sort({ createdAt: -1 }).limit(5).select('reference client name company email phone location service constructionType area description budget files status createdAt').lean(),
      QuoteRequest.aggregate([
        { $match: { createdAt: { $gte: new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1) } } },
        { $group: { _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } }, count: { $sum: 1 } } },
        { $sort: { '_id.year': 1, '_id.month': 1 } },
      ]),
      ActivityLog.find().sort({ createdAt: -1 }).limit(8).populate('actor', 'name').lean(),
    ])
    const monthlyMap = new Map(monthlyRows.map(row => [`${row._id.year}-${row._id.month}`, row.count]))
    const monthly = Array.from({ length: 6 }, (_value, index) => {
      const date = new Date(new Date().getFullYear(), new Date().getMonth() - 5 + index, 1)
      return { month: new Intl.DateTimeFormat('pt-PT', { month: 'short' }).format(date), count: monthlyMap.get(`${date.getFullYear()}-${date.getMonth() + 1}`) || 0 }
    })
    res.json({
      metrics: { clients, quoteRequests, quotations, activeProjects },
      monthly,
      recentRequests,
      recentActivity: activities.map(entry => ({ ...entry, actorName: entry.actor?.name || 'Sistema' })),
    })
  } catch (error) { next(error) }
})

app.get('/api/admin/logs', authenticate, authorize(roles.admin), async (req, res, next) => {
  try {
    const type = req.query.type
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1)
    const limit = 30
    if (!['activity', 'technical'].includes(type)) {
      return res.status(400).json({ message: 'Seleccione logs de actividade ou logs técnicos.' })
    }

    const Model = type === 'activity' ? ActivityLog : TechnicalLog
    const query = Model.find().sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
    if (type === 'activity') query.populate('actor', 'name')
    const [items, total] = await Promise.all([
      query.lean(),
      Model.countDocuments(),
    ])
    res.json({
      items: type === 'activity'
        ? items.map(item => ({ ...item, actorName: item.actor?.name || 'Sistema' }))
        : items,
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    })
  } catch (error) { next(error) }
})

app.get('/api/health', (_req, res) => res.json({ status: 'ok', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' }))

app.get('/api/demo/manifest', async (req, res, next) => {
  try {
    const manifest = JSON.parse(await readFile(demoManifestPath, 'utf8'))
    const assetBase = process.env.DEMO_ASSET_BASE_URL || `${req.protocol}://${req.get('host')}`
    res.json({ ...manifest, assetBase: `${assetBase.replace(/\/+$/, '')}/` })
  } catch (error) {
    next(error)
  }
})

app.use((error, req, res, _next) => {
  console.error(error)
  const statusCode = error.statusCode || error.status || 500
  TechnicalLog.create({
    name: error.name,
    message: String(error.message || 'Erro interno').slice(0, 2000),
    method: req.method,
    path: req.path,
    statusCode,
    stack: String(error.stack || '').slice(0, 8000),
  }).catch(logError => console.error('Não foi possível guardar o log técnico:', logError))
  if (error instanceof multer.MulterError) {
    const tourUpload = req.path.includes('/tour/')
    const maxMiB = Math.ceil(tourImageMaxBytes / (1024 * 1024))
    const message = error.code === 'LIMIT_FILE_SIZE'
      ? tourUpload ? `Cada imagem do tour pode ter no máximo ${maxMiB} MiB.` : 'Cada ficheiro pode ter no máximo 10 MB.'
      : 'Foram enviados ficheiros em excesso ou inválidos.'
    return res.status(400).json({ message })
  }
  if (error.name === 'ValidationError') return res.status(400).json({ message: Object.values(error.errors).map(item => item.message).join(' ') })
  if (error.name === 'CastError') return res.status(400).json({ message: 'Identificador inválido.' })
  if (error.code === 11000) return res.status(409).json({ message: 'Já existe um registo com estes dados.' })
  if (error.message === 'Origin is not allowed by CORS.') return res.status(403).json({ message: 'Origem não autorizada.' })
  if (error.message === 'Formato de ficheiro não permitido.' || error.message.startsWith('Envie uma imagem de capa')
    || error.message.startsWith('Envie uma imagem JPG, PNG ou WebP')) return res.status(400).json({ message: error.message })
  if (error.statusCode === 400) return res.status(400).json({ message: error.message })
  res.status(500).json({ message: production ? 'Ocorreu um erro interno.' : error.message })
})

export default app
