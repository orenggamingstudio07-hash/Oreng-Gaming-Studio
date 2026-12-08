import mongoose from 'mongoose'
import Game from '../model/games.js'
import {
  createGameMediaUploadUrl,
  uploadGameMediaBuffer,
} from '../services/s3MediaStore.js'

const handleError = (res, error, statusCode = 500) => {
  const code = error.code === 11000 ? 409 : statusCode
  res.status(code).json({
    success: false,
    message: error.message,
  })
}

export const createGame = async (req, res) => {
  try {
    const game = await Game.create(req.body)
    res.status(201).json({
      success: true,
      message: 'Game created successfully',
      game,
    })
  } catch (error) {
    handleError(res, error, 400)
  }
}

export const getGames = async (req, res) => {
  try {
    const filter = {}
    if (req.query.status) filter.status = req.query.status
    if (req.query.category) filter.category = req.query.category
    if (req.query.isFeatured === 'true') filter.isFeatured = true
    if (req.query.isFeatured === 'false') filter.isFeatured = false

    const search = typeof req.query.search === 'string' ? req.query.search.trim() : ''
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const regex = new RegExp(escaped, 'i')
      filter.$or = [
        { name: regex },
        { code: regex },
        { slug: regex },
        { category: regex },
        { tags: regex },
      ]
    }

    const games = await Game.find(filter).sort({ sortOrder: 1, createdAt: -1 })
    res.status(200).json({
      success: true,
      count: games.length,
      games,
    })
  } catch (error) {
    handleError(res, error)
  }
}

export const getGameById = async (req, res) => {
  try {
    const game = await Game.findById(req.params.id)
    if (!game) {
      return res.status(404).json({
        success: false,
        message: 'Game not found',
      })
    }

    res.status(200).json({
      success: true,
      game,
    })
  } catch (error) {
    handleError(res, error, 400)
  }
}

export const getGameByGid = async (req, res) => {
  try {
    const gid = req.params.gid?.trim()
    if (!gid) {
      return res.status(400).json({
        success: false,
        message: 'Game ID is required',
      })
    }

    const conditions = [
      { code: gid.toUpperCase() },
      { slug: gid.toLowerCase() },
      { 'metadata.gid': gid },
    ]
    if (/^\d+$/.test(gid)) {
      conditions.push({ 'metadata.gid': Number(gid) })
    }
    if (mongoose.Types.ObjectId.isValid(gid)) {
      conditions.unshift({ _id: gid })
    }

    const game = await Game.findOne({ $or: conditions })
    if (!game) {
      return res.status(404).json({
        success: false,
        message: 'Game not found',
      })
    }

    res.status(200).json({
      success: true,
      game,
    })
  } catch (error) {
    handleError(res, error, 400)
  }
}

export const updateGame = async (req, res) => {
  try {
    const game = await Game.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    })

    if (!game) {
      return res.status(404).json({
        success: false,
        message: 'Game not found',
      })
    }

    res.status(200).json({
      success: true,
      message: 'Game updated successfully',
      game,
    })
  } catch (error) {
    handleError(res, error, 400)
  }
}

export const getMediaPresignedUrl = async (req, res) => {
  try {
    const { filename, contentType, mediaType, gameSlug } = req.body || {}
    if (!filename || !contentType) {
      return res.status(400).json({
        success: false,
        message: 'filename and contentType are required',
      })
    }

    const result = await createGameMediaUploadUrl({
      filename,
      contentType,
      mediaType,
      gameSlug,
    })

    res.status(200).json({
      success: true,
      ...result,
    })
  } catch (error) {
    handleError(res, error, 400)
  }
}

export const uploadGameMedia = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Image file is required',
      })
    }

    const { mediaType, gameSlug } = req.body || {}
    const result = await uploadGameMediaBuffer({
      buffer: req.file.buffer,
      filename: req.file.originalname,
      contentType: req.file.mimetype,
      mediaType,
      gameSlug,
    })

    res.status(200).json({
      success: true,
      ...result,
    })
  } catch (error) {
    handleError(res, error, 400)
  }
}

export const deleteGame = async (req, res) => {
  try {
    const game = await Game.findByIdAndDelete(req.params.id)
    if (!game) {
      return res.status(404).json({
        success: false,
        message: 'Game not found',
      })
    }

    res.status(200).json({
      success: true,
      message: 'Game deleted successfully',
    })
  } catch (error) {
    handleError(res, error, 400)
  }
}
