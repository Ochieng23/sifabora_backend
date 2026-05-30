const fetch = require('node-fetch');
const FormData = require('form-data');

const BASE = process.env.AZURE_AI_FOUNDRY_ENDPOINT;
const KEY = process.env.AZURE_AI_FOUNDRY_KEY;
const DEPLOYMENT = process.env.AZURE_AI_FLUX_DEPLOYMENT || 'flux-kontext-pro';
// 2025-04-01-preview is the version that exposes the /images/edits endpoint for FLUX Kontext
const EDIT_API = '2025-04-01-preview';
const GEN_API = '2024-05-01-preview';

async function urlToBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch image: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function generateCoutureImage({ prompt, systemPrompt, photoUrl }) {
  if (!BASE || !KEY) {
    return 'https://placehold.co/768x1024/1A1714/C9A84C?text=Configure+Azure+AI+Foundry';
  }

  const fullPrompt = systemPrompt ? `${systemPrompt}\n\n${prompt}` : prompt;

  if (photoUrl) {
    return generateWithPhoto(fullPrompt, photoUrl);
  }
  return generateTextToImage(fullPrompt);
}

// img2img via FLUX.1-Kontext /images/edits — requires api-version 2025-04-01-preview
async function generateWithPhoto(prompt, photoUrl) {
  const imgBuffer = await urlToBuffer(photoUrl);

  const form = new FormData();
  form.append('prompt', prompt);
  form.append('n', '1');
  form.append('size', '1024x1024');
  form.append('response_format', 'b64_json');
  form.append('image', imgBuffer, { filename: 'client.jpg', contentType: 'image/jpeg' });

  const url = `${BASE}/openai/deployments/${DEPLOYMENT}/images/edits?api-version=${EDIT_API}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'api-key': KEY, ...form.getHeaders() },
    body: form,
  });

  if (!res.ok) {
    const err = await res.text();
    console.warn('img2img failed, falling back to text-to-image:', err.slice(0, 200));
    return generateTextToImage(prompt);
  }

  const data = await res.json();
  const b64 = data.data?.[0]?.b64_json;
  if (!b64) throw new Error('No image in FLUX edits response');
  return `data:image/jpeg;base64,${b64}`;
}

// Text-to-image fallback (no source photo)
async function generateTextToImage(prompt) {
  const url = `${BASE}/openai/deployments/${DEPLOYMENT}/images/generations?api-version=${GEN_API}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api-key': KEY },
    body: JSON.stringify({ prompt, n: 1, size: '1024x1024', response_format: 'b64_json' }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`FLUX text-to-image failed (${res.status}): ${err.slice(0, 200)}`);
  }

  const data = await res.json();
  const b64 = data.data?.[0]?.b64_json;
  if (!b64) throw new Error('No image in FLUX generations response');
  return `data:image/jpeg;base64,${b64}`;
}

module.exports = { generateCoutureImage };
