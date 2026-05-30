const { BlobServiceClient, StorageSharedKeyCredential, generateBlobSASQueryParameters, BlobSASPermissions } = require('@azure/storage-blob');
const { randomBytes } = require('crypto');
const path = require('path');

const ACCOUNT_NAME = process.env.AZURE_STORAGE_ACCOUNT_NAME;
const ACCOUNT_KEY = process.env.AZURE_STORAGE_ACCOUNT_KEY;
const CONTAINER_NAME = process.env.AZURE_STORAGE_CONTAINER_NAME;

function getBlobServiceClient() {
  const cred = new StorageSharedKeyCredential(ACCOUNT_NAME, ACCOUNT_KEY);
  return new BlobServiceClient(`https://${ACCOUNT_NAME}.blob.core.windows.net`, cred);
}

function getBlobUrl(blobName, ttlDays = 7) {
  // Generate a signed (SAS) read URL — default 7-day TTL
  const cred = new StorageSharedKeyCredential(ACCOUNT_NAME, ACCOUNT_KEY);
  const expiresOn = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  const sasQuery = generateBlobSASQueryParameters(
    {
      containerName: CONTAINER_NAME,
      blobName,
      permissions: BlobSASPermissions.parse('r'),
      expiresOn,
    },
    cred
  ).toString();
  return `https://${ACCOUNT_NAME}.blob.core.windows.net/${CONTAINER_NAME}/${blobName}?${sasQuery}`;
}

async function uploadFile(buffer, options = {}) {
  const client = getBlobServiceClient();
  const container = client.getContainerClient(CONTAINER_NAME);

  const ext = options.ext || '.jpg';
  const folder = options.folder ? `${options.folder}/` : 'sifabora/';
  const blobName = `${folder}${randomBytes(16).toString('hex')}${ext}`;

  const blockBlob = container.getBlockBlobClient(blobName);
  await blockBlob.uploadData(buffer, {
    blobHTTPHeaders: { blobContentType: options.contentType || 'image/jpeg' },
  });

  const url = getBlobUrl(blobName);
  return { url, key: blobName };
}

async function deleteFile(key) {
  const client = getBlobServiceClient();
  const container = client.getContainerClient(CONTAINER_NAME);
  const blockBlob = container.getBlockBlobClient(key);
  await blockBlob.deleteIfExists();
}

// Generate a fresh SAS URL for an existing blob (call when URL is about to expire)
function refreshUrl(key) {
  return getBlobUrl(key);
}

// Re-sign all image references on a plain request object before sending to client
function freshenRequestUrls(doc) {
  if (!doc) return doc;
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  const imageFields = ['photoFront', 'photoSide', 'photoBack', 'fabricSwatchImg'];
  imageFields.forEach(f => {
    if (obj[f]?.key) obj[f].url = getBlobUrl(obj[f].key);
  });
  if (Array.isArray(obj.inspirationImages)) {
    obj.inspirationImages = obj.inspirationImages.map(img =>
      img?.key ? { ...img, url: getBlobUrl(img.key) } : img
    );
  }
  return obj;
}

// Re-sign a design version's generatedImageUrl using its stored blob key
function freshenVersionUrl(doc) {
  if (!doc) return doc;
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  if (obj.generatedImageKey) {
    obj.generatedImageUrl = getBlobUrl(obj.generatedImageKey);
  }
  return obj;
}

module.exports = { uploadFile, deleteFile, refreshUrl, freshenRequestUrls, freshenVersionUrl };
