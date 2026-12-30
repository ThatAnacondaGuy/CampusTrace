import mongoose, { Schema, Document } from 'mongoose';

export const CATEGORIES = ['electronics', 'id_wallet', 'books', 'clothing', 'other'];

export interface IAssetEvent extends Document {
  assetId: mongoose.Types.ObjectId;
  eventType: 'LOST' | 'FOUND' | 'DEPOSITED' | 'RECOVERED';
  location: {
    type: string;
    coordinates: number[]; // [longitude, latitude]
  };
  category: string; // Chosen by the finder, safe to show to students
  extractedTags: string[]; // Written by the AI from the photo, for security staff only
  eventTimestamp: Date;
  transactionTime: Date;
  piiRedacted: boolean;
  secretKey?: string; // Written by the finder. Staff compare claims with it; students never see it
  imageUrl?: string; // File name in backend/uploads, with ID numbers already covered
  trustPenaltyApplied?: boolean;
  approvedClaim?: mongoose.Types.ObjectId; // Set while an approved claim holds the item, which hides it from the feed
}

const AssetEventSchema: Schema = new Schema({
  assetId: { type: Schema.Types.ObjectId, required: true, auto: true },
  eventType: { 
    type: String, 
    required: true, 
    enum: ['LOST', 'FOUND', 'DEPOSITED', 'RECOVERED'] 
  },
  location: {
    type: {
      type: String,
      enum: ['Point'],
      required: true
    },
    coordinates: {
      type: [Number], // [longitude, latitude]
      required: true
    }
  },
  category: { type: String, enum: CATEGORIES, default: 'other' },
  extractedTags: [{ type: String }],
  eventTimestamp: { type: Date, required: true },
  transactionTime: { type: Date, default: Date.now },
  piiRedacted: { type: Boolean, default: false },
  secretKey: { type: String, select: false }, // Left out of queries unless asked for by name
  imageUrl: { type: String },
  trustPenaltyApplied: { type: Boolean, default: false },
  approvedClaim: { type: Schema.Types.ObjectId, ref: 'Claim' }
});

// Configure MongoDB 2dsphere index for Spatiotemporal querying
AssetEventSchema.index({ location: '2dsphere', extractedTags: 1 });
AssetEventSchema.index({ eventTimestamp: -1 });

// Partial Indexing for DPDP compliance (e.g., query unredacted docs quickly)
AssetEventSchema.index({ piiRedacted: 1 }, { partialFilterExpression: { piiRedacted: false }});

export const AssetEvent = mongoose.model<IAssetEvent>('AssetEvent', AssetEventSchema);

export interface IClaim extends Document {
  itemId: mongoose.Types.ObjectId;
  claimant: string; // Campus email, from the login
  answer: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'COLLECTED';
  pickupCode?: string;
  createdAt: Date;
  decidedBy?: string; // Staff ID
  decidedAt?: Date;
  handedOverBy?: string; // Staff ID
  handedOverAt?: Date;
}

const ClaimSchema = new Schema<IClaim>({
  itemId: { type: Schema.Types.ObjectId, required: true, ref: 'AssetEvent' },
  claimant: { type: String, required: true },
  answer: { type: String, required: true },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED', 'COLLECTED'], default: 'PENDING' },
  pickupCode: { type: String },
  createdAt: { type: Date, default: Date.now },
  decidedBy: { type: String },
  decidedAt: { type: Date },
  handedOverBy: { type: String },
  handedOverAt: { type: Date }
});

// One claim per student per item, so nobody can keep guessing the secret.
ClaimSchema.index({ itemId: 1, claimant: 1 }, { unique: true });
ClaimSchema.index({ claimant: 1, createdAt: -1 });

export const Claim = mongoose.model<IClaim>('Claim', ClaimSchema);
