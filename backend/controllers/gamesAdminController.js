import mongoose from 'mongoose'
import Game from '../model/games.js'
import GamesAdmin from '../model/gamesAdmin.js'
import { decryptText, encryptText } from '../utils/encryption.js'

const GAME_POPULATE_FIELDS = 'name code slug thumbnail icon banner category status'

function handleError(res, error, statusCode = 500) {
  const code = error.code === 11000 ? 409 : statusCode
  res.status(code).json({
    success: false,
    message: error.message || 'Server error',
  })
}

function normalizeHttpUrl(rawUrl, fieldName, { required = false } = {}) {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : ''
  if (!trimmed) {
    if (required) {
      throw new Error(`${fieldName} is required`)
    }
    return ''
  }

  let parsed
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error(`${fieldName} must be a valid URL starting with http:// or https://`)
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${fieldName} must use http:// or https:// protocol`)
  }

  return parsed.toString()
}

function safeDecrypt(encryptedValue) {
  if (!encryptedValue) return ''
  try {
    return decryptText(encryptedValue)
  } catch {
    return ''
  }
}

function formatGamesAdmin(doc, { includeCredentials = false } = {}) {
  const formatted = {
    _id: doc._id,
    game: doc.game || null,
    title: doc.title,
    gameCode: doc.gameCode || (doc.game && doc.game.code) || '',
    adminUrl: doc.adminUrl,
    loginUrl: doc.loginUrl || '',
    username: doc.username || '',
    email: doc.email || '',
    hasPassword: Boolean(doc.passwordEncrypted),
    hasApiKey: Boolean(doc.apiKeyEncrypted),
    environment: doc.environment,
    status: doc.status,
    embedMode: doc.embedMode,
    notes: doc.notes || '',
    lastAccessedAt: doc.lastAccessedAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  }

  if (includeCredentials) {
    formatted.credentials = {
      username: doc.username || '',
      email: doc.email || '',
      password: safeDecrypt(doc.passwordEncrypted),
      apiKey: safeDecrypt(doc.apiKeyEncrypted),
    }
  }

  return formatted
}

async function resolveGameLink(rawGameId) {
  if (rawGameId === undefined || rawGameId === null || rawGameId === '') {
    return null
  }

  const trimmedId = String(rawGameId).trim()
  if (!mongoose.Types.ObjectId.isValid(trimmedId)) {
    throw new Error('Invalid game ID')
  }

  const game = await Game.findById(trimmedId).select(GAME_POPULATE_FIELDS)
  if (!game) {
    const err = new Error('Linked game not found')
    err.statusCode = 404
    throw err
  }

  return game
}

export const createGamesAdmin = async (req, res) => {
  try {
    const {
      game,
      gameId,
      title,
      gameCode,
      adminUrl,
      loginUrl,
      username,
      email,
      password,
      apiKey,
      environment,
      status,
      embedMode,
      notes,
    } = req.body || {}

    const linkedGame = await resolveGameLink(game ?? gameId)
    const normalizedAdminUrl = normalizeHttpUrl(adminUrl, 'adminUrl', { required: true })
    const normalizedLoginUrl = normalizeHttpUrl(loginUrl, 'loginUrl', { required: false })

    const resolvedTitle =
      typeof title === 'string' && title.trim()
        ? title.trim()
        : linkedGame
          ? `${linkedGame.name} Admin`
          : ''

    if (!resolvedTitle) {
      return res.status(400).json({
        success: false,
        message: 'Title is required when not linked to a game',
      })
    }

    const resolvedCode =
      typeof gameCode === 'string' && gameCode.trim()
        ? gameCode.trim().toUpperCase()
        : linkedGame?.code || ''

    const payload = {
      game: linkedGame ? linkedGame._id : null,
      title: resolvedTitle,
      gameCode: resolvedCode,
      adminUrl: normalizedAdminUrl,
      loginUrl: normalizedLoginUrl,
      username: typeof username === 'string' ? username.trim() : '',
      email: typeof email === 'string' ? email.trim().toLowerCase() : '',
      passwordEncrypted:
        typeof password === 'string' && password.length > 0 ? encryptText(password) : null,
      apiKeyEncrypted:
        typeof apiKey === 'string' && apiKey.length > 0 ? encryptText(apiKey) : null,
      environment: environment || 'PRODUCTION',
      status: status || 'ACTIVE',
      embedMode: embedMode || 'IFRAME',
      notes: typeof notes === 'string' ? notes.trim() : '',
    }

    const created = await GamesAdmin.create(payload)
    const populated = await GamesAdmin.findById(created._id)
      .select('+passwordEncrypted +apiKeyEncrypted')
      .populate('game', GAME_POPULATE_FIELDS)

    return res.status(201).json({
      success: true,
      message: 'Game admin panel created successfully',
      gamesAdmin: formatGamesAdmin(populated),
    })
  } catch (error) {
    return handleError(res, error, error.statusCode || 400)
  }
}

export const getGamesAdmins = async (req, res) => {
  try {
    const filter = {}

    if (req.query.status) {
      filter.status = String(req.query.status).toUpperCase()
    }
    if (req.query.environment) {
      filter.environment = String(req.query.environment).toUpperCase()
    }

    const gameFilter = req.query.game || req.query.gameId
    if (gameFilter) {
      if (!mongoose.Types.ObjectId.isValid(String(gameFilter))) {
        return res.status(400).json({
          success: false,
          message: 'Invalid game filter ID',
        })
      }
      filter.game = gameFilter
    }

    if (req.query.gameCode) {
      filter.gameCode = String(req.query.gameCode).trim().toUpperCase()
    }

    const search = typeof req.query.search === 'string' ? req.query.search.trim() : ''
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const regex = new RegExp(escaped, 'i')
      const matchingGames = await Game.find({
        $or: [{ name: regex }, { code: regex }, { slug: regex }],
      }).select('_id')

      filter.$or = [
        { title: regex },
        { gameCode: regex },
        { adminUrl: regex },
        { username: regex },
        { email: regex },
        { notes: regex },
      ]

      if (matchingGames.length > 0) {
        filter.$or.push({ game: { $in: matchingGames.map((g) => g._id) } })
      }
    }

    const docs = await GamesAdmin.find(filter)
      .select('+passwordEncrypted +apiKeyEncrypted')
      .populate('game', GAME_POPULATE_FIELDS)
      .sort({ updatedAt: -1, createdAt: -1 })

    return res.status(200).json({
      success: true,
      count: docs.length,
      gamesAdmins: docs.map((doc) => formatGamesAdmin(doc)),
    })
  } catch (error) {
    return handleError(res, error)
  }
}

export const getGamesAdminById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({
        success: false,
        message: 'Game admin configuration not found',
      })
    }

    const doc = await GamesAdmin.findById(req.params.id)
      .select('+passwordEncrypted +apiKeyEncrypted')
      .populate('game', GAME_POPULATE_FIELDS)

    if (!doc) {
      return res.status(404).json({
        success: false,
        message: 'Game admin configuration not found',
      })
    }

    const includeCredentials = req.query.includeCredentials === 'true'
    return res.status(200).json({
      success: true,
      gamesAdmin: formatGamesAdmin(doc, { includeCredentials }),
    })
  } catch (error) {
    return handleError(res, error, 400)
  }
}

export const getGamesAdminByGame = async (req, res) => {
  try {
    const identifier = String(req.params.gameId || '').trim()
    if (!identifier) {
      return res.status(400).json({
        success: false,
        message: 'Game ID or code is required',
      })
    }

    const conditions = [{ gameCode: identifier.toUpperCase() }]
    if (mongoose.Types.ObjectId.isValid(identifier)) {
      conditions.unshift({ game: identifier })
    }

    const docs = await GamesAdmin.find({ $or: conditions })
      .select('+passwordEncrypted +apiKeyEncrypted')
      .populate('game', GAME_POPULATE_FIELDS)
      .sort({ status: 1, updatedAt: -1 })

    return res.status(200).json({
      success: true,
      count: docs.length,
      gamesAdmins: docs.map((doc) => formatGamesAdmin(doc)),
    })
  } catch (error) {
    return handleError(res, error, 400)
  }
}

export const getGamesAdminCredentials = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({
        success: false,
        message: 'Game admin configuration not found',
      })
    }

    const doc = await GamesAdmin.findById(req.params.id)
      .select('+passwordEncrypted +apiKeyEncrypted')
      .populate('game', GAME_POPULATE_FIELDS)

    if (!doc) {
      return res.status(404).json({
        success: false,
        message: 'Game admin configuration not found',
      })
    }

    const formatted = formatGamesAdmin(doc, { includeCredentials: true })

    return res.status(200).json({
      success: true,
      gamesAdmin: formatted,
      credentials: formatted.credentials,
    })
  } catch (error) {
    return handleError(res, error, 400)
  }
}

export const launchGamesAdmin = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({
        success: false,
        message: 'Game admin configuration not found',
      })
    }

    const doc = await GamesAdmin.findByIdAndUpdate(
      req.params.id,
      { $set: { lastAccessedAt: new Date() } },
      { new: true }
    )
      .select('+passwordEncrypted +apiKeyEncrypted')
      .populate('game', GAME_POPULATE_FIELDS)

    if (!doc) {
      return res.status(404).json({
        success: false,
        message: 'Game admin configuration not found',
      })
    }

    if (doc.status !== 'ACTIVE') {
      return res.status(403).json({
        success: false,
        message: 'This game admin panel is currently marked inactive',
      })
    }

    const formatted = formatGamesAdmin(doc, { includeCredentials: true })

    return res.status(200).json({
      success: true,
      launchUrl: formatted.adminUrl,
      loginUrl: formatted.loginUrl,
      embedMode: formatted.embedMode,
      credentials: formatted.credentials,
      gamesAdmin: formatted,
    })
  } catch (error) {
    return handleError(res, error, 400)
  }
}

export const updateGamesAdmin = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({
        success: false,
        message: 'Game admin configuration not found',
      })
    }

    const existing = await GamesAdmin.findById(req.params.id).select(
      '+passwordEncrypted +apiKeyEncrypted'
    )

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: 'Game admin configuration not found',
      })
    }

    const {
      game,
      gameId,
      title,
      gameCode,
      adminUrl,
      loginUrl,
      username,
      email,
      password,
      clearPassword,
      apiKey,
      clearApiKey,
      environment,
      status,
      embedMode,
      notes,
    } = req.body || {}

    if (game !== undefined || gameId !== undefined) {
      const linkedGame = await resolveGameLink(game !== undefined ? game : gameId)
      existing.game = linkedGame ? linkedGame._id : null
      if (linkedGame && gameCode === undefined && !existing.gameCode) {
        existing.gameCode = linkedGame.code || ''
      }
      if (linkedGame && title === undefined && !existing.title) {
        existing.title = `${linkedGame.name} Admin`
      }
    }

    if (title !== undefined) {
      const trimmedTitle = String(title || '').trim()
      if (!trimmedTitle) {
        return res.status(400).json({
          success: false,
          message: 'Title cannot be empty',
        })
      }
      existing.title = trimmedTitle
    }

    if (gameCode !== undefined) {
      existing.gameCode = String(gameCode || '').trim().toUpperCase()
    }

    if (adminUrl !== undefined) {
      existing.adminUrl = normalizeHttpUrl(adminUrl, 'adminUrl', { required: true })
    }

    if (loginUrl !== undefined) {
      existing.loginUrl = normalizeHttpUrl(loginUrl, 'loginUrl', { required: false })
    }

    if (username !== undefined) {
      existing.username = String(username || '').trim()
    }

    if (email !== undefined) {
      existing.email = String(email || '').trim().toLowerCase()
    }

    if (clearPassword === true) {
      existing.passwordEncrypted = null
    } else if (typeof password === 'string' && password.length > 0) {
      existing.passwordEncrypted = encryptText(password)
    }

    if (clearApiKey === true) {
      existing.apiKeyEncrypted = null
    } else if (typeof apiKey === 'string' && apiKey.length > 0) {
      existing.apiKeyEncrypted = encryptText(apiKey)
    }

    if (environment !== undefined) existing.environment = environment
    if (status !== undefined) existing.status = status
    if (embedMode !== undefined) existing.embedMode = embedMode
    if (notes !== undefined) existing.notes = String(notes || '').trim()

    await existing.save()

    const updated = await GamesAdmin.findById(existing._id)
      .select('+passwordEncrypted +apiKeyEncrypted')
      .populate('game', GAME_POPULATE_FIELDS)

    return res.status(200).json({
      success: true,
      message: 'Game admin panel updated successfully',
      gamesAdmin: formatGamesAdmin(updated),
    })
  } catch (error) {
    return handleError(res, error, error.statusCode || 400)
  }
}

export const deleteGamesAdmin = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({
        success: false,
        message: 'Game admin configuration not found',
      })
    }

    const deleted = await GamesAdmin.findByIdAndDelete(req.params.id)
    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: 'Game admin configuration not found',
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Game admin panel deleted successfully',
    })
  } catch (error) {
    return handleError(res, error, 400)
  }
}
