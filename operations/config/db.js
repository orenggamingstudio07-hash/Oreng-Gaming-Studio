import mongoose from 'mongoose'

const connectDB = async () => {
  const uri = (process.env.MONGO_URI || process.env.MONGODB_URI || '').trim()

  if (!uri) {
    console.error('MongoDB connection failed: MONGO_URI is not set.')
    process.exit(1)
  }

  try {
    await mongoose.connect(uri)
    console.log('Operations MongoDB connected')
  } catch (error) {
    console.error('MongoDB connection error:', error.message)
    process.exit(1)
  }
}

export default connectDB
