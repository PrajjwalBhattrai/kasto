const mongoose = require('mongoose');

const AuditSchema = new mongoose.Schema({
  action: { type: String, required: true },
  ids: { type: [String], default: [] },
  user: { type: String, default: 'unknown' },
  meta: { type: mongoose.Schema.Types.Mixed }
}, { timestamps: true });

module.exports = mongoose.models.Audit || mongoose.model('Audit', AuditSchema);
