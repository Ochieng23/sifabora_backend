const router = require('express').Router();
const Request = require('../models/Request');
const DesignVersion = require('../models/DesignVersion');
const { freshenRequestUrls, freshenVersionUrl } = require('../services/storage');

// Returns the demo "hero" before/after for the landing page.
router.get('/', async (req, res, next) => {
  try {
    // Sort by _id descending — always indexed in Cosmos DB (avoids createdAt index requirement)
    const versions = await DesignVersion.find({
      status: { $in: ['generated', 'sent', 'approved'] },
      generatedImageUrl: { $exists: true, $ne: null },
    }).sort({ _id: -1 }).limit(1);

    if (!versions.length) return res.json({ before: null, after: null });

    const request = await Request.findById(versions[0].requestId);
    if (!request) return res.json({ before: null, after: null });

    const freshRequest = freshenRequestUrls(request);
    const freshVersion = freshenVersionUrl(versions[0]);

    res.json({
      before: freshRequest.photoFront?.url || null,
      after: freshVersion.generatedImageUrl || null,
      ref: request.ref,
    });
  } catch (err) { next(err); }
});

module.exports = router;
