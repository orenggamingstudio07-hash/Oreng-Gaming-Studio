import 'dotenv/config'
import express from 'express'
import connectDB from './config/db.js'
import adminSessionRouter from './routes/adminSessionRoute.js'
import sessionRouter from './routes/sessionRoute.js'
import walletRouter from './routes/walletRoute.js'
import { startStatsMaintenance } from './services/statsSync.js'

const app = express()

app.set('trust proxy', true)

connectDB().then(() => {
  startStatsMaintenance()
})

app.use(express.json())

app.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    service: 'operations',
    status: 'ok',
  })
})

app.use('/api/v1/admin/sessions', adminSessionRouter)
app.use('/api/v1/wallet', walletRouter)
app.use('/', sessionRouter)

app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      status: false,
      message: 'ERR-0000: Generic error.',
    })
  }
  console.error('Unhandled error:', err)
  return res.status(500).json({
    status: false,
    message: 'ERR-0000: Generic error.',
  })
})

const PORT = process.env.PORT || 3000

app.listen(PORT, () => {
  console.log(`Operations service running on port ${PORT}`)
})
