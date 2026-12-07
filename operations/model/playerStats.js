import mongoose from 'mongoose'

const playerStatsSchema = new mongoose.Schema(
  {
    partner_code: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },

    player_key: {
      type: String,
      required: true,
      trim: true,
    },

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
      default: 'INR',
    },

    last_game_name: {
      type: String,
      default: null,
    },

    last_game_code: {
      type: String,
      uppercase: true,
      trim: true,
      default: null,
    },

    last_gid: {
      type: String,
      uppercase: true,
      trim: true,
      default: null,
    },

    last_session_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PlayerSession',
      default: null,
    },

    last_status: {
      type: String,
      default: 'created',
    },

    last_balance: {
      type: Number,
      default: null,
    },

    has_balance: {
      type: Boolean,
      default: false,
    },

    last_balance_at: {
      type: Date,
      default: null,
    },

    total_sessions: { type: Number, default: 0 },
    active_sessions: { type: Number, default: 0 },
    total_rounds: { type: Number, default: 0 },
    total_bet: { type: Number, default: 0 },
    total_payout: { type: Number, default: 0 },

    joined_at: {
      type: Date,
      default: Date.now,
    },

    last_active_at: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
)

playerStatsSchema.index(
  { partner_code: 1, player_key: 1 },
  { unique: true }
)
playerStatsSchema.index({ last_active_at: -1 })
playerStatsSchema.index({ partner_code: 1, last_active_at: -1 })
playerStatsSchema.index({ user_id: 1 })
playerStatsSchema.index({ username: 1 })

const PlayerStats = mongoose.model('PlayerStats', playerStatsSchema)

export default PlayerStats
