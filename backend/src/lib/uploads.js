const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config');
const { badRequest } = require('./errors');

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // same 2MB limit as the frontend

// Check the real file bytes, not just the declared type.
const SIGNATURES = [
  { ext: 'png', mime: 'image/png', test: b => b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: 'jpg', mime: 'image/jpeg', test: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'gif', mime: 'image/gif', test: b => b.slice(0, 4).toString('ascii') === 'GIF8' },
  { ext: 'webp', mime: 'image/webp', test: b => b.slice(0, 4).toString('ascii') === 'RIFF' && b.slice(8, 12).toString('ascii') === 'WEBP' },
];

// Accepts "data:image/png;base64,...." (what the frontend FileReader produces),
// saves it under uploads/<folder>/ and returns its public URL path.
function saveDataUrlImage(dataUrl, folder) {
  const match = /^data:(image\/[a-z+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl || '');
  if (!match) throw badRequest('Image must be a base64 data URL (PNG, JPG, GIF or WEBP).');

  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length === 0) throw badRequest('Image is empty.');
  if (bytes.length > MAX_IMAGE_BYTES) throw badRequest('Please upload an image smaller than 2MB.');

  const kind = SIGNATURES.find(sig => sig.test(bytes));
  if (!kind) throw badRequest('Only PNG, JPG, GIF or WEBP images are allowed.');

  const dir = path.join(config.uploadsDir, folder);
  fs.mkdirSync(dir, { recursive: true });
  const fileName = `${crypto.randomUUID()}.${kind.ext}`;
  fs.writeFileSync(path.join(dir, fileName), bytes);
  return `/uploads/${folder}/${fileName}`;
}

// Delete a file previously returned by saveDataUrlImage (ignores other URLs).
function removeUpload(urlPath) {
  if (!urlPath || !urlPath.startsWith('/uploads/')) return;
  const full = path.resolve(config.uploadsDir, urlPath.slice('/uploads/'.length));
  if (!full.startsWith(path.resolve(config.uploadsDir) + path.sep)) return;
  fs.rm(full, { force: true }, () => {});
}

module.exports = { saveDataUrlImage, removeUpload, MAX_IMAGE_BYTES };
