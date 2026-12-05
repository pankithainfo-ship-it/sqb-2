import { randomUUID } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { requireAdmin } from './adminApi.js'

const storagePath = fileURLToPath(new URL('../public/products.json', import.meta.url))
const maxRequestBytes = 32 * 1024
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
      throw requestError(413, 'Product request is too large.')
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

function text(value, field, limit, required = true) {
  if (typeof value !== 'string') throw requestError(400, `${field} must be text.`)
  const normalized = value.trim()
  if (normalized.length > limit || (required && !normalized)) {
    throw requestError(400, `${field} is required or too long.`)
  }
  return normalized
}

function validateProduct(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw requestError(400, 'Product details are required.')
  }
  if (typeof payload.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(payload.id)) {
    throw requestError(400, 'Product ID must contain lowercase letters, numbers, and hyphens.')
  }

  const price = Number(payload.price)
  if (!Number.isFinite(price) || price <= 0 || price > 100000) {
    throw requestError(400, 'Price must be greater than 0 and no more than 100000.')
  }

  if (!Array.isArray(payload.images) || payload.images.length < 1 || payload.images.length > 10) {
    throw requestError(400, 'Add between 1 and 10 product image paths or URLs.')
  }
  const images = payload.images.map((image) => {
    const value = text(image, 'Image path or URL', 500)
    if (value.startsWith('/') && !value.startsWith('//')) return value
    let url
    try {
      url = new URL(value)
    } catch {
      throw requestError(400, 'Product images must use a root-relative path or an HTTP(S) URL.')
    }
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw requestError(400, 'Product images must use a root-relative path or an HTTP(S) URL.')
    }
    return value
  })

  if (!Array.isArray(payload.colors) || payload.colors.length < 1 || payload.colors.length > 20) {
    throw requestError(400, 'Add between 1 and 20 product colors.')
  }
  const colors = payload.colors.map((color) => {
    if (!color || typeof color !== 'object' || Array.isArray(color)) {
      throw requestError(400, 'Each product color needs a name and a hex value.')
    }
    const name = text(color.name, 'Color name', 80)
    const hex = text(color.hex, 'Color hex value', 7)
    if (!/^#[0-9a-fA-F]{6}$/.test(hex)) {
      throw requestError(400, 'Color values must be six-digit hex colors, such as #4e0425.')
    }
    return { name, hex }
  })

  if (!Array.isArray(payload.sizes) || payload.sizes.length < 1 || payload.sizes.length > 30) {
    throw requestError(400, 'Add between 1 and 30 product sizes.')
  }
  const sizes = payload.sizes.map((size) => text(size, 'Product size', 30))

  if (!Array.isArray(payload.specifications) || payload.specifications.length > 20) {
    throw requestError(400, 'Add no more than 20 product specifications.')
  }
  const specifications = payload.specifications.map((specification) => {
    if (!specification || typeof specification !== 'object' || Array.isArray(specification)) {
      throw requestError(400, 'Each specification needs a label and a value.')
    }
    return {
      label: text(specification.label, 'Specification label', 80),
      value: text(specification.value, 'Specification value', 240),
    }
  })

  if (typeof payload.isNew !== 'boolean') {
    throw requestError(400, 'Choose whether this is a new arrival.')
  }

  return {
    id: payload.id,
    sku: text(payload.sku, 'SKU', 60),
    name: text(payload.name, 'Product name', 160),
    price,
    category: text(payload.category, 'Category', 100),
    material: text(payload.material, 'Material', 160),
    description: text(payload.description, 'Description', 2000),
    images,
    colors,
    sizes,
    badge: text(payload.badge ?? '', 'Badge', 60, false) || null,
    isNew: payload.isNew,
    specifications,
  }
}

async function readProducts() {
  const productData = JSON.parse(await readFile(storagePath, 'utf8'))
  if (!productData || typeof productData !== 'object' || Array.isArray(productData) ||
    !Array.isArray(productData.products)) {
    throw new Error('Products file must contain an object with a products array.')
  }
  return productData
}

function sendJson(response, statusCode, body) {
  response.statusCode = statusCode
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.end(JSON.stringify(body))
}

async function handleProducts(request, response) {
  try {
    if (request.method !== 'POST') {
      response.setHeader('allow', 'POST')
      sendJson(response, 405, { error: 'Only POST requests are supported.' })
      return
    }

    requireAdmin(request)
    if (!request.headers['content-type']?.startsWith('application/json')) {
      throw requestError(415, 'Send product details as JSON.')
    }
    const product = validateProduct(await readJsonBody(request))
    const write = writeQueue.then(async () => {
      const productData = await readProducts()
      if (productData.products.some((existing) =>
        existing.id === product.id ||
        (typeof existing.sku === 'string' && existing.sku.toLowerCase() === product.sku.toLowerCase()))) {
        throw requestError(409, 'A product with this ID or SKU already exists.')
      }

      productData.products.push(product)
      const temporaryPath = `${storagePath}.${process.pid}.${randomUUID()}.tmp`
      await writeFile(temporaryPath, `${JSON.stringify(productData, null, 2)}\n`, 'utf8')
      await rename(temporaryPath, storagePath)
    })
    writeQueue = write.catch(() => {})
    await write
    sendJson(response, 201, { saved: true, product })
  } catch (error) {
    const statusCode = error.statusCode || 500
    if (statusCode === 500) console.error('Unable to save product to products.json:', error)
    sendJson(response, statusCode, {
      error: statusCode === 500 ? 'Unable to save this product. Please try again.' : error.message,
    })
  }
}

export default function productsApi() {
  return {
    name: 'products-json-api',
    configureServer(server) {
      server.middlewares.use('/api/products', handleProducts)
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/products', handleProducts)
    },
  }
}
