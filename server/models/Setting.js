const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const SettingSchema = new Schema({
  key: { type: String, required: true, unique: true, index: true },
  value: { type: Schema.Types.Mixed }
}, { timestamps: true });

module.exports = mongoose.model('Setting', SettingSchema);
