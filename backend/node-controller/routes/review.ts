import { randomInt } from 'crypto';
import { Router } from 'express';
import mongoose from 'mongoose';
import { AssetEvent, Claim } from '../db/schema';

// Where security staff decide claims. server.ts lets only security staff in.
const router = Router();

router.param('claimId', (_req, res, next, claimId) => {
  if (!mongoose.isValidObjectId(claimId)) return res.status(404).json({ error: 'Claim not found.' });
  next();
});

// No 0/O or 1/I, so a code can be read out at the desk.
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newPickupCode = () => Array.from({ length: 6 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');

// Shows each answer next to the finder's secret. The pickup code is left out on purpose:
// the student has to bring it.
router.get('/', async (_req, res, next) => {
  try {
    const claims = await Claim.find().sort({ createdAt: -1 }).limit(100);
    const items = await AssetEvent.find({ _id: { $in: claims.map((c) => c.itemId) } }).select('+secretKey');
    const itemById = new Map(items.map((item) => [item.id, item]));
    res.json(claims.flatMap((claim) => {
      const item = itemById.get(claim.itemId.toString());
      if (!item) return [];
      return [{
        id: claim.id,
        status: claim.status,
        claimant: claim.claimant,
        answer: claim.answer,
        submittedAt: claim.createdAt,
        decidedBy: claim.decidedBy,
        decidedAt: claim.decidedAt,
        handedOverBy: claim.handedOverBy,
        handedOverAt: claim.handedOverAt,
        item: {
          id: item.id,
          category: item.category,
          tags: item.extractedTags,
          secretKey: item.secretKey,
          foundAt: item.eventTimestamp,
          hasImage: Boolean(item.imageUrl),
        },
      }];
    }));
  } catch (err) {
    next(err);
  }
});

router.post('/:claimId/decision', async (req, res, next) => {
  try {
    const { decision } = req.body;
    if (decision !== 'APPROVE' && decision !== 'REJECT') {
      return res.status(400).json({ error: 'Choose approve or reject.' });
    }
    const claim = await Claim.findById(req.params.claimId);
    if (!claim) return res.status(404).json({ error: 'Claim not found.' });
    const record = { decidedBy: res.locals.session.subject, decidedAt: new Date() };
    const freeItem = () => AssetEvent.updateOne(
      { _id: claim.itemId, approvedClaim: claim._id }, { $unset: { approvedClaim: 1 } },
    );

    if (decision === 'REJECT') {
      // An approved claim can still be rejected, for example when the ID card does not match at the desk.
      const rejected = await Claim.findOneAndUpdate(
        { _id: claim._id, status: { $in: ['PENDING', 'APPROVED'] } },
        { $set: { status: 'REJECTED', ...record }, $unset: { pickupCode: 1 } },
      );
      if (!rejected) return res.status(409).json({ error: 'This claim is already closed.' });
      await freeItem();
      return res.json({ status: 'REJECTED' });
    }

    // Reserving the item first means two staff members cannot approve two claims for it.
    const reserved = await AssetEvent.findOneAndUpdate(
      { _id: claim.itemId, approvedClaim: null }, { $set: { approvedClaim: claim._id } },
    );
    if (!reserved) return res.status(409).json({ error: 'A claim for this item is already approved.' });
    const approved = await Claim.findOneAndUpdate(
      { _id: claim._id, status: 'PENDING' },
      { $set: { status: 'APPROVED', pickupCode: newPickupCode(), ...record } },
    );
    if (!approved) {
      await freeItem();
      return res.status(409).json({ error: 'This claim is already closed.' });
    }
    res.json({ status: 'APPROVED' });
  } catch (err) {
    next(err);
  }
});

router.post('/:claimId/handover', async (req, res, next) => {
  try {
    const { pickupCode } = req.body;
    const code = typeof pickupCode === 'string' ? pickupCode.trim().toUpperCase() : '';
    const done = code && await Claim.findOneAndUpdate(
      { _id: req.params.claimId, status: 'APPROVED', pickupCode: code },
      { $set: { status: 'COLLECTED', handedOverBy: res.locals.session.subject, handedOverAt: new Date() } },
    );
    if (!done) return res.status(409).json({ error: 'That code does not match this claim. Do not hand over the item.' });
    res.json({ status: 'COLLECTED' });
  } catch (err) {
    next(err);
  }
});

export default router;
