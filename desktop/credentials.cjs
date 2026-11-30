// Shared OS-protected storage. Credentials never enter SQLite or backups.
const { readFileSync, writeFileSync, renameSync, unlinkSync, existsSync, mkdirSync, statSync } = require('node:fs');
const { dirname } = require('node:path');
const { randomUUID } = require('node:crypto');

class ProtectedVault {
  constructor(file, safeStorage, platform = process.platform, options = {}) {
    this.file = file; this.crypto = safeStorage; this.platform = platform; this.generation = 0;
    this.validate = options.validate || (value => value);
    this.encode = options.encode || JSON.stringify; this.decode = options.decode || JSON.parse;
    this.missing = options.missing || 'Connect this provider in Settings → Sources first.';
    this.unreadable = options.unreadable || 'The saved credentials could not be unlocked. Reconnect this provider in Settings → Sources.';
  }
  configured() { return existsSync(this.file); }
  async available() {
    if (!['darwin', 'win32'].includes(this.platform) || !await this.crypto.isAsyncEncryptionAvailable()) {
      throw new Error('Secure credential storage is unavailable. Unlock your computer’s credential store and try again.');
    }
  }
  async save(value, signal) {
    const generation = this.generation;
    await this.available();
    const encrypted = await this.crypto.encryptStringAsync(this.encode(this.validate(value)));
    if (signal?.aborted || generation !== this.generation) throw new Error('Request canceled.');
    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 });
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temporary, encrypted, { mode: 0o600, flag: 'wx' });
      renameSync(temporary, this.file);
    } finally { if (existsSync(temporary)) unlinkSync(temporary); }
  }
  async read() {
    const generation = this.generation;
    if (!this.configured()) throw new Error(this.missing);
    await this.available();
    try {
      if (statSync(this.file).size > 32768) throw new Error();
      const decrypted = await this.crypto.decryptStringAsync(readFileSync(this.file));
      if (generation !== this.generation) throw new Error();
      const value = this.validate(this.decode(decrypted.result));
      if (decrypted.shouldReEncrypt) await this.save(value);
      return value;
    } catch { throw new Error(this.unreadable); }
  }
  remove() { this.generation++; if (this.configured()) unlinkSync(this.file); }
}
module.exports = { ProtectedVault };
