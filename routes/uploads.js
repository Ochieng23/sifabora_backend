const router = require('express').Router();
const multer = require('multer');
const { requireAuth } = require('../middleware/auth');
const { uploadFile } = require('../services/storage');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only images allowed'));
  },
});

// Upload a single image — returns { url, key }
router.post('/', requireAuth(), upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file || !req.file.buffer) return res.status(400).json({ error: 'No file provided' });
    const result = await uploadFile(req.file.buffer, {
      folder: `sifabora/${req.user.sub}`,
    });
    res.json(result);
  } catch (err) { next(err); }
});

module.exports = router;
