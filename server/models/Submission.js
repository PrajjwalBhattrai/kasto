const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const SubmissionSchema = new Schema({
  email: { type: String, index: true },
  data: { type: Schema.Types.Mixed },
  timestamp: { type: String, default: () => new Date().toISOString() },
  id: { type: String, index: true }
}, { timestamps: true });

module.exports = mongoose.model('Submission', SubmissionSchema);
