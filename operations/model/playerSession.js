import mongoose from 'mongoose'

const playerSessionSchema = new mongoose.Schema(
  {
    // Operator Information
    operator_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Operator',
      required: true,
      index: true,
    },

    partner_code: {
      type: String,
      required: true,
      index: true,
    },

    // Player Information
    user_id: {
      type: String,
      default: null,
    },

    username: {
      type: String,
      required: true,
    },

    currency: {
      type: String,
      uppercase: true,
      default: null,
    },

    lang: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
    },

    // Launch Information
    opType: {
      type: String,
      required: true,
    },

    gid: {
      type: String,
      default: null,
    },

    extsess: {
      type: String,
      default: null,
    },

    session_token: {
      type: String,
      required: true,
      unique: true,
      select: false,
    },

    launch_url: {
      type: String,
      default: null,
    },

    // Callback Information
    close_url: {
      type: String,
      default: null,
    },

    callback_url: {
      type: String,
      default: null,
    },

    // Session Lifecycle
    status: {
      type: String,
      enum: ['created', 'active', 'closed', 'expired', 'failed'],
      default: 'created',
      index: true,
    },

    // Session Timing
    started_at: {
      type: Date,
      default: null,
    },

    expires_at: {
      type: Date,
      default: null,
    },

    closed_at: {
      type: Date,
      default: null,
    },

    // Additional Information
    ip_address: {
      type: String,
      default: null,
    },

    user_agent: {
      type: String,
      default: null,
    },

    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
)

// One player can have multiple sessions across operators.
playerSessionSchema.index({
  operator_id: 1,
  user_id: 1,
  createdAt: -1,
})

// Indexes for 7-day hot queries, wallet lookups, and daily rollup/pruning
playerSessionSchema.index({ createdAt: -1 })
playerSessionSchema.index({ partner_code: 1, createdAt: -1 })
playerSessionSchema.index({ status: 1, createdAt: -1 })
playerSessionSchema.index({ partner_code: 1, user_id: 1, createdAt: -1 })
playerSessionSchema.index({ gid: 1, createdAt: -1 })
playerSessionSchema.index({ 'metadata.game_code': 1, createdAt: -1 })

const PlayerSession = mongoose.model('PlayerSession', playerSessionSchema)

export default PlayerSession
