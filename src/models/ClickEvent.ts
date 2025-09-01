import { Schema, model } from 'mongoose';

const clickEventSchema = new Schema(
  {
    shortCode: { type: String, required: true, index: true },
    ts: { type: Date, default: Date.now, index: true },
    ua: { type: String },
    ipHash: { type: String }
  },
  { versionKey: false }
);

export const ClickEvent = model('ClickEvent', clickEventSchema);
