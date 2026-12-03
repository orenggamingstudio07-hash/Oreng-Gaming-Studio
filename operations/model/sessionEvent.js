import mongoose from 'mongoose'

const sessionEventSchema = new mongoose.Schema(
  {
    session_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PlayerSession',
      required: true,
      index: true,
    },

    operator_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Operator',
      required: true,
    },

    event_type: {
      type: String,
      enum: [
        'session_created',
        'game_opened',
        'game_closed',
        'session_expired',
        'session_failed',
        'callback_received',
      ],
      required: true,
    },

    event_data: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    created_at: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
)

sessionEventSchema.index({
  session_id: 1,
  created_at: -1,
})

const SessionEvent = mongoose.model('SessionEvent', sessionEventSchema)

export default SessionEvent
