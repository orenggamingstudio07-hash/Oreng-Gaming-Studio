import 'dotenv/config'
import cors from 'cors'
import express from 'express'
import connectDB from './config/db.js'
import reportRouter from './routes/reportRoute.js'
import adminRouter from './routes/adminRoute.js'
import gameRouter from './routes/gameRoute.js'
import gamesAdminRouter from './routes/gamesAdminRoute.js'
import mfaRouter from './routes/mfaRoute.js'
import operatorRouter from './routes/operatorRoute.js'
import sessionRouter from './routes/sessionRoute.js'

const app = express()

connectDB()

app.use(
  cors({
    origin: (process.env.CORS_ORIGIN || 'http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    credentials: true,
  })
)
app.use(express.json())

app.get('/', (req, res) => {
  res.send('Hello World')
})

app.use('/api/v1/games-admin', gamesAdminRouter)
app.use('/api/v1/games', gameRouter)
app.use('/api/v1/operators', operatorRouter)
app.use('/api/v1/sessions', sessionRouter)
app.use('/api/v1/mfa', mfaRouter)
app.use('/api/v1', reportRouter)
app.use('/api/v1', adminRouter)

const PORT = process.env.PORT || 5001

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`)
})
