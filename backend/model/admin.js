import mongoose from 'mongoose'

const adminSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true
    },
    email: {
        type: String,
        required: true,
        unique: true
    },
    phone: {
        type: String,
        required: true
    },
    password: {
        type: String,
        required: true,
        select: false
    },
    mfaEnabled: {
        type: Boolean,
        default: false
    },
    mfaSecretEncrypted: {
        type: String,
        default: null
    },
    mfaPendingSecretEncrypted: {
        type: String,
        default: null
    },
    mfaRecoveryCodes: {
        type: [String],
        default: []
    }
}, {
    timestamps: true
})

const Admin = mongoose.model('Admin', adminSchema)

export default Admin