/**
 * vault.js — Core vault operations: encrypt/decrypt/store secrets
 */

'use strict';

const crypto  = require('crypto');
const fs      = require('fs');
const path    = require('path');
const os      = require('os');

const ALGORITHM = 'aes-256-gcm';
const KEY_LEN   = 32;   // 256-bit
const IV_LEN    = 12;   // 96-bit IV for GCM
const TAG_LEN   = 16;   // 128-bit auth tag

class Vault {
  /**
   * @param {Object} opts
   * @param {string} opts.vaultDir   - Directory holding .vault files
   * @param {string} opts.configDir  - Directory for config/log
   */
  constructor(opts = {}) {
    this.vaultDir  = opts.vaultDir  || path.join(os.homedir(), '.config', 'vaultree', 'vault');
    this.configDir = opts.configDir || path.join(os.homedir(), '.config', 'vaultree');
    this.activeVault = null;   // path to currently unlocked vault
    this.masterKey = null;      // derived 256-bit key
    this.auditLog  = path.join(this.configDir, 'audit.log');
  }

  // -------------------------------------------------------------------------
  // Key derivation (PBKDF2)
  // -------------------------------------------------------------------------

  /**
   * Derive a 256-bit key from password + vault salt
   * @param {string} password
   * @param {Buffer} salt - 32-byte random salt stored in vault header
   * @returns {Buffer}
   */
  _deriveKey(password, salt) {
    return crypto.pbkdf2Sync(password, salt, 600_000, KEY_LEN, 'sha512');
  }

  // -------------------------------------------------------------------------
  // Vault lifecycle
  // -------------------------------------------------------------------------

  /**
   * Create a new vault (interactive — call after prompting for name + password)
   * @param {string} vaultName
   * @param {string} password
   */
  create(vaultName, password) {
    const vaultPath = path.join(this.vaultDir, `${vaultName}.vault`);
    if (fs.existsSync(vaultPath)) {
      throw new Error(`Vault "${vaultName}" already exists.`);
    }

    const salt    = crypto.randomBytes(32);
    const key     = this._deriveKey(password, salt);
    const iv      = crypto.randomBytes(IV_LEN);
    const cipher  = crypto.createCipheriv(ALGORITHM, key, iv);

    // Vault format: salt (32) + iv (12) + ciphertext + authTag (16)
    const emptyData = Buffer.from(JSON.stringify({ version: 1, entries: [] }));
    const encrypted = Buffer.concat([cipher.update(emptyData), cipher.final()]);
    const tag       = cipher.getAuthTag();

    const vaultBuf = Buffer.concat([salt, iv, encrypted, tag]);
    fs.writeFileSync(vaultPath, vaultBuf, { mode: 0o600 });
    this._audit('CREATE', vaultName, null);
    return vaultPath;
  }

  /**
   * Unlock a vault and hold the derived key in memory.
   * @param {string} vaultName
   * @param {string} password
   * @returns {boolean} true on success
   */
  unlock(vaultName, password) {
    const vaultPath = path.join(this.vaultDir, `${vaultName}.vault`);
    if (!fs.existsSync(vaultPath)) {
      throw new Error(`Vault "${vaultName}" not found.`);
    }

    const raw = fs.readFileSync(vaultPath);
    if (raw.length < 32 + IV_LEN + TAG_LEN) {
      throw new Error('Vault file is corrupted or too small.');
    }

    const salt = raw.subarray(0, 32);
    const iv   = raw.subarray(32, 32 + IV_LEN);
    const tag  = raw.subarray(raw.length - TAG_LEN);
    const ct   = raw.subarray(32 + IV_LEN, raw.length - TAG_LEN);

    const key = this._deriveKey(password, salt);
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);

    let plaintext;
    try {
      plaintext = Buffer.concat([decipher.update(ct), decipher.final()]);
    } catch {
      throw new Error('Invalid password or corrupted vault.');
    }

    this.masterKey  = key;
    this.activeVault = vaultPath;
    this._audit('UNLOCK', vaultName, null);
    return true;
  }

  /** Lock the active vault, wipe key from memory */
  lock() {
    if (this.activeVault) {
      const name = path.basename(this.activeVault, '.vault');
      this._audit('LOCK', name, null);
    }
    if (this.masterKey) {
      this.masterKey.fill(0);  // wipe key material
    }
    this.masterKey  = null;
    this.activeVault = null;
  }

  get activeName() {
    if (!this.activeVault) return null;
    return path.basename(this.activeVault, '.vault');
  }

  // -------------------------------------------------------------------------
  // Secret CRUD
  // -------------------------------------------------------------------------

  /** List all vault names (without decrypting) */
  listVaults() {
    return fs.readdirSync(this.vaultDir)
      .filter(f => f.endsWith('.vault'))
      .map(f => f.replace('.vault', ''));
  }

  /** Load entries from the active vault */
  _loadEntries() {
    this._requireUnlocked();
    const raw  = fs.readFileSync(this.activeVault);
    const salt = raw.subarray(0, 32);
    const iv   = raw.subarray(32, 32 + IV_LEN);
    const tag  = raw.subarray(raw.length - TAG_LEN);
    const ct   = raw.subarray(32 + IV_LEN, raw.length - TAG_LEN);

    const decipher = crypto.createDecipheriv(ALGORITHM, this.masterKey, iv);
    decipher.setAuthTag(tag);
    const pt = Buffer.concat([decipher.update(ct), decipher.final()]);
    return JSON.parse(pt.toString('utf8'));
  }

  /** Persist entries back to the active vault (re-encrypts with fresh IV) */
  _reEncrypt(data) {
    this._requireUnlocked();
    // Keep the original salt from the vault header so password still works
    const origSalt = fs.readFileSync(this.activeVault).subarray(0, 32);
    const iv       = crypto.randomBytes(IV_LEN);
    const cipher   = crypto.createCipheriv(ALGORITHM, this.masterKey, iv);
    const plainBuf = Buffer.from(JSON.stringify(data), 'utf8');
    const encrypted = Buffer.concat([cipher.update(plainBuf), cipher.final()]);
    const tag = cipher.getAuthTag();
    const vaultBuf = Buffer.concat([origSalt, iv, encrypted, tag]);
    fs.writeFileSync(this.activeVault, vaultBuf, { mode: 0o600 });
  }

  _requireUnlocked() {
    if (!this.masterKey || !this.activeVault) {
      throw new Error('Vault is locked. Run "vaultree unlock <name>".');
    }
  }

  /**
   * Add a secret entry
   * @param {string} key   - entry name (e.g. "github-token")
   * @param {string} value - secret value
   * @param {Object} opts  - { tags: [], note: '', ttl: null }
   */
  set(key, value, opts = {}) {
    const data = this._loadEntries();
    const entry = {
      key,
      value,
      tags:    opts.tags  || [],
      note:    opts.note  || '',
      created: new Date().toISOString(),
      updated: new Date().toISOString(),
      ttl:     opts.ttl   || null,   // ISO timestamp or null
    };

    const existing = data.entries.findIndex(e => e.key === key);
    if (existing >= 0) {
      data.entries[existing] = { ...data.entries[existing], ...entry, updated: new Date().toISOString() };
    } else {
      data.entries.push(entry);
    }

    this._reEncrypt(data);
    this._audit('SET', this.activeName, key);
    return entry;
  }

  /** Retrieve a secret by key */
  get(key) {
    const data = this._loadEntries();
    const entry = data.entries.find(e => e.key === key);
    if (!entry) return null;

    // Check TTL
    if (entry.ttl && new Date(entry.ttl) < new Date()) {
      this.delete(key);
      return null;
    }

    this._audit('GET', this.activeName, key);
    return entry;
  }

  /** Delete a secret by key */
  delete(key) {
    const data = this._loadEntries();
    const idx  = data.entries.findIndex(e => e.key === key);
    if (idx < 0) return false;

    data.entries.splice(idx, 1);
    this._reEncrypt(data);
    this._audit('DELETE', this.activeName, key);
    return true;
  }

  /** List all secret keys (not values) */
  list() {
    const data = this._loadEntries();
    return data.entries
      .filter(e => !e.ttl || new Date(e.ttl) > new Date())
      .map(e => ({ key: e.key, tags: e.tags, note: e.note, created: e.created, ttl: e.ttl }));
  }

  /** Export all secrets as KEY=VALUE lines (for env file usage) */
  exportEnv() {
    const data = this._loadEntries();
    return data.entries
      .filter(e => !e.ttl || new Date(e.ttl) > new Date())
      .map(e => `${e.key}=${e.value}`)
      .join('\n');
  }

  // -------------------------------------------------------------------------
  // Audit log
  // -------------------------------------------------------------------------

  _audit(action, vault, secret) {
    const entry = {
      ts:     new Date().toISOString(),
      action,
      vault,
      secret: secret || null,
      pid:    process.pid,
      user:   os.userInfo().username,
    };
    const line = JSON.stringify(entry) + '\n';
    fs.appendFileSync(this.auditLog, line, { mode: 0o600 });
  }
}

module.exports = { Vault };
