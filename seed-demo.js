/**
 * Demo seed — builds a complete user journey end-to-end using real AI.
 *
 * Creates:
 *   - A demo client (Amara Osei)
 *   - A realistic design brief (Nairobi Gala, emerald silk gown)
 *   - 3 AI-generated couture concepts via GPT-4o prompt compose + FLUX.1-Kontext-pro
 *
 * Run: node seed-demo.js
 * Prints the client preview URL and admin workspace URL when done.
 */

require('dotenv').config();
const mongoose = require('mongoose');
const { AzureOpenAI } = require('openai');
const fetch = require('node-fetch');
const FormData = require('form-data');

const User = require('./models/User');
const Request = require('./models/Request');
const DesignVersion = require('./models/DesignVersion');
const { uploadFile } = require('./services/storage');

// ─── Demo brief ──────────────────────────────────────────────────────────────

const DEMO_CLIENT = {
  name: 'Amara Osei',
  phone: '+254712000001',
  role: 'client',
};

const DEMO_BRIEF = {
  occasion: 'Gala',
  eventDate: new Date('2026-08-15'),
  eventLocation: 'Nairobi, Radisson Blu Hotel',
  gender: 'Female',

  outfitType: 'A-Line Dress',
  budget: 'KES 120,000 – 150,000',
  timeline: '3–4 weeks',
  notes: 'I want something that feels powerful but graceful — like I own the room the moment I walk in. Inspired by East African royalty but with a modern twist.',
  doNotWant: 'No excessive ruffles, no off-shoulder styles',
  modesty: 'Sleeves to elbow, hemline to floor',

  height: '168',
  weight: '68',
  bust: '92',
  waist: '76',
  hips: '100',
  size: '14',
  bodyShape: 'Hourglass',
  fitPref: 'Fitted',

  fabric: 'Silk',
  pattern: 'Solid',
  color: '#2E8B57',
  colorName: 'Emerald Green',
  secondaryColor: '#C9A84C',
  secondaryColorName: 'Gold',
  fabricNotes: 'Prefer duchess satin or heavy silk — should hold structure. Gold beadwork or embroidery on neckline and cuffs.',
};

// ─── Demo client photo ───────────────────────────────────────────────────────
// Full-body portrait of a young Black woman — FLUX Kontext edits endpoint
// (api-version 2025-04-01-preview) will keep her identical and only swap the outfit.
const DEMO_PHOTO_URL = 'https://www.shutterstock.com/image-photo/young-black-woman-posing-full-600nw-534175828.jpg';

// ─── Couture prompt utilities (ported from client utils) ─────────────────────

function composeCouturePromptLocal(brief, versionId, extraStyle = '') {
  const versionDirections = {
    A: 'Classic Elegant — refined silhouette, timeless construction, understated luxury.',
    B: 'Bold Statement — confident, expressive, architectural. Stronger detail, defined structure.',
    C: 'Modern High-Fashion — contemporary Nairobi couture aesthetic, unexpected detail.',
  };
  const direction = versionDirections[versionId];

  return [
    `VERSION ${versionId} — ${direction}`,
    '',
    `Client: ${brief.name || 'Client'}`,
    `Gender: ${brief.gender}`,
    `Body Shape: ${brief.bodyShape}`,
    `Fit: ${brief.fitPref}`,
    `Height: ${brief.height}cm`,
    '',
    `Occasion: ${brief.occasion} at ${brief.eventLocation}`,
    '',
    `Outfit Type: ${brief.outfitType}`,
    `Fabric: ${brief.fabric}`,
    `Primary Colour: ${brief.colorName}`,
    `Secondary Colour: ${brief.secondaryColorName}`,
    '',
    `Vision: ${brief.notes}`,
    `Avoid: ${brief.doNotWant}`,
    `Modesty: ${brief.modesty}`,
    `Fabric Notes: ${brief.fabricNotes}`,
    '',
    extraStyle ? `Extra: ${extraStyle}` : '',
    '',
    'preserveFace: true',
    'preserveBody: true',
    'style: photorealistic fashion photography',
    'lighting: professional studio, soft and even',
  ].filter(l => l !== null).join('\n').trim();
}

// ─── AI compose via Azure OpenAI ─────────────────────────────────────────────

async function composeWithAI(brief, versionId) {
  const client = new AzureOpenAI({
    endpoint: process.env.AZURE_OPENAI_ENDPOINT,
    apiKey: process.env.AZURE_OPENAI_KEY,
    apiVersion: process.env.AZURE_OPENAI_API_VERSION || '2024-08-01-preview',
    deployment: process.env.AZURE_OPENAI_DEPLOYMENT || 'gpt-4o',
  });

  const basePrompt = composeCouturePromptLocal(brief, versionId);

  const response = await client.chat.completions.create({
    model: process.env.AZURE_OPENAI_DEPLOYMENT || 'gpt-4o',
    max_tokens: 500,
    messages: [
      {
        role: 'system',
        content: [
          'You are the AI design engine for Angel Sifabora Couture, a Nairobi luxury couture house.',
          'You write prompts for FLUX.1-Kontext-pro, which changes ONLY the clothing in a source photo.',
          'ALWAYS start with: "Keep this exact person unchanged — same face, same hairstyle, same hair color, same skin tone, same pose, same background. Only replace the clothing with:"',
          'ONLY describe the garment: style, fabric, colour, embellishments, fit, silhouette, sleeve length, neckline.',
          'DO NOT describe lighting, setting, or background changes — keep everything as it is in the source photo.',
          'DO NOT mention hair, makeup, accessories, or anything other than the garment itself.',
          'Keep language tasteful and professional.',
          'Output: one short paragraph only — no titles, no headings.',
        ].join('\n'),
      },
      {
        role: 'user',
        content: `Write a FLUX.1-Kontext img2img prompt for this couture brief:\n\n${basePrompt}`,
      },
    ],
  });

  return response.choices[0].message.content.trim();
}

// ─── Image generation via FLUX.1-Kontext-pro ─────────────────────────────────

async function generateImage(prompt, photoUrl) {
  const BASE = process.env.AZURE_AI_FOUNDRY_ENDPOINT;
  const KEY = process.env.AZURE_AI_FOUNDRY_KEY;
  const DEPLOYMENT = process.env.AZURE_AI_FLUX_DEPLOYMENT || 'flux-kontext-pro';

  if (photoUrl) {
    // True img2img via /images/edits — requires api-version 2025-04-01-preview
    const buf = Buffer.from(await (await fetch(photoUrl)).arrayBuffer());
    const form = new FormData();
    form.append('prompt', prompt);
    form.append('n', '1');
    form.append('size', '1024x1024');
    form.append('response_format', 'b64_json');
    form.append('image', buf, { filename: 'client.jpg', contentType: 'image/jpeg' });

    const res = await fetch(`${BASE}/openai/deployments/${DEPLOYMENT}/images/edits?api-version=2025-04-01-preview`, {
      method: 'POST',
      headers: { 'api-key': KEY, ...form.getHeaders() },
      body: form,
    });

    if (res.ok) {
      const data = await res.json();
      const b64 = data.data?.[0]?.b64_json;
      if (b64) return `data:image/jpeg;base64,${b64}`;
    }
    const errTxt = await res.text().catch(() => '');
    console.warn('  img2img failed:', res.status, errTxt.slice(0, 100));
  }

  // Text-to-image fallback
  const res = await fetch(`${BASE}/openai/deployments/${DEPLOYMENT}/images/generations?api-version=2024-05-01-preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api-key': KEY },
    body: JSON.stringify({ prompt, n: 1, size: '1024x1024', response_format: 'b64_json' }),
  });
  if (!res.ok) throw new Error(`FLUX failed (${res.status}): ${await res.text()}`);
  const data = await res.json();
  const b64 = data.data?.[0]?.b64_json;
  if (!b64) throw new Error('No image in response');
  return `data:image/jpeg;base64,${b64}`;
}

// ─── Persist image to Azure Blob ─────────────────────────────────────────────

async function persistImage(dataUri, requestId, versionId) {
  const b64 = dataUri.split(',')[1];
  const buffer = Buffer.from(b64, 'base64');
  return uploadFile(buffer, {
    folder: `sifabora/generated/${requestId}`,
    contentType: 'image/jpeg',
    ext: '.jpg',
  });
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log('\n🌿 Sifabora Demo Seed\n' + '─'.repeat(50));

  await mongoose.connect(process.env.COSMOS_URI, {
    dbName: process.env.DB_NAME,
    tls: true,
    retryWrites: false,
  });
  console.log('✓ Connected to Azure Cosmos DB');

  // ── 1. Upsert demo client ──
  let client = await User.findOne({ phone: DEMO_CLIENT.phone });
  if (!client) {
    client = await User.create(DEMO_CLIENT);
    console.log('✓ Demo client created:', client.name);
  } else {
    console.log('✓ Demo client exists:', client.name);
  }

  // ── 2. Remove any previous demo request ──
  const oldRequestIds = await Request.find({ clientId: client._id }).distinct('_id');
  await DesignVersion.deleteMany({ requestId: { $in: oldRequestIds } });
  await Request.deleteMany({ clientId: client._id });

  // ── 3. Upload demo client photo (with retries) ──
  console.log('\n⬆  Uploading demo client photo...');
  let photoFront = { url: DEMO_PHOTO_URL, key: '' };
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(DEMO_PHOTO_URL, { timeout: 15000 });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      const stored = await uploadFile(buf, {
        folder: `sifabora/demo-client/${client._id}`,
        contentType: 'image/jpeg',
        ext: '.jpg',
      });
      photoFront = stored;
      console.log('✓ Client photo stored in Azure Blob');
      break;
    } catch (e) {
      if (attempt < 3) {
        process.stdout.write(`  Attempt ${attempt} failed, retrying...`);
        await new Promise(r => setTimeout(r, 2000));
      } else {
        console.warn(`\n  Photo upload failed after 3 attempts: ${e.message}`);
        console.warn('  Using source URL as fallback — img2img may not work correctly');
      }
    }
  }

  // ── 4. Create design request ──
  const request = await Request.create({
    clientId: client._id,
    ...DEMO_BRIEF,
    photoFront,
    consentGiven: true,
    consentAt: new Date(),
    status: 'In Review',
  });
  console.log('\n✓ Design request created:', request.ref);

  const SAFE_FALLBACK = {
    A: `Keep this exact person unchanged — same face, same hairstyle, same hair color, same skin tone, same pose, same background. Only replace the clothing with: an elegant floor-length emerald green silk A-line couture gown, gold embroidery trim on the neckline and cuffs, long fitted sleeves, structured bodice. Luxury East African fashion.`,
    B: `Keep this exact person unchanged — same face, same hairstyle, same hair color, same skin tone, same pose, same background. Only replace the clothing with: a bold floor-length emerald duchess satin couture gown, structured gold-beaded neckline, long sleeves, architectural silhouette. East African haute couture.`,
    C: `Keep this exact person unchanged — same face, same hairstyle, same hair color, same skin tone, same pose, same background. Only replace the clothing with: a contemporary floor-length emerald silk couture gown, geometric gold embroidery at neckline and hem, long sleeves, clean modern silhouette. Contemporary Nairobi couture.`,
  };

  // ── 5. Generate A, B, C versions ──
  for (const versionId of ['A', 'B', 'C']) {
    const labels = { A: 'Classic Elegant', B: 'Bold Statement', C: 'Modern High-Fashion' };
    console.log(`\n✦ Version ${versionId} — ${labels[versionId]}`);

    // Short pause to avoid rate-limiting between versions
    if (versionId !== 'A') await new Promise(r => setTimeout(r, 3000));

    // Compose prompt with GPT-4o
    process.stdout.write('  Composing prompt with GPT-4o...');
    let prompt;
    try {
      prompt = await composeWithAI({ ...DEMO_BRIEF, name: DEMO_CLIENT.name }, versionId);
      console.log(' done');
    } catch (e) {
      prompt = composeCouturePromptLocal({ ...DEMO_BRIEF, name: DEMO_CLIENT.name }, versionId);
      console.log(' fallback to local compose');
    }

    // Generate image with FLUX — on content filter error use safe fallback prompt
    process.stdout.write('  Generating image with FLUX.1-Kontext-pro...');
    let imageUrl, imageKey;
    try {
      let dataUri;
      try {
        dataUri = await generateImage(prompt, photoFront.url);
      } catch (fluxErr) {
        if (fluxErr.message.includes('Content rejected') || fluxErr.message.includes('400')) {
          process.stdout.write(' (content filter — using safe prompt)...');
          dataUri = await generateImage(SAFE_FALLBACK[versionId], photoFront.url);
        } else {
          throw fluxErr;
        }
      }
      process.stdout.write(' storing...');
      const stored = await persistImage(dataUri, request._id, versionId);
      imageUrl = stored.url;
      imageKey = stored.key;
      console.log(' done');
    } catch (e) {
      imageUrl = null;
      imageKey = null;
      console.log('\n  Generation failed:', e.message);
    }

    // Save version
    await DesignVersion.findOneAndUpdate(
      { requestId: request._id, versionId },
      {
        requestId: request._id,
        versionId,
        prompt,
        styleDirection: labels[versionId],
        generatedImageUrl: imageUrl,
        generatedImageKey: imageKey,
        status: imageUrl ? 'sent' : 'pending',
      },
      { upsert: true, new: true }
    );
  }

  // ── 6. Mark request as Awaiting Feedback ──
  await Request.findByIdAndUpdate(request._id, { status: 'Awaiting Feedback' });

  // ── Summary ──────────────────────────────────────────────────────────────────
  const BASE_URL = process.env.CLIENT_ORIGIN || 'http://localhost:3000';
  console.log('\n' + '─'.repeat(50));
  console.log('Demo seed complete!\n');
  console.log('CLIENT PREVIEW (share this link with the client):');
  console.log(`  ${BASE_URL}/preview/${request._id}\n`);
  console.log('ADMIN WORKSPACE (open to see generated designs):');
  console.log(`  ${BASE_URL}/admin/workspace/${request._id}\n`);
  console.log('ADMIN DASHBOARD:');
  console.log(`  ${BASE_URL}/admin/dashboard\n`);
  console.log('Admin login:  angel@sifabora.com  /  couture2026');
  console.log('─'.repeat(50) + '\n');

  await mongoose.disconnect();
}

main().catch(err => {
  console.error('\nSeed failed:', err.message);
  process.exit(1);
});
