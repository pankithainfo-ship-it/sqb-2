import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const sessions = new Map()
const maxRequestBytes = 16 * 1024
const sessionLifetimeMs = 8 * 60 * 60 * 1000
const credentialsPath = fileURLToPath(new URL('../data/admin-credentials.json', import.meta.url))
let configuredEmail = process.env.SQB_ADMIN_EMAIL
let configuredPassword = process.env.SQB_ADMIN_PASSWORD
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
      throw requestError(413, 'Admin login request is too large.')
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

async function readRecords() {
  try {
    const records = JSON.parse(await readFile(credentialsPath, 'utf8'))
    if (!Array.isArray(records)) {
      throw new Error('Admin credentials file must contain a JSON array.')
    }
    return records
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

async function writeRecords(records) {
  await mkdir(dirname(credentialsPath), { recursive: true })
  const temporaryPath = `${credentialsPath}.${process.pid}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(records, null, 2)}\n`, 'utf8')
  await rename(temporaryPath, credentialsPath)
}

function queueWrite(operation) {
  const write = writeQueue.then(operation)
  writeQueue = write.catch(() => {})
  return write
}

async function findAdmin(email, password) {
  const credentials = await readRecords()

  if (credentials.length === 0 && configuredEmail && configuredPassword) {
    return queueWrite(async () => {
      const latestCredentials = await readRecords()
      if (latestCredentials.length === 0) {
        const normalizedEmail = configuredEmail.trim().toLowerCase()
        const now = new Date().toISOString()
        await writeRecords([{
          id: randomUUID(),
          email: normalizedEmail,
          password: configuredPassword,
          createdAt: now,
        }])
        latestCredentials.push({
          email: normalizedEmail,
          password: configuredPassword,
        })
      }
      return latestCredentials
    }).then(async (latestCredentials) => verifyAdmin(latestCredentials, email, password))
  }

  if (credentials.length === 0) {
    throw requestError(503, 'Admin sign-in is not configured. Set SQB_ADMIN_EMAIL and SQB_ADMIN_PASSWORD on the server.')
  }

  return verifyAdmin(credentials, email, password)
}

async function verifyAdmin(credentials, email, password) {
  const credential = credentials.find((record) => record.email === email)
  if (typeof credential?.password !== 'string') {
    throw requestError(401, 'Admin email or password is incorrect.')
  }

  const expected = Buffer.from(credential.password)
  const actual = Buffer.from(password)
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw requestError(401, 'Admin email or password is incorrect.')
  }
}

export function requireAdmin(request) {
  const authorization = request.headers.authorization || ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
  const expiresAt = sessions.get(token)
  if (!token || !expiresAt || expiresAt <= Date.now()) {
    sessions.delete(token)
    throw requestError(401, 'Sign in as an administrator to save product details.')
  }
}

function sendJson(response, statusCode, body) {
  response.statusCode = statusCode
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.end(JSON.stringify(body))
}

async function handleAdmin(request, response) {
  try {
    if (request.method === 'POST') {
      if (!request.headers['content-type']?.startsWith('application/json')) {
        throw requestError(415, 'Send admin sign-in details as JSON.')
      }

      const payload = await readJsonBody(request)
      const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
      const password = typeof payload.password === 'string' ? payload.password : ''
      if (email.length > 254 || password.length > 128) {
        throw requestError(401, 'Admin email or password is incorrect.')
      }
      await findAdmin(email, password)

      const token = randomBytes(32).toString('hex')
      sessions.set(token, Date.now() + sessionLifetimeMs)
      sendJson(response, 200, { token })
      return
    }

    if (request.method === 'GET') {
      const authorization = request.headers.authorization || ''
      const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
      const expiresAt = sessions.get(token)
      if (!token || !expiresAt || expiresAt <= Date.now()) {
        sessions.delete(token)
        throw requestError(401, 'Admin session has expired. Sign in again.')
      }
      sendJson(response, 200, { authenticated: true })
      return
    }

    if (request.method === 'DELETE') {
      const authorization = request.headers.authorization || ''
      const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
      sessions.delete(token)
      sendJson(response, 200, { signedOut: true })
      return
    }

    response.setHeader('allow', 'GET, POST, DELETE')
    sendJson(response, 405, { error: 'This admin request method is not supported.' })
  } catch (error) {
    const statusCode = error.statusCode || 500
    if (statusCode === 500) console.error('Unable to process admin request:', error)
    sendJson(response, statusCode, {
      error: statusCode === 500 ? 'Unable to process your admin request. Please try again.' : error.message,
    })
  }
}

export default function adminApi(credentials = {}) {
  configuredEmail = credentials.email ?? process.env.SQB_ADMIN_EMAIL
  configuredPassword = credentials.password ?? process.env.SQB_ADMIN_PASSWORD
  return {
    name: 'admin-json-api',
    configureServer(server) {
      server.middlewares.use('/api/admin', handleAdmin)
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/admin', handleAdmin)
    },
  }
}
