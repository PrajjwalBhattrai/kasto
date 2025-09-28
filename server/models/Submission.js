const mongoose = require('mongoose');

const SubmissionSchema = new mongoose.Schema({
  id: { type: String, index: true },
  email: { type: String, index: true },
  data: { type: mongoose.Schema.Types.Mixed },
  timestamp: { type: String },
}, { timestamps: true });

module.exports = mongoose.models.Submission || mongoose.model('Submission', SubmissionSchema);
const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const SubmissionSchema = new Schema({
  email: { type: String },
  data: { type: Schema.Types.Mixed },
  timestamp: { type: String, default: () => new Date().toISOString() },
  id: { type: String, index: true }
}, { timestamps: true });

module.exports = mongoose.model('Submission', SubmissionSchema);
