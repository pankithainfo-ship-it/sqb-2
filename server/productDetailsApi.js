import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getAuthenticatedAccount } from './accountApi.js'
import { requireAdmin } from './adminApi.js'

const storagePath = fileURLToPath(new URL('../data/product-details.json', import.meta.url))
const maxRequestBytes = 64 * 1024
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
      throw requestError(413, 'Product details request is too large.')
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

async function readProductDetails() {
  try {
    const records = JSON.parse(await readFile(storagePath, 'utf8'))
    if (!records || typeof records !== 'object' || Array.isArray(records)) {
      throw new Error('Product details file must contain a JSON object.')
    }
    return records
  } catch (error) {
    if (error.code === 'ENOENT') return {}
    throw error
  }
}

function text(value, field, limit) {
  if (typeof value !== 'string') throw requestError(400, `${field} must be text.`)
  const normalized = value.trim()
  if (normalized.length > limit) throw requestError(400, `${field} is too long.`)
  return normalized
}

function count(value, field, maximum = 100000000) {
  if (value === '' || value === null || value === undefined) return 0
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > maximum) {
    throw requestError(400, `${field} must be a valid non-negative whole number.`)
  }
  return parsed
}

function rating(value, field) {
  if (value === '' || value === null || value === undefined) return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 5) {
    throw requestError(400, `${field} must be between 0 and 5.`)
  }
  return parsed
}

function validateProductDetails(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw requestError(400, 'Product details are required.')
  }
  if (typeof payload.productId !== 'string' || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(payload.productId)) {
    throw requestError(400, 'A valid product ID is required.')
  }

  const highlights = {}
  for (const field of ['color', 'fabric', 'type', 'length']) {
    highlights[field] = text(payload.highlights?.[field], `Highlight ${field}`, 120)
  }

  const additionalDetails = {}
  const additionalFields = {
    neckCollar: 'Neck / Collar',
    sleeveLength: 'Sleeve length',
    sleeveStyling: 'Sleeve styling',
    printOrPatternType: 'Print or pattern type',
    pattern: 'Pattern',
    surfaceStyling: 'Surface styling',
    netQuantity: 'Net quantity',
    genericName: 'Generic name',
    countryOfOrigin: 'Country of origin',
  }
  for (const [field, label] of Object.entries(additionalFields)) {
    additionalDetails[field] = text(payload.additionalDetails?.[field], label, 160)
  }

  const seller = {
    name: text(payload.seller?.name, 'Seller name', 120),
    rating: rating(payload.seller?.rating, 'Seller rating'),
    ratingsCount: count(payload.seller?.ratingsCount, 'Seller ratings count'),
  }

  const summary = payload.ratingSummary
  const ratingSummary = {
    rating: rating(summary?.rating, 'Product rating'),
    ratingsCount: count(summary?.ratingsCount, 'Product ratings count'),
    reviewsCount: count(summary?.reviewsCount, 'Product reviews count'),
    breakdown: {},
  }
  for (const field of ['excellent', 'veryGood', 'good', 'average', 'poor']) {
    ratingSummary.breakdown[field] = count(summary?.breakdown?.[field], `${field} rating count`)
  }

  if (!Array.isArray(payload.reviews) || payload.reviews.length > 50) {
    throw requestError(400, 'Product reviews must be a list of no more than 50 entries.')
  }
  const reviews = payload.reviews.map((review) => {
    if (!review || typeof review !== 'object' || Array.isArray(review)) {
      throw requestError(400, 'Each product review must be an object.')
    }
    if (!Array.isArray(review.photos) || review.photos.length > 5) {
      throw requestError(400, 'Each review can include up to five photo URLs.')
    }
    return {
      reviewer: text(review.reviewer, 'Reviewer name', 120),
      rating: rating(review.rating, 'Review rating'),
      postedOn: text(review.postedOn, 'Review date', 40),
      text: text(review.text, 'Review text', 2000),
      helpfulCount: count(review.helpfulCount, 'Helpful count'),
      photos: review.photos.map((photo) => text(photo, 'Review photo URL', 500)),
    }
  })

  if (!Array.isArray(payload.benefits) || payload.benefits.length > 10) {
    throw requestError(400, 'Enter no more than 10 product benefits.')
  }
  const benefits = payload.benefits.map((benefit) => text(benefit, 'Product benefit', 80))

  return {
    productId: payload.productId,
    updatedAt: new Date().toISOString(),
    highlights,
    additionalDetails,
    seller,
    ratingSummary,
    reviews,
    benefits,
  }
}

function sendJson(response, statusCode, body) {
  response.statusCode = statusCode
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.end(JSON.stringify(body))
}

async function handleProductDetails(request, response) {
  try {
    if (request.method === 'GET') {
      const productId = new URL(request.url, 'http://localhost').searchParams.get('productId')
      if (!productId || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(productId)) {
        throw requestError(400, 'A valid product ID is required.')
      }
      const records = await readProductDetails()
      sendJson(response, 200, { details: records[productId] || null })
      return
    }

    if (request.method === 'POST') {
      requireAdmin(request)
      if (!request.headers['content-type']?.startsWith('application/json')) {
        sendJson(response, 415, { error: 'Send product details as JSON.' })
        return
      }
      const record = validateProductDetails(await readJsonBody(request))
      const write = writeQueue.then(async () => {
        const records = await readProductDetails()
        records[record.productId] = record
        await mkdir(dirname(storagePath), { recursive: true })
        const temporaryPath = `${storagePath}.${process.pid}.tmp`
        await writeFile(temporaryPath, `${JSON.stringify(records, null, 2)}\n`, 'utf8')
        await rename(temporaryPath, storagePath)
      })
      writeQueue = write.catch(() => {})
      await write
      sendJson(response, 200, { saved: true, details: record })
      return
    }

    response.setHeader('allow', 'GET, POST')
    sendJson(response, 405, { error: 'This product details request method is not supported.' })
  } catch (error) {
    const statusCode = error.statusCode || 500
    if (statusCode === 500) console.error('Unable to process product details request:', error)
    sendJson(response, statusCode, {
      error: statusCode === 500 ? 'Unable to save product details. Please try again.' : error.message,
    })
  }
}

function validateCustomerReview(payload, profile) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw requestError(400, 'Review details are required.')
  }
  if (typeof payload.productId !== 'string' || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(payload.productId)) {
    throw requestError(400, 'A valid product ID is required.')
  }
  const ratingValue = Number(payload.rating)
  if (!Number.isInteger(ratingValue) || ratingValue < 1 || ratingValue > 5) {
    throw requestError(400, 'Choose a rating from 1 to 5 stars.')
  }
  const reviewText = text(payload.text, 'Review', 2000)
  if (reviewText.length < 5) throw requestError(400, 'Review must contain at least 5 characters.')
  if (!Array.isArray(payload.photos) || payload.photos.length > 5) {
    throw requestError(400, 'Add no more than five review photo URLs.')
  }
  const photos = payload.photos.map((photo) => {
    const url = text(photo, 'Review photo URL', 500)
    let parsed
    try {
      parsed = new URL(url)
    } catch {
      throw requestError(400, 'Review photo URLs must be valid HTTP or HTTPS links.')
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw requestError(400, 'Review photo URLs must be valid HTTP or HTTPS links.')
    }
    return url
  })

  return {
    productId: payload.productId,
    review: {
      id: randomUUID(),
      reviewer: `${profile.firstName} ${profile.lastName}`.trim(),
      rating: ratingValue,
      postedOn: new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(new Date()),
      text: reviewText,
      helpfulCount: 0,
      photos,
    },
  }
}

async function handleCustomerReview(request, response) {
  try {
    if (request.method !== 'POST') {
      response.setHeader('allow', 'POST')
      sendJson(response, 405, { error: 'Only POST requests are supported.' })
      return
    }
    if (!request.headers['content-type']?.startsWith('application/json')) {
      throw requestError(415, 'Send review details as JSON.')
    }

    const { profile } = await getAuthenticatedAccount(request)
    const { productId, review } = validateCustomerReview(await readJsonBody(request), profile)
    const write = writeQueue.then(async () => {
      const records = await readProductDetails()
      const existing = records[productId] || {}
      const previousSummary = existing.ratingSummary || {}
      const previousCount = Number(previousSummary.ratingsCount) || 0
      if ((existing.reviews || []).length >= 50) {
        throw requestError(409, 'This product has reached its review limit.')
      }

      const breakdown = {
        excellent: 0,
        veryGood: 0,
        good: 0,
        average: 0,
        poor: 0,
        ...previousSummary.breakdown,
      }
      const ratingBucket = {
        5: 'excellent',
        4: 'veryGood',
        3: 'good',
        2: 'average',
        1: 'poor',
      }[review.rating]
      breakdown[ratingBucket] = (Number(breakdown[ratingBucket]) || 0) + 1
      const hasPreviousRating = previousCount > 0 &&
        previousSummary.rating !== null &&
        previousSummary.rating !== undefined &&
        Number.isFinite(Number(previousSummary.rating))
      const average = hasPreviousRating
        ? ((Number(previousSummary.rating) * previousCount) + review.rating) / (previousCount + 1)
        : review.rating
      const ratingSummary = {
        ...previousSummary,
        rating: Number(average.toFixed(1)),
        ratingsCount: previousCount + 1,
        reviewsCount: (Number(previousSummary.reviewsCount) || 0) + 1,
        breakdown,
      }

      records[productId] = {
        ...existing,
        productId,
        updatedAt: new Date().toISOString(),
        ratingSummary,
        reviews: [...(existing.reviews || []), review],
      }
      await mkdir(dirname(storagePath), { recursive: true })
      const temporaryPath = `${storagePath}.${process.pid}.tmp`
      await writeFile(temporaryPath, `${JSON.stringify(records, null, 2)}\n`, 'utf8')
      await rename(temporaryPath, storagePath)
      return records[productId]
    })
    writeQueue = write.catch(() => {})
    const details = await write
    sendJson(response, 201, { saved: true, details })
  } catch (error) {
    const statusCode = error.statusCode || 500
    if (statusCode === 500) console.error('Unable to save product review:', error)
    sendJson(response, statusCode, {
      error: statusCode === 500 ? 'Unable to save your review. Please try again.' : error.message,
    })
  }
}

export default function productDetailsApi() {
  return {
    name: 'product-details-json-api',
    configureServer(server) {
      server.middlewares.use('/api/product-details', handleProductDetails)
      server.middlewares.use('/api/product-reviews', handleCustomerReview)
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/product-details', handleProductDetails)
      server.middlewares.use('/api/product-reviews', handleCustomerReview)
    },
  }
}
