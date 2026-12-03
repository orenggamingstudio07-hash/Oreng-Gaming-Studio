import crypto from 'crypto'
import Game from '../model/games.js'
import Operator from '../model/operator.js'

const handleError = (res, error, statusCode = 500) => {
  const code = error.code === 11000 ? 409 : statusCode
  res.status(code).json({
    success: false,
    message: error.message,
  })
}

const generateApiKey = () => crypto.randomBytes(24).toString('hex')
const generatePrivateApiKey = () => crypto.randomBytes(32).toString('hex')
const hashApiKey = (rawKey) =>
  crypto.createHash('sha256').update(rawKey).digest('hex')

const normalizeStringList = (value, { uppercase = false } = {}) => {
  const items = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[\n,]+/)
      : []

  const seen = new Set()
  const result = []
  for (const item of items) {
    if (typeof item !== 'string') continue
    const trimmed = item.trim()
    if (!trimmed) continue
    const normalized = uppercase ? trimmed.toUpperCase() : trimmed
    if (!seen.has(normalized)) {
      seen.add(normalized)
      result.push(normalized)
    }
  }
  return result
}

const nameToPartnerCodeBase = (name) =>
  name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

const generatePartnerCode = async (operatorName, excludeId = null) => {
  const base = nameToPartnerCodeBase(operatorName || '')
  if (!base) {
    throw new Error('Operator name is required to generate partner code')
  }

  const existing = await Operator.find({
    partner_code: new RegExp(
      `^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-\\d+$`,
      'i'
    ),
  }).select('partner_code _id')

  let maxNum = 0
  for (const op of existing) {
    if (excludeId && op._id.toString() === excludeId.toString()) continue
    const match = op.partner_code.match(/-(\d+)$/)
    if (match) maxNum = Math.max(maxNum, parseInt(match[1], 10))
  }

  return `${base}-${String(maxNum + 1).padStart(3, '0')}`
}

const parseGgr = (value, { defaultValue } = {}) => {
  if (value === undefined || value === null || value === '') {
    return defaultValue
  }
  const num = Number(value)
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    throw new Error('GGR must be a number between 0 and 100')
  }
  return Math.round(num * 100) / 100
}

const VALID_SETTLEMENT_CYCLES = ['daily', 'weekly', 'bi_weekly', 'monthly']

const parseSettlementCycle = (value, { defaultValue } = {}) => {
  if (value === undefined || value === null || value === '') {
    return defaultValue
  }
  const normalized = String(value)
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
  if (!VALID_SETTLEMENT_CYCLES.includes(normalized)) {
    throw new Error(
      'Settlement cycle must be one of: daily, weekly, bi_weekly, monthly'
    )
  }
  return normalized
}

export const createOperator = async (req, res) => {
  try {
    const {
      partner_code: rawPartnerCode,
      operator_name,
      api_key: rawApiKeyInput,
      api_key_hash: rawApiKeyHash,
      private_api_key: rawPrivateApiKey,
      allowed_currencies,
      allowed_callback_domains,
      status,
      ggr,
      settlement_cycle,
      ip_whitelist,
    } = req.body

    if (!operator_name?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Operator name is required',
      })
    }

    const partner_code =
      rawPartnerCode?.trim().toUpperCase() ||
      (await generatePartnerCode(operator_name))

    let generatedApiKey = null
    let api_key_hash = ''

    if (rawApiKeyInput?.trim()) {
      generatedApiKey = rawApiKeyInput.trim()
      api_key_hash = hashApiKey(generatedApiKey)
    } else if (rawApiKeyHash?.trim()) {
      api_key_hash = rawApiKeyHash.trim()
    } else {
      generatedApiKey = generateApiKey()
      api_key_hash = hashApiKey(generatedApiKey)
    }

    const private_api_key = rawPrivateApiKey?.trim() || generatePrivateApiKey()

    const operator = await Operator.create({
      partner_code,
      operator_name: operator_name.trim(),
      api_key_hash,
      private_api_key,
      allowed_currencies: normalizeStringList(allowed_currencies, {
        uppercase: true,
      }),
      allowed_callback_domains: normalizeStringList(allowed_callback_domains),
      status: status ? String(status).trim().toLowerCase() : 'active',
      ggr: parseGgr(ggr, { defaultValue: 0 }),
      settlement_cycle: parseSettlementCycle(settlement_cycle, {
        defaultValue: 'monthly',
      }),
      ip_whitelist: normalizeStringList(ip_whitelist),
    })

    res.status(201).json({
      success: true,
      message: 'Operator created successfully',
      operator: operator.toObject(),
      generated_api_key: generatedApiKey,
    })
  } catch (error) {
    handleError(res, error, 400)
  }
}

export const getOperators = async (req, res) => {
  try {
    const filter = {}
    if (req.query.status) {
      filter.status = String(req.query.status).trim().toLowerCase()
    }

    const operators = await Operator.find(filter).sort({ createdAt: -1 })

    res.status(200).json({
      success: true,
      count: operators.length,
      operators,
    })
  } catch (error) {
    handleError(res, error)
  }
}

export const getOperatorById = async (req, res) => {
  try {
    const operator = await Operator.findById(req.params.id).select(
      '+api_key_hash +private_api_key'
    )

    if (!operator) {
      return res.status(404).json({
        success: false,
        message: 'Operator not found',
      })
    }

    res.status(200).json({
      success: true,
      operator,
    })
  } catch (error) {
    handleError(res, error, 400)
  }
}

export const getOperatorByPartnerCode = async (req, res) => {
  try {
    const expectedKey = process.env.INTERNAL_SERVICE_KEY?.trim()
    if (expectedKey) {
      const providedKey = String(req.headers['x-internal-key'] || '')
      const a = Buffer.from(providedKey)
      const b = Buffer.from(expectedKey)
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(401).json({
          success: false,
          message: 'Unauthorized internal request',
        })
      }
    }

    const partnerCode = req.params.partnerCode?.trim().toUpperCase()
    if (!partnerCode) {
      return res.status(400).json({
        success: false,
        message: 'Partner code is required',
      })
    }

    const operator = await Operator.findOne({ partner_code: partnerCode }).select(
      '+api_key_hash +private_api_key'
    )

    if (!operator) {
      return res.status(404).json({
        success: false,
        message: 'Operator not found',
      })
    }

    res.status(200).json({
      success: true,
      operator,
    })
  } catch (error) {
    handleError(res, error, 400)
  }
}

export const updateOperator = async (req, res) => {
  try {
    const {
      partner_code,
      operator_name,
      allowed_currencies,
      allowed_callback_domains,
      status,
      ggr,
      settlement_cycle,
      ip_whitelist,
      api_key,
      api_key_hash,
      private_api_key,
      regenerate_api_key,
      regenerate_private_api_key,
    } = req.body

    const existing = await Operator.findById(req.params.id)
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: 'Operator not found',
      })
    }

    const updates = {}

    if (partner_code !== undefined && partner_code.trim()) {
      updates.partner_code = partner_code.trim().toUpperCase()
    }

    if (operator_name !== undefined) {
      updates.operator_name = operator_name.trim()
    }

    if (allowed_currencies !== undefined) {
      updates.allowed_currencies = normalizeStringList(allowed_currencies, {
        uppercase: true,
      })
    }

    if (allowed_callback_domains !== undefined) {
      updates.allowed_callback_domains = normalizeStringList(
        allowed_callback_domains
      )
    }

    if (ip_whitelist !== undefined) {
      updates.ip_whitelist = normalizeStringList(ip_whitelist)
    }

    if (status !== undefined) {
      updates.status = String(status).trim().toLowerCase()
    }

    if (ggr !== undefined) {
      updates.ggr = parseGgr(ggr, { defaultValue: 0 })
    }

    if (settlement_cycle !== undefined) {
      updates.settlement_cycle = parseSettlementCycle(settlement_cycle, {
        defaultValue: 'monthly',
      })
    }

    let generatedApiKey = null
    if (regenerate_api_key) {
      generatedApiKey = generateApiKey()
      updates.api_key_hash = hashApiKey(generatedApiKey)
    } else if (api_key?.trim()) {
      generatedApiKey = api_key.trim()
      updates.api_key_hash = hashApiKey(generatedApiKey)
    } else if (api_key_hash?.trim()) {
      updates.api_key_hash = api_key_hash.trim()
    }

    if (regenerate_private_api_key) {
      updates.private_api_key = generatePrivateApiKey()
    } else if (private_api_key?.trim()) {
      updates.private_api_key = private_api_key.trim()
    }

    const operator = await Operator.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    }).select('+api_key_hash +private_api_key')

    if (!operator) {
      return res.status(404).json({
        success: false,
        message: 'Operator not found',
      })
    }

    res.status(200).json({
      success: true,
      message: 'Operator updated successfully',
      operator,
      ...(generatedApiKey ? { generated_api_key: generatedApiKey } : {}),
    })
  } catch (error) {
    handleError(res, error, 400)
  }
}

export const getOperatorEnabledGames = async (req, res) => {
  try {
    const partnerCode = req.params.operatorId?.trim().toUpperCase()

    if (!partnerCode) {
      return res.status(400).json({
        success: false,
        message: 'Partner code is required',
      })
    }

    const operator = await Operator.findOne({ partner_code: partnerCode })

    if (!operator) {
      return res.status(404).json({
        success: false,
        message: 'Operator not found',
      })
    }

    const games = await Game.find({ status: 'ACTIVE' })
      .select('-launchUrl')
      .sort({ sortOrder: 1, createdAt: -1 })

    res.status(200).json({
      success: true,
      partnerCode: operator.partner_code,
      operatorName: operator.operator_name,
      operatorStatus: operator.status,
      count: games.length,
      games,
    })
  } catch (error) {
    handleError(res, error, 400)
  }
}

export const deleteOperator = async (req, res) => {
  try {
    const operator = await Operator.findByIdAndDelete(req.params.id)
    if (!operator) {
      return res.status(404).json({
        success: false,
        message: 'Operator not found',
      })
    }

    res.status(200).json({
      success: true,
      message: 'Operator deleted successfully',
    })
  } catch (error) {
    handleError(res, error, 400)
  }
}
