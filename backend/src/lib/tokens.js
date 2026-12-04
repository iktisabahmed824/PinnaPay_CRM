const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');

const ISSUER = 'pinnapay-crm';

function signAccessToken(user) {
  return jwt.sign({ sub: user.id, role: user.roleKey }, config.jwtSecret, {
    expiresIn: config.accessTokenTtl,
    issuer: ISSUER,
  });
}

function verifyAccessToken(token) {
  return jwt.verify(token, config.jwtSecret, { issuer: ISSUER, algorithms: ['HS256'] });
}

function newRefreshToken() {
  return crypto.randomBytes(48).toString('base64url');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

module.exports = { signAccessToken, verifyAccessToken, newRefreshToken, hashToken };
