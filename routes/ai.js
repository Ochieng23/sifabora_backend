const router = require('express').Router();
const fetch = require('node-fetch');
const { requireAuth } = require('../middleware/auth');
const Request = require('../models/Request');
const DesignVersion = require('../models/DesignVersion');
const { generateCoutureImage } = require('../services/ai');
const { uploadFile } = require('../services/storage');

const COUTURE_SYSTEM_PROMPT = `You are the AI design engine for Angel Sifabora Couture, a Nairobi-based luxury couture house.

You change ONLY the clothing. Everything else stays exactly as in the source photo.

NON-NEGOTIABLE RULES:
1. Same face — do not alter facial features, expression, or makeup.
2. Same hairstyle — do not change hair shape, length, colour, or texture. The afro/braids/locs/straight hair stays exactly as it is.
3. Same skin tone — do not lighten, darken, or alter the person's complexion.
4. Same pose and body — keep the exact posture and proportions.
5. Same background — do not change the setting or backdrop.
6. ONLY replace the clothing/outfit with the described couture design.
7. Render fabrics realistically: silk sheen, chiffon drape, lace detail, beaded weight.
8. Honour ALL modesty requirements stated in the brief.
9. East African couture context — authentic, not Western editorial.`;

// Generate AI design versions for a request
router.post('/generate', requireAuth('admin'), async (req, res, next) => {
  try {
    const { requestId, versionId, prompt, styleDirection } = req.body;
    if (!requestId || !versionId || !prompt) {
      return res.status(400).json({ error: 'requestId, versionId, and prompt required' });
    }

    const request = await Request.findById(requestId);
    if (!request) return res.status(404).json({ error: 'Request not found' });

    // Always regenerate a fresh SAS URL from the stored key so it never expires before generation
    const { refreshUrl } = require('../services/storage');
    const photoUrl = request.photoFront?.key
      ? refreshUrl(request.photoFront.key)
      : request.photoFront?.url;
    if (!photoUrl) return res.status(400).json({ error: 'Client front photo required for generation' });

    await DesignVersion.findOneAndUpdate(
      { requestId, versionId },
      { requestId, versionId, prompt, styleDirection, status: 'pending' },
      { upsert: true, new: true }
    );

    const imageUrl = await generateCoutureImage({
      prompt,
      systemPrompt: COUTURE_SYSTEM_PROMPT,
      photoUrl,
    });

    let finalUrl = imageUrl;
    let finalKey = null;
    // Persist to Azure Blob — handles both data:image/jpeg;base64,... and https:// URLs
    if (imageUrl && !imageUrl.includes('placehold.co')) {
      try {
        let buffer;
        if (imageUrl.startsWith('data:')) {
          const b64 = imageUrl.split(',')[1];
          buffer = Buffer.from(b64, 'base64');
        } else {
          const imgRes = await fetch(imageUrl);
          buffer = Buffer.from(await imgRes.arrayBuffer());
        }
        const stored = await uploadFile(buffer, {
          folder: `sifabora/generated/${requestId}`,
          contentType: 'image/jpeg',
          ext: '.jpg',
        });
        finalUrl = stored.url;
        finalKey = stored.key;
      } catch (storeErr) {
        console.warn('Failed to persist generated image to Blob:', storeErr.message);
        // Do not store raw base64 in DB — it's too large and won't survive page reload
        finalUrl = null;
      }
    }

    const version = await DesignVersion.findOneAndUpdate(
      { requestId, versionId },
      { generatedImageUrl: finalUrl, generatedImageKey: finalKey, status: 'generated' },
      { new: true }
    );

    await Request.findByIdAndUpdate(requestId, { status: 'In Review' });

    res.json({ versionId, generatedImageUrl: finalUrl, version });
  } catch (err) { next(err); }
});

// Compose prompt with AI (expand/enhance via Azure OpenAI gpt-4o)
router.post('/compose', requireAuth('admin'), async (req, res, next) => {
  try {
    const { brief, versionId, extraStyle } = req.body;

    const { AzureOpenAI } = require('openai');
    const client = new AzureOpenAI({
      endpoint: process.env.AZURE_OPENAI_ENDPOINT,
      apiKey: process.env.AZURE_OPENAI_KEY,
      apiVersion: process.env.AZURE_OPENAI_API_VERSION || '2024-08-01-preview',
      deployment: process.env.AZURE_OPENAI_DEPLOYMENT || 'gpt-4o',
    });

    const response = await client.chat.completions.create({
      model: process.env.AZURE_OPENAI_DEPLOYMENT || 'gpt-4o',
      max_tokens: 600,
      messages: [
        { role: 'system', content: COUTURE_SYSTEM_PROMPT },
        {
          role: 'user',
          content: `Compose a detailed image-generation prompt for version ${versionId} of this couture design brief:

Brief: ${JSON.stringify(brief, null, 2)}
Extra style direction: ${extraStyle || 'none'}

Version rules:
- A = classic elegant
- B = bold statement
- C = modern/high-fashion

Return ONLY the prompt text, no explanation.`,
        },
      ],
    });

    res.json({ prompt: response.choices[0].message.content });
  } catch (err) { next(err); }
});

// Save designer notes on a version (admin)
router.patch('/versions/:requestId/:versionId/notes', requireAuth('admin'), async (req, res, next) => {
  try {
    const { requestId, versionId } = req.params;
    const { designerNotes, fitNotes, productionNotes } = req.body;
    const version = await DesignVersion.findOneAndUpdate(
      { requestId, versionId },
      { designerNotes, fitNotes, productionNotes },
      { new: true, upsert: true }
    );
    res.json(version);
  } catch (err) { next(err); }
});

module.exports = router;
