import mongoose from 'mongoose'

function isValidHttpUrl(value) {
  if (!value) return false
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

const gamesAdminSchema = new mongoose.Schema(
  {
    game: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Game',
      default: null,
    },

    title: {
      type: String,
      required: true,
      trim: true,
    },

    gameCode: {
      type: String,
      default: '',
      uppercase: true,
      trim: true,
    },

    adminUrl: {
      type: String,
      required: true,
      trim: true,
      validate: {
        validator: isValidHttpUrl,
        message: 'adminUrl must be a valid http:// or https:// URL',
      },
    },

    loginUrl: {
      type: String,
      default: '',
      trim: true,
      validate: {
        validator: (value) => !value || isValidHttpUrl(value),
        message: 'loginUrl must be a valid http:// or https:// URL',
      },
    },

    username: {
      type: String,
      default: '',
      trim: true,
    },

    email: {
      type: String,
      default: '',
      trim: true,
      lowercase: true,
    },

    passwordEncrypted: {
      type: String,
      default: null,
      select: false,
    },

    apiKeyEncrypted: {
      type: String,
      default: null,
      select: false,
    },

    environment: {
      type: String,
      enum: ['PRODUCTION', 'STAGING', 'DEVELOPMENT', 'OTHER'],
      default: 'PRODUCTION',
    },

    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE',
    },

    embedMode: {
      type: String,
      enum: ['IFRAME', 'NEW_TAB'],
      default: 'IFRAME',
    },

    notes: {
      type: String,
      default: '',
      trim: true,
    },

    lastAccessedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
)

gamesAdminSchema.index({ game: 1, environment: 1 })
gamesAdminSchema.index({ gameCode: 1 })
gamesAdminSchema.index({ status: 1 })

const GamesAdmin = mongoose.model('GamesAdmin', gamesAdminSchema)

export default GamesAdmin
