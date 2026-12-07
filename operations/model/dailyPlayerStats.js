import mongoose from 'mongoose'

const dailyPlayerStatsSchema = new mongoose.Schema(
  {
    date: {
      type: String,
      required: true,
      index: true,
    },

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

    game_code: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      default: 'UNASSIGNED',
    },

    gid: {
      type: String,
      uppercase: true,
      trim: true,
      default: null,
    },

    user_id: {
      type: String,
      default: null,
    },

    username: {
      type: String,
      default: 'unknown',
    },

    currency: {
      type: String,
      uppercase: true,
      default: 'INR',
    },

    total_sessions: { type: Number, default: 0 },
    created_sessions: { type: Number, default: 0 },
    active_sessions: { type: Number, default: 0 },
    closed_sessions: { type: Number, default: 0 },
    expired_sessions: { type: Number, default: 0 },
    failed_sessions: { type: Number, default: 0 },

    total_rounds: { type: Number, default: 0 },
    wins: { type: Number, default: 0 },
    losses: { type: Number, default: 0 },
    draws: { type: Number, default: 0 },
    unknown: { type: Number, default: 0 },
    refund_count: { type: Number, default: 0 },

    gross_bet: { type: Number, default: 0 },
    refund_amount: { type: Number, default: 0 },
    total_bet: { type: Number, default: 0 },
    total_payout: { type: Number, default: 0 },
    ggr: { type: Number, default: 0 },

    first_active_at: {
      type: Date,
      default: Date.now,
    },

    last_active_at: {
      type: Date,
      default: Date.now,
    },

    is_finalized: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
)

dailyPlayerStatsSchema.index(
  { date: 1, partner_code: 1, player_key: 1, game_code: 1 },
  { unique: true }
)
dailyPlayerStatsSchema.index({ partner_code: 1, player_key: 1, date: 1 })
dailyPlayerStatsSchema.index({ date: 1, partner_code: 1, game_code: 1 })
dailyPlayerStatsSchema.index({ date: 1, game_code: 1 })
dailyPlayerStatsSchema.index({ date: 1, gid: 1 })
dailyPlayerStatsSchema.index({ date: 1, user_id: 1 })

const DailyPlayerStats = mongoose.model(
  'DailyPlayerStats',
  dailyPlayerStatsSchema
)

export default DailyPlayerStats
