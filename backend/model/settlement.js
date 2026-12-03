import mongoose from 'mongoose'

const settlementSchema = new mongoose.Schema(
  {
    operatorId: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    settlementCycle: {
      type: String,
      enum: ['daily', 'weekly', 'bi_weekly', 'monthly', 'custom'],
      required: true,
    },
    periodKey: {
      type: String,
      required: true,
      trim: true,
    },
    periodStart: {
      type: Date,
      default: null,
    },
    periodEnd: {
      type: Date,
      default: null,
    },
    paymentStatus: {
      type: String,
      enum: ['paid', 'unpaid'],
      default: 'unpaid',
    },
    paidAt: {
      type: Date,
      default: null,
    },
    paidBy: {
      type: String,
      default: null,
      trim: true,
    },
    notes: {
      type: String,
      default: '',
      trim: true,
    },
    ggr: {
      type: Number,
      default: 0,
    },
    ggrRate: {
      type: Number,
      default: 0,
    },
    ggrFee: {
      type: Number,
      default: 0,
    },
    operatorNet: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
)

settlementSchema.index({ operatorId: 1, periodKey: 1 }, { unique: true })

const Settlement = mongoose.model('Settlement', settlementSchema)

export default Settlement
