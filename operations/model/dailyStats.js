import mongoose from 'mongoose'

const dailyStatsSchema = new mongoose.Schema(
  {
    date: {
      type: String,
      required: true,
      index: true,
    },

    date_start: {
      type: Date,
      required: true,
    },

    date_end: {
      type: Date,
      required: true,
    },

    partner_code: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },

    operator_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Operator',
      default: null,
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

    game_name: {
      type: String,
      default: null,
    },

    // Session counts (attributed to session.createdAt day)
    total_sessions: { type: Number, default: 0 },
    created_sessions: { type: Number, default: 0 },
    active_sessions: { type: Number, default: 0 },
    closed_sessions: { type: Number, default: 0 },
    expired_sessions: { type: Number, default: 0 },
    failed_sessions: { type: Number, default: 0 },

    // Round & financial figures (attributed to event.created_at day)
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

    is_finalized: {
      type: Boolean,
      default: false,
    },

    last_synced_at: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
)

dailyStatsSchema.index(
  { date: 1, partner_code: 1, game_code: 1 },
  { unique: true }
)
dailyStatsSchema.index({ partner_code: 1, date: 1 })
dailyStatsSchema.index({ game_code: 1, date: 1 })
dailyStatsSchema.index({ gid: 1, date: 1 })
dailyStatsSchema.index({ is_finalized: 1, date: 1 })

const DailyStats = mongoose.model('DailyStats', dailyStatsSchema)

export default DailyStats
