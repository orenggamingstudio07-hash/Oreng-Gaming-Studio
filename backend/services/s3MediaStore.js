import crypto from 'crypto'
import path from 'path'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

const ALLOWED_MEDIA_TYPES = new Set(['thumbnail', 'banner', 'icon'])

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/svg+xml': 'svg',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
}

let cachedClient = null
let cachedConfigKey = ''

const getS3Config = () => {
  const region = (process.env.AWS_REGION || '').trim()
  const accessKeyId = (process.env.AWS_ACCESS_KEY_ID || '').trim()
  const secretAccessKey = (process.env.AWS_SECRET_ACCESS_KEY || '').trim()
  const bucket = (process.env.AWS_BUCKET_NAME || '').trim()
  const cloudfrontUrl = (process.env.AWS_CLOUDFRONT_URL || '')
    .trim()
    .replace(/\/+$/, '')

  if (!region || !accessKeyId || !secretAccessKey || !bucket) {
    throw new Error(
      'AWS S3 is not configured. Check AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and AWS_BUCKET_NAME in backend/.env.'
    )
  }

  return { region, accessKeyId, secretAccessKey, bucket, cloudfrontUrl }
}

const getS3Client = () => {
  const { region, accessKeyId, secretAccessKey } = getS3Config()
  const configKey = `${region}:${accessKeyId}`

  if (!cachedClient || cachedConfigKey !== configKey) {
    cachedClient = new S3Client({
      region,
      credentials: { accessKeyId, secretAccessKey },
    })
    cachedConfigKey = configKey
  }

  return cachedClient
}

const normalizeMediaType = (mediaType) => {
  const normalized = String(mediaType || 'thumbnail')
    .trim()
    .toLowerCase()
  return ALLOWED_MEDIA_TYPES.has(normalized) ? normalized : 'thumbnail'
}

const resolveExtension = (filename, contentType) => {
  const mapped = MIME_TO_EXT[String(contentType || '').toLowerCase()]
  if (mapped) return mapped

  const ext = path
    .extname(String(filename || ''))
    .replace(/^\./, '')
    .toLowerCase()
  return ext || 'bin'
}

const sanitizeSegment = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)

const buildObjectKey = ({ filename, contentType, mediaType, gameSlug }) => {
  const folder = normalizeMediaType(mediaType)
  const ext = resolveExtension(filename, contentType)
  const baseName = sanitizeSegment(
    path.basename(String(filename || 'asset'), path.extname(String(filename || '')))
  )
  const slugPrefix = sanitizeSegment(gameSlug)
  const uniqueId = crypto.randomBytes(6).toString('hex')
  const namePart = [slugPrefix, baseName || 'media', Date.now(), uniqueId]
    .filter(Boolean)
    .join('-')

  return `games/${folder}/${namePart}.${ext}`
}

const buildCdnUrl = (key) => {
  const { region, bucket, cloudfrontUrl } = getS3Config()
  if (cloudfrontUrl) {
    return `${cloudfrontUrl}/${key}`
  }
  return `https://${bucket}.s3.${region}.amazonaws.com/${key}`
}

export const validateImageContentType = (contentType) => {
  const normalized = String(contentType || '')
    .split(';')[0]
    .trim()
    .toLowerCase()
  return Object.prototype.hasOwnProperty.call(MIME_TO_EXT, normalized)
    ? normalized
    : null
}

export const createGameMediaUploadUrl = async ({
  filename,
  contentType,
  mediaType = 'thumbnail',
  gameSlug = '',
}) => {
  const validType = validateImageContentType(contentType)
  if (!validType) {
    throw new Error(
      'Unsupported image format. Allowed formats: PNG, JPG, WEBP, GIF, AVIF, SVG, ICO.'
    )
  }

  const { bucket } = getS3Config()
  const key = buildObjectKey({
    filename,
    contentType: validType,
    mediaType,
    gameSlug,
  })

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: validType,
    CacheControl: 'public, max-age=31536000, immutable',
  })

  const uploadUrl = await getSignedUrl(getS3Client(), command, {
    expiresIn: 300,
  })

  return {
    uploadUrl,
    key,
    cdnUrl: buildCdnUrl(key),
    contentType: validType,
  }
}

export const uploadGameMediaBuffer = async ({
  buffer,
  filename,
  contentType,
  mediaType = 'thumbnail',
  gameSlug = '',
}) => {
  const validType = validateImageContentType(contentType)
  if (!validType) {
    throw new Error(
      'Unsupported image format. Allowed formats: PNG, JPG, WEBP, GIF, AVIF, SVG, ICO.'
    )
  }

  const { bucket } = getS3Config()
  const key = buildObjectKey({
    filename,
    contentType: validType,
    mediaType,
    gameSlug,
  })

  await getS3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: validType,
      CacheControl: 'public, max-age=31536000, immutable',
    })
  )

  return {
    key,
    cdnUrl: buildCdnUrl(key),
    contentType: validType,
  }
}
