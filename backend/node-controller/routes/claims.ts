import { Router, Request, Response } from 'express';
import { requireRole } from '../auth/session';
import { AssetEvent, CATEGORIES, Claim, IAssetEvent } from '../db/schema';
import { MatcherUtils } from '../utils/matcher';
import { RedactionPipeline } from '../utils/redaction';
import { InvalidImageError, previewImage, storedImagePath, storeImage, toCleanJpeg, upload } from '../utils/upload';
import fs from 'fs';
import mongoose from 'mongoose';

// Everything here needs a login: server.ts puts requireSession in front of this router.
const router = Router();

router.param('id', (_req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) return res.status(404).json({ error: 'Asset not found.' });
  next();
});

import { VerificationController } from '../verificationController';
const verificationCtrl = new VerificationController();

// Only what any student may see. Secret keys and file names must never be added here, nor
// AI tags: they describe the photo and can give away the secret detail.
const forFeed = (item: IAssetEvent) => ({
  id: item._id,
  category: item.category,
  lat: item.location.coordinates[1],
  lng: item.location.coordinates[0],
  foundAt: item.eventTimestamp,
  hasImage: Boolean(item.imageUrl)
});

// Create "Found" item report
router.post('/found', upload.single('image'), async (req: Request, res: Response) => {
  try {
    const { secretKey } = req.body;
    const lat = parseFloat(req.body.lat);
    const lng = parseFloat(req.body.lng);

    if (!req.file) {
      return res.status(400).json({ error: 'Image is required for chain of custody.' });
    }
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) {
      return res.status(400).json({ error: 'A valid location is required.' });
    }

    // 1. Cover Aadhaar/PAN numbers, then store. Only the covered version is ever written.
    const { image, redacted } = await RedactionPipeline.redact(await toCleanJpeg(req.file.buffer));
    const imageName = await storeImage(image);

    // 2. Invoke VLV Microservice to extract Tags
    const aiTags = await verificationCtrl.processTagExtraction(storedImagePath(imageName));

    // Save DPDP compliant event
    const event = new AssetEvent({
      eventType: 'FOUND',
      location: { type: 'Point', coordinates: [lng, lat] },
      category: CATEGORIES.includes(req.body.category) ? req.body.category : 'other',
      extractedTags: aiTags,
      eventTimestamp: new Date(),
      piiRedacted: redacted,
      secretKey: secretKey,
      imageUrl: imageName
    });

    await event.save();

    return res.status(201).json({ status: 'SUCCESS', assetId: event._id });
  } catch (err) {
    if (err instanceof InvalidImageError) {
      return res.status(400).json({ error: 'That file is not a photo we can read. Use a JPEG, PNG or WebP image.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Server error during submission' });
  }
});

// Suggests found items of the same kind, best match in place and time first.
// It only suggests: the student still has to claim one, and staff decide.
router.post('/search', async (req, res, next) => {
  try {
    const { category } = req.body;
    const lat = parseFloat(req.body.lat);
    const lng = parseFloat(req.body.lng);
    if (!CATEGORIES.includes(category)) return res.status(400).json({ error: 'Choose a category.' });
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) {
      return res.status(400).json({ error: 'A valid location is required.' });
    }
    const given = new Date(req.body.lostAt);
    const lostAt = isNaN(given.getTime()) ? new Date() : given;

    const items = await AssetEvent.find({ eventType: 'FOUND', category, approvedClaim: null });
    const ranked = items.map((item) => {
      const [itemLng, itemLat] = item.location.coordinates;
      const distance = MatcherUtils.calculateHaversineDistance(lat, lng, itemLat, itemLng);
      const score = MatcherUtils.calculateMatchScore(
        MatcherUtils.calculateSpatialScore(distance),
        MatcherUtils.calculateTemporalDecay(lostAt, item.eventTimestamp),
      );
      return { item, distance, score };
    }).sort((x, y) => y.score - x.score || x.distance - y.distance);
    res.json(ranked.slice(0, 5).map(({ item }) => forFeed(item)));
  } catch (err) {
    next(err);
  }
});

// A student says an item is theirs. This never approves anything: it waits for staff.
router.post('/:id/claim', requireRole('STUDENT'), async (req, res, next) => {
  try {
    const answer = typeof req.body.answer === 'string' ? req.body.answer.trim() : '';
    if (!answer || answer.length > 1000) {
      return res.status(400).json({ error: 'Describe the item in up to 1,000 characters.' });
    }
    const item = await AssetEvent.findOne({ _id: req.params.id, eventType: 'FOUND' });
    if (!item) return res.status(404).json({ error: 'Asset not found.' });
    if (item.approvedClaim) return res.status(409).json({ error: 'A claim for this item is already approved.' });

    const claim = await Claim.create({ itemId: item._id, claimant: res.locals.session.subject, answer });
    res.status(201).json({ claimId: claim.id, status: claim.status });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      return res.status(409).json({ error: 'You have already claimed this item. Ask at the security desk if something was wrong.' });
    }
    next(err);
  }
});

router.get('/mine', async (_req, res, next) => {
  try {
    const claims = await Claim.find({ claimant: res.locals.session.subject }).sort({ createdAt: -1 });
    const items = await AssetEvent.find({ _id: { $in: claims.map((c) => c.itemId) } });
    res.json(claims.map((claim) => ({
      id: claim.id,
      itemId: claim.itemId,
      category: items.find((item) => item.id === claim.itemId.toString())?.category,
      status: claim.status,
      answer: claim.answer,
      submittedAt: claim.createdAt,
      ...(claim.status === 'APPROVED' && { pickupCode: claim.pickupCode })
    })));
  } catch (err) {
    next(err);
  }
});

// Security staff see the photo. Everyone else gets a blurred preview, made here so the
// real photo never reaches their browser.
router.get('/:id/image', async (req, res, next) => {
  try {
    const event = await AssetEvent.findById(req.params.id);
    if (!event?.imageUrl || !fs.existsSync(storedImagePath(event.imageUrl))) {
      return res.status(404).json({ error: 'Image not found.' });
    }
    res.set('Cache-Control', 'private, no-store');
    if (res.locals.session.role === 'SECURITY') return res.sendFile(storedImagePath(event.imageUrl));
    res.type('jpeg').send(await previewImage(event.imageUrl));
  } catch (err) {
    next(err);
  }
});

router.get('/inventory', async (_req, res, next) => {
  try {
    const items = await AssetEvent.find({ eventType: 'FOUND', approvedClaim: null })
      .sort({ eventTimestamp: -1 }).limit(20);
    res.json(items.map((item) => ({
      ...forFeed(item),
      ...(res.locals.session.role === 'SECURITY' && { tags: item.extractedTags })
    })));
  } catch (err) {
    next(err);
  }
});

export default router;
