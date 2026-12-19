import express from 'express'
import {
  createGamesAdmin,
  deleteGamesAdmin,
  getGamesAdminByGame,
  getGamesAdminById,
  getGamesAdminCredentials,
  getGamesAdmins,
  launchGamesAdmin,
  updateGamesAdmin,
} from '../controllers/gamesAdminController.js'
import { requireAdminAuth } from '../middleware/authMiddleware.js'

const gamesAdminRouter = express.Router()

gamesAdminRouter.use(requireAdminAuth)

gamesAdminRouter.post('/', createGamesAdmin)
gamesAdminRouter.get('/', getGamesAdmins)
gamesAdminRouter.get('/by-game/:gameId', getGamesAdminByGame)
gamesAdminRouter.get('/:id/credentials', getGamesAdminCredentials)
gamesAdminRouter.post('/:id/launch', launchGamesAdmin)
gamesAdminRouter.get('/:id', getGamesAdminById)
gamesAdminRouter.put('/:id', updateGamesAdmin)
gamesAdminRouter.delete('/:id', deleteGamesAdmin)

export default gamesAdminRouter
