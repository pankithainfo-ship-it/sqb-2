import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const storagePath = fileURLToPath(new URL('../data/shipping-details.json', import.meta.url))
const maxRequestBytes = 16 * 1024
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
      throw requestError(413, 'Shipping details request is too large.')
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

function validateShippingDetails(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw requestError(400, 'Shipping details are required.')
  }

  const fieldLimits = {
    email: 254,
    phone: 40,
    firstName: 80,
    lastName: 80,
    street: 200,
    city: 100,
    state: 100,
    postal: 30,
    country: 100,
  }
  const details = {}

  for (const [field, limit] of Object.entries(fieldLimits)) {
    if (typeof payload[field] !== 'string') {
      throw requestError(400, `${field} is required.`)
    }
    const value = payload[field].trim()
    if (!value || value.length > limit) {
      throw requestError(400, `${field} is empty or too long.`)
    }
    details[field] = value
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email)) {
    throw requestError(400, 'Enter a valid email address.')
  }
  if (details.phone.replace(/\D/g, '').length < 7) {
    throw requestError(400, 'Enter a valid phone number.')
  }
  if (!['courier', 'pickup'].includes(payload.delivery)) {
    throw requestError(400, 'Choose a valid delivery method.')
  }

  return {
    id: randomUUID(),
    savedAt: new Date().toISOString(),
    ...details,
    deliveryMethod: payload.delivery,
  }
}

async function appendShippingDetails(record) {
  const write = writeQueue.then(async () => {
    let records
    try {
      records = JSON.parse(await readFile(storagePath, 'utf8'))
    } catch (error) {
      if (error.code === 'ENOENT') {
        records = []
      } else {
        throw error
      }
    }

    if (!Array.isArray(records)) {
      throw new Error('Shipping details file must contain a JSON array.')
    }

    records.push(record)
    await mkdir(dirname(storagePath), { recursive: true })
    const temporaryPath = `${storagePath}.${process.pid}.tmp`
    await writeFile(temporaryPath, `${JSON.stringify(records, null, 2)}\n`, 'utf8')
    await rename(temporaryPath, storagePath)
  })

  writeQueue = write.catch(() => {})
  await write
}

function sendJson(response, statusCode, body) {
  response.statusCode = statusCode
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.end(JSON.stringify(body))
}

async function handleShippingDetails(request, response) {
  try {
    if (request.method !== 'POST') {
      response.setHeader('allow', 'POST')
      sendJson(response, 405, { error: 'Only POST requests are supported.' })
      return
    }

    if (!request.headers['content-type']?.startsWith('application/json')) {
      sendJson(response, 415, { error: 'Send shipping details as JSON.' })
      return
    }

    const record = validateShippingDetails(await readJsonBody(request))
    await appendShippingDetails(record)
    sendJson(response, 201, { saved: true, id: record.id })
  } catch (error) {
    const statusCode = error.statusCode || 500
    if (statusCode === 500) {
      console.error('Unable to save shipping details JSON file:', error)
    }
    sendJson(response, statusCode, {
      error: statusCode === 500 ? 'Unable to save shipping details. Please try again.' : error.message,
    })
  }
}

export default function shippingDetailsApi() {
  return {
    name: 'shipping-details-json-api',
    configureServer(server) {
      server.middlewares.use('/api/shipping-details', handleShippingDetails)
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/shipping-details', handleShippingDetails)
    },
  }
}
