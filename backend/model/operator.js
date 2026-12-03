import mongoose from 'mongoose'

const operatorSchema = new mongoose.Schema(
  {
    partner_code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },

    operator_name: {
      type: String,
      required: true,
      trim: true,
    },

    api_key_hash: {
      type: String,
      required: true,
      select: false,
    },

    private_api_key: {
      type: String,
      required: true,
      select: false,
    },

    allowed_currencies: [
      {
        type: String,
        uppercase: true,
      },
    ],

    allowed_callback_domains: [
      {
        type: String,
      },
    ],

    status: {
      type: String,
      enum: ['active', 'inactive', 'suspended'],
      default: 'active',
    },

    ggr: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },

    settlement_cycle: {
      type: String,
      enum: ['daily', 'weekly', 'bi_weekly', 'monthly'],
      default: 'monthly',
    },

    ip_whitelist: [
      {
        type: String,
      },
    ],
  },
  {
    timestamps: true,
    versionKey: false,
  }
)

const Operator = mongoose.model('Operator', operatorSchema)

export default Operator
