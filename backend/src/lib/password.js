const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const config = require('../config');

// No look-alike characters (0/O, 1/l/I) so temp passwords are easy to read out.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

function hashPassword(plain) {
  return bcrypt.hash(plain, config.bcryptRounds);
}

function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

function generateTempPassword(length = 12) {
  let out = '';
  while (out.length < length) {
    for (const byte of crypto.randomBytes(length * 2)) {
      // reject bytes that would bias the distribution
      if (byte < 256 - (256 % ALPHABET.length)) out += ALPHABET[byte % ALPHABET.length];
      if (out.length === length) break;
    }
  }
  // guarantee at least one letter and one digit
  return /\d/.test(out) && /[a-z]/i.test(out) ? out : generateTempPassword(length);
}

// Returns an error message, or null when the password is acceptable.
function passwordProblem(plain) {
  if (typeof plain !== 'string' || plain.length < 10) return 'Password must be at least 10 characters.';
  if (plain.length > 128) return 'Password must be at most 128 characters.';
  if (!/[a-z]/i.test(plain) || !/\d/.test(plain)) return 'Password must contain at least one letter and one number.';
  return null;
}

// Used to keep login timing the same whether or not the email exists.
let dummyHash;
async function burnPasswordCheck(plain) {
  dummyHash = dummyHash || (await hashPassword('timing-equaliser-not-a-real-password'));
  await verifyPassword(plain, dummyHash);
}

module.exports = { hashPassword, verifyPassword, generateTempPassword, passwordProblem, burnPasswordCheck };
