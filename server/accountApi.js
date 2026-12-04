import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const scrypt = promisify(scryptCallback)
const credentialsPath = fileURLToPath(new URL('../data/user-credentials.json', import.meta.url))
const profilesPath = fileURLToPath(new URL('../data/user-profiles.json', import.meta.url))
const maxRequestBytes = 16 * 1024
const sessions = new Map()
let writeQueue = Promise.resolve()

function requestError(statusCode, message) {
  const error = new Error(message)
  error.statusCode = statusCode
  return error
}

async function readJsonBody(request) {
  const chunks = []
  let size = 0

  for await (const chunk of request) {
    size += chunk.length
    if (size > maxRequestBytes) {
      throw requestError(413, 'Account request is too large.')
    }
    chunks.push(chunk)
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw requestError(400, 'Request body must contain valid JSON.')
    }
    throw error
  }
}

async function readRecords(path, label) {
  let records
  try {
    records = JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }

  if (!Array.isArray(records)) {
    throw new Error(`${label} file must contain a JSON array.`)
  }
  return records
}

async function writeRecords(path, records) {
  await mkdir(dirname(path), { recursive: true })
  const temporaryPath = `${path}.${process.pid}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(records, null, 2)}\n`, 'utf8')
  await rename(temporaryPath, path)
}

function queueWrite(operation) {
  const write = writeQueue.then(operation)
  writeQueue = write.catch(() => {})
  return write
}

function normalizeEmail(value) {
  if (typeof value !== 'string') throw requestError(400, 'Email address is required.')
  const email = value.trim().toLowerCase()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw requestError(400, 'Enter a valid email address.')
  }
  return email
}

function validatePassword(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) {
    throw requestError(400, 'Password must be between 8 and 128 characters.')
  }
  return value
}

function text(value, field, limit, required = false) {
  if (typeof value !== 'string') {
    if (!required && (value === undefined || value === null)) return ''
    throw requestError(400, `${field} must be text.`)
  }
  const normalized = value.trim()
  if (normalized.length > limit || (required && !normalized)) {
    throw requestError(400, `${field} is required or too long.`)
  }
  return normalized
}

function validateAddresses(addresses) {
  if (!Array.isArray(addresses) || addresses.length > 10) {
    throw requestError(400, 'Save between 0 and 10 shipping addresses.')
  }

  const ids = new Set()
  const result = addresses.map((address) => {
    if (!address || typeof address !== 'object' || Array.isArray(address)) {
      throw requestError(400, 'Each saved address must be an object.')
    }
    const id = text(address.id || randomUUID(), 'Address ID', 80, true)
    if (ids.has(id)) throw requestError(400, 'Saved address IDs must be unique.')
    ids.add(id)

    const label = text(address.label, 'Address label', 20, true).toLowerCase()
    if (!['home', 'office', 'other'].includes(label)) {
      throw requestError(400, 'Choose Home, Office, or Other for each address label.')
    }
    const details = {
      addressLine1: text(address.addressLine1, 'Address line 1', 200),
      addressLine2: text(address.addressLine2, 'Address line 2', 200),
      city: text(address.city, 'City', 100),
      region: text(address.region, 'State or region', 100),
      postalCode: text(address.postalCode, 'Postal code', 30),
      country: text(address.country, 'Country', 100),
    }
    if (['addressLine1', 'city', 'region', 'postalCode', 'country'].some((field) => !details[field])) {
      throw requestError(400, 'Complete all required fields for each saved address.')
    }
    if (typeof address.isDefault !== 'boolean') {
      throw requestError(400, 'Choose a default shipping address.')
    }
    return { id, label, type: 'shipping', ...details, isDefault: address.isDefault }
  })

  if (result.length && result.filter((address) => address.isDefault).length !== 1) {
    throw requestError(400, 'Choose exactly one default shipping address.')
  }
  return result
}

function validateProfile(payload, existing) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw requestError(400, 'Profile details are required.')
  }
  const firstName = text(payload.firstName, 'First name', 80, true)
  const lastName = text(payload.lastName, 'Last name', 80, true)
  const phone = text(payload.phone, 'Phone number', 40)
  const dateOfBirth = text(payload.dateOfBirth, 'Date of birth', 10)
  if (dateOfBirth && !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
    throw requestError(400, 'Enter a valid date of birth.')
  }
  const gender = payload.gender
  if (!['', 'female', 'male', 'nonbinary', 'prefer_not_to_say', 'other'].includes(gender)) {
    throw requestError(400, 'Choose a valid profile option.')
  }
  if (typeof payload.marketingEmails !== 'boolean') {
    throw requestError(400, 'Choose whether to receive atelier updates.')
  }

  return {
    ...existing,
    firstName,
    lastName,
    phone,
    dateOfBirth,
    gender,
    addresses: validateAddresses(payload.addresses),
    preferences: { marketingEmails: payload.marketingEmails },
    updatedAt: new Date().toISOString(),
  }
}

function validateOrder(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw requestError(400, 'Order details are required.')
  }
  if (!Array.isArray(payload.items) || payload.items.length < 1 || payload.items.length > 50) {
    throw requestError(400, 'An order must contain between 1 and 50 items.')
  }

  const items = payload.items.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw requestError(400, 'Each order item must be an object.')
    }
    const unitPrice = Number(item.unitPrice)
    if (!Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > 100000) {
      throw requestError(400, 'Order item price is invalid.')
    }
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20) {
      throw requestError(400, 'Order item quantity is invalid.')
    }
    const colorIndex = Number(item.colorIndex)
    if (!Number.isInteger(colorIndex) || colorIndex < 0 || colorIndex > 50) {
      throw requestError(400, 'Order item color is invalid.')
    }
    return {
      productId: text(item.productId, 'Product ID', 100, true),
      productName: text(item.productName, 'Product name', 160, true),
      sku: text(item.sku, 'Product SKU', 60),
      image: text(item.image, 'Product image', 500),
      size: text(item.size, 'Product size', 30, true),
      colorIndex,
      colorName: text(item.colorName, 'Product color', 60, true),
      unitPrice,
      quantity: item.quantity,
    }
  })

  const address = payload.shippingAddress
  if (!address || typeof address !== 'object' || Array.isArray(address)) {
    throw requestError(400, 'Order shipping address is required.')
  }
  const shippingAddress = {
    firstName: text(address.firstName, 'First name', 80, true),
    lastName: text(address.lastName, 'Last name', 80, true),
    email: normalizeEmail(address.email),
    phone: text(address.phone, 'Phone number', 40, true),
    street: text(address.street, 'Street address', 200, true),
    city: text(address.city, 'City', 100, true),
    state: text(address.state, 'State or region', 100, true),
    postal: text(address.postal, 'Postal code', 30, true),
    country: text(address.country, 'Country', 100, true),
  }
  if (!['courier', 'pickup'].includes(payload.deliveryMethod)) {
    throw requestError(400, 'Choose a valid delivery method.')
  }
  if (!['card', 'wallet', 'bank'].includes(payload.paymentMethod)) {
    throw requestError(400, 'Choose a valid payment method.')
  }

  const now = new Date().toISOString()
  return {
    id: randomUUID(),
    number: `SQ-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`,
    createdAt: now,
    status: 'confirmed',
    statusTimeline: [
      { status: 'confirmed', label: 'Order confirmed', timestamp: now },
      { status: 'preparing', label: 'Being prepared at the atelier', timestamp: null },
      { status: 'shipped', label: 'Handed to the courier', timestamp: null },
      { status: 'delivered', label: 'Delivered', timestamp: null },
    ],
    tracking: { carrier: null, trackingNumber: null, trackingUrl: null },
    items,
    subtotal: items.reduce((total, item) => total + item.unitPrice * item.quantity, 0),
    total: items.reduce((total, item) => total + item.unitPrice * item.quantity, 0),
    shippingAddress,
    deliveryMethod: payload.deliveryMethod,
    paymentMethod: payload.paymentMethod,
  }
}

async function passwordHash(password, salt) {
  return (await scrypt(password, salt, 64)).toString('hex')
}

function sendJson(response, statusCode, body) {
  response.statusCode = statusCode
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.end(JSON.stringify(body))
}

async function authenticatedProfile(request) {
  const authorization = request.headers.authorization || ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
  const userId = sessions.get(token)
  if (!userId) throw requestError(401, 'Please sign in to continue.')

  const profiles = await readRecords(profilesPath, 'User profiles')
  const profile = profiles.find((record) => record.id === userId)
  if (!profile) {
    sessions.delete(token)
    throw requestError(401, 'Please sign in to continue.')
  }
  return { token, profiles, profile }
}

export async function getAuthenticatedAccount(request) {
  return authenticatedProfile(request)
}

async function register(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw requestError(400, 'Account details are required.')
  }
  const email = normalizeEmail(payload.email)
  const password = validatePassword(payload.password)
  const firstName = text(payload.firstName, 'First name', 80, true)
  const lastName = text(payload.lastName, 'Last name', 80, true)
  const salt = randomBytes(16).toString('hex')
  const hash = await passwordHash(password, salt)

  return queueWrite(async () => {
    const [credentials, profiles] = await Promise.all([
      readRecords(credentialsPath, 'User credentials'),
      readRecords(profilesPath, 'User profiles'),
    ])
    if (credentials.some((record) => record.email === email)) {
      throw requestError(409, 'An account with this email already exists.')
    }

    const id = randomUUID()
    const now = new Date().toISOString()
    const credential = { id, email, password: { algorithm: 'scrypt', salt, hash }, createdAt: now }
    const profile = {
      id,
      email,
      firstName,
      lastName,
      phone: '',
      dateOfBirth: '',
      gender: '',
      addresses: [],
      preferences: { marketingEmails: false },
      orderHistory: [],
      createdAt: now,
      updatedAt: now,
    }
    profiles.push(profile)
    credentials.push(credential)
    await writeRecords(profilesPath, profiles)
    await writeRecords(credentialsPath, credentials)
    const token = randomBytes(32).toString('hex')
    sessions.set(token, id)
    return { token, profile }
  })
}

async function login(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw requestError(400, 'Account details are required.')
  }
  const email = normalizeEmail(payload.email)
  const password = validatePassword(payload.password)
  const credentials = await readRecords(credentialsPath, 'User credentials')
  const credential = credentials.find((record) => record.email === email)
  if (!credential) throw requestError(401, 'Email or password is incorrect.')

  const hash = await passwordHash(password, credential.password.salt)
  const expected = Buffer.from(credential.password.hash, 'hex')
  const actual = Buffer.from(hash, 'hex')
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw requestError(401, 'Email or password is incorrect.')
  }

  return queueWrite(async () => {
    const [latestCredentials, profiles] = await Promise.all([
      readRecords(credentialsPath, 'User credentials'),
      readRecords(profilesPath, 'User profiles'),
    ])
    const credentialIndex = latestCredentials.findIndex((record) => record.id === credential.id)
    const profileIndex = profiles.findIndex((record) => record.id === credential.id)
    if (credentialIndex < 0 || profileIndex < 0) {
      throw requestError(401, 'Email or password is incorrect.')
    }

    const lastLoginAt = new Date().toISOString()
    latestCredentials[credentialIndex] = { ...latestCredentials[credentialIndex], lastLoginAt }
    profiles[profileIndex] = { ...profiles[profileIndex], lastLoginAt }
    await writeRecords(credentialsPath, latestCredentials)
    await writeRecords(profilesPath, profiles)
    const token = randomBytes(32).toString('hex')
    sessions.set(token, credential.id)
    return { token, profile: profiles[profileIndex] }
  })
}

async function createOrder(request, payload) {
  const { token, profile } = await authenticatedProfile(request)
  const order = validateOrder(payload)

  return queueWrite(async () => {
    const profiles = await readRecords(profilesPath, 'User profiles')
    const index = profiles.findIndex((record) => record.id === profile.id)
    if (index < 0 || !sessions.has(token)) {
      throw requestError(401, 'Please sign in to place an order.')
    }
    const updatedProfile = {
      ...profiles[index],
      orderHistory: [order, ...(profiles[index].orderHistory || [])],
    }
    profiles[index] = updatedProfile
    await writeRecords(profilesPath, profiles)
    return { order, profile: updatedProfile }
  })
}

async function handleAccount(request, response) {
  try {
    if (request.method === 'POST') {
      if (!request.headers['content-type']?.startsWith('application/json')) {
        sendJson(response, 415, { error: 'Send account details as JSON.' })
        return
      }
      const payload = await readJsonBody(request)
      const result = payload.action === 'register'
        ? await register(payload)
        : payload.action === 'login'
          ? await login(payload)
          : payload.action === 'place-order'
            ? await createOrder(request, payload)
            : null
      if (!result) throw requestError(400, 'Choose a valid account action.')
      sendJson(response, ['register', 'place-order'].includes(payload.action) ? 201 : 200, result)
      return
    }

    if (request.method === 'GET') {
      const { profile } = await authenticatedProfile(request)
      sendJson(response, 200, { profile })
      return
    }

    if (request.method === 'PUT') {
      if (!request.headers['content-type']?.startsWith('application/json')) {
        sendJson(response, 415, { error: 'Send profile details as JSON.' })
        return
      }
      const { token, profile: existing } = await authenticatedProfile(request)
      const updated = validateProfile(await readJsonBody(request), existing)
      await queueWrite(async () => {
        const latestProfiles = await readRecords(profilesPath, 'User profiles')
        const index = latestProfiles.findIndex((record) => record.id === existing.id)
        if (index < 0 || !sessions.has(token)) throw requestError(401, 'Please sign in to continue.')
        latestProfiles[index] = updated
        await writeRecords(profilesPath, latestProfiles)
      })
      sendJson(response, 200, { profile: updated })
      return
    }

    if (request.method === 'DELETE') {
      const authorization = request.headers.authorization || ''
      const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
      sessions.delete(token)
      sendJson(response, 200, { signedOut: true })
      return
    }

    response.setHeader('allow', 'GET, POST, PUT, DELETE')
    sendJson(response, 405, { error: 'This account request method is not supported.' })
  } catch (error) {
    const statusCode = error.statusCode || 500
    if (statusCode === 500) console.error('Unable to process account request:', error)
    sendJson(response, statusCode, {
      error: statusCode === 500 ? 'Unable to process your account request. Please try again.' : error.message,
    })
  }
}

export default function accountApi() {
  return {
    name: 'account-json-api',
    configureServer(server) {
      server.middlewares.use('/api/account', handleAccount)
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/account', handleAccount)
    },
  }
}
