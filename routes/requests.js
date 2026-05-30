const router = require('express').Router();
const { requireAuth } = require('../middleware/auth');
const Request = require('../models/Request');
const DesignVersion = require('../models/DesignVersion');
const Feedback = require('../models/Feedback');
const User = require('../models/User');
const { deleteFile, freshenRequestUrls, freshenVersionUrl } = require('../services/storage');

// Create a design request — auto-creates a client account from form name/phone (no auth required for prototype)
router.post('/', async (req, res, next) => {
  try {
    const data = { ...req.body };
    if (data.consentGiven) data.consentAt = new Date();

    // Resolve clientId: use JWT if present, else upsert by phone
    let clientId;
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      try {
        const jwt = require('jsonwebtoken');
        const payload = jwt.verify(authHeader.slice(7), process.env.JWT_ACCESS_SECRET);
        if (payload.role === 'client') clientId = payload.sub;
      } catch { /* token invalid — fall through to phone upsert */ }
    }

    if (!clientId) {
      const phone = data.phone?.trim();
      const name = data.name?.trim() || 'Client';
      if (!phone) return res.status(400).json({ error: 'Phone number required' });
      // Cosmos DB MongoDB API sometimes fires duplicate-key errors even for new inserts.
      // Strategy: try findOne first, then insert, then findOne again on any error.
      let user = await User.findOne({ phone, role: 'client' });
      if (!user) {
        try {
          user = await User.create({ role: 'client', name, phone });
        } catch {
          // Cosmos DB quirk — re-query; the document may or may not exist
          user = await User.findOne({ phone, role: 'client' });
          if (!user) {
            // Last resort: insert with explicit _id to sidestep Cosmos DB _id constraint quirk
            const { Types } = require('mongoose');
            try {
              user = await User.create({ _id: new Types.ObjectId(), role: 'client', name, phone });
            } catch {
              user = await User.findOne({ phone, role: 'client' });
            }
          }
        }
      }
      if (!user) return res.status(500).json({ error: 'Could not create user account — please try again' });
      clientId = user._id;
    }

    data.clientId = clientId;
    delete data.phone; // phone lives on User, not Request
    const request = await Request.create(data);
    res.status(201).json(request);
  } catch (err) { next(err); }
});

router.patch('/:id', requireAuth(), async (req, res, next) => {
  try {
    const filter = req.user.role === 'admin'
      ? { _id: req.params.id }
      : { _id: req.params.id, clientId: req.user.sub };

    const data = { ...req.body };
    delete data.clientId; // prevent ownership reassignment
    if (req.user.role !== 'admin') delete data.status; // only admin changes status
    if (data.consentGiven) data.consentAt = new Date();
    const request = await Request.findOneAndUpdate(filter, data, { new: true });
    if (!request) return res.status(404).json({ error: 'Not found' });
    res.json(request);
  } catch (err) { next(err); }
});

// List all requests (admin) or own requests (client)
router.get('/', requireAuth(), async (req, res, next) => {
  try {
    const filter = req.user.role === 'admin' ? {} : { clientId: req.user.sub };
    const requests = await Request.find(filter)
      .sort({ createdAt: -1 })
      .populate('clientId', 'name phone');
    res.json(requests);
  } catch (err) { next(err); }
});

// Single request
router.get('/:id', requireAuth(), async (req, res, next) => {
  try {
    const filter = req.user.role === 'admin'
      ? { _id: req.params.id }
      : { _id: req.params.id, clientId: req.user.sub };
    const request = await Request.findOne(filter).populate('clientId', 'name phone');
    if (!request) return res.status(404).json({ error: 'Not found' });
    res.json(freshenRequestUrls(request));
  } catch (err) { next(err); }
});

// Admin: send design versions to client
router.post('/:id/send', requireAuth('admin'), async (req, res, next) => {
  try {
    await DesignVersion.updateMany({ requestId: req.params.id }, { status: 'sent' });
    await Request.findByIdAndUpdate(req.params.id, { status: 'Awaiting Feedback' });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// Submit feedback (client)
router.post('/:id/feedback', requireAuth('client'), async (req, res, next) => {
  try {
    const request = await Request.findOne({ _id: req.params.id, clientId: req.user.sub });
    if (!request) return res.status(404).json({ error: 'Not found' });

    const { versionId, type, comment } = req.body;
    if (!type) return res.status(400).json({ error: 'Feedback type required' });
    if (versionId) {
      const version = await DesignVersion.findOne({ requestId: req.params.id, versionId });
      if (!version) return res.status(404).json({ error: 'Version not found' });
    }
    const fb = await Feedback.create({ requestId: req.params.id, versionId, type, comment });

    if (type === 'love') {
      await DesignVersion.findOneAndUpdate(
        { requestId: req.params.id, versionId },
        { status: 'approved' }
      );
      await Request.findByIdAndUpdate(req.params.id, { status: 'Approved' });
    }
    res.status(201).json(fb);
  } catch (err) { next(err); }
});

// Approve a version
router.post('/:id/approve', requireAuth('client'), async (req, res, next) => {
  try {
    const { versionId } = req.body;
    const request = await Request.findOne({ _id: req.params.id, clientId: req.user.sub });
    if (!request) return res.status(404).json({ error: 'Not found' });

    await DesignVersion.findOneAndUpdate(
      { requestId: req.params.id, versionId },
      { status: 'approved' }
    );
    await Request.findByIdAndUpdate(req.params.id, { status: 'Approved' });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// Get design versions for a request
router.get('/:id/versions', requireAuth(), async (req, res, next) => {
  try {
    const filter = req.user.role === 'admin'
      ? { _id: req.params.id }
      : { _id: req.params.id, clientId: req.user.sub };
    const request = await Request.findOne(filter);
    if (!request) return res.status(404).json({ error: 'Not found' });

    const versions = await DesignVersion.find({ requestId: req.params.id });
    res.json(versions.map(freshenVersionUrl));
  } catch (err) { next(err); }
});

// Delete my data (client GDPR endpoint)
router.delete('/me/data', requireAuth('client'), async (req, res, next) => {
  try {
    const requests = await Request.find({ clientId: req.user.sub });
    for (const r of requests) {
      const imgRefs = [r.photoFront, r.photoSide, r.photoBack, ...r.inspirationImages, r.fabricSwatchImg].filter(Boolean);
      for (const img of imgRefs) if (img.key) await deleteFile(img.key).catch(() => {});
    }
    await Request.deleteMany({ clientId: req.user.sub });
    await DesignVersion.deleteMany({ requestId: { $in: requests.map(r => r._id) } });
    res.json({ deleted: true });
  } catch (err) { next(err); }
});

module.exports = router;
