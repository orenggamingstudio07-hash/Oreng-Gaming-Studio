import express from 'express'
import multer from 'multer'
import {
  createGame,
  deleteGame,
  getGameByGid,
  getGameById,
  getGames,
  getMediaPresignedUrl,
  updateGame,
  uploadGameMedia,
} from '../controllers/gameController.js'
import { validateImageContentType } from '../services/s3MediaStore.js'

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!validateImageContentType(file.mimetype)) {
      cb(new Error('Unsupported image format. Allowed: PNG, JPG, WEBP, GIF, AVIF, SVG, ICO.'))
      return
    }
    cb(null, true)
  },
})

const handleUpload = (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message: err.message || 'File upload failed',
      })
    }
    next()
  })
}

const gameRouter = express.Router()

gameRouter.post('/', createGame)
gameRouter.get('/', getGames)
gameRouter.post('/media/presign', getMediaPresignedUrl)
gameRouter.post('/media/upload', handleUpload, uploadGameMedia)
gameRouter.get('/lookup/:gid', getGameByGid)
gameRouter.get('/:id', getGameById)
gameRouter.put('/:id', updateGame)
gameRouter.delete('/:id', deleteGame)

export default gameRouter
