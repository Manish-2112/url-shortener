import { Schema, model } from 'mongoose';

const linkSchema = new Schema(
  {
    shortCode: { type: String, required: true, unique: true, index: true },
    longUrl: { type: String, required: true },
    clicks: { type: Number, default: 0 },
    ownerId: { type: String }
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

export const Link = model('Link', linkSchema);
