import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { MemoryStore } from './memory.js';
import { encryptField, decryptField } from '../security/field-crypto.js';

const SCHEMA_VERSION = 1;
const ARRAY_KEYS = [
  'users','sessions','learners','assignments','lessons','highlights','payments','ledger',
  'agreements','documents','assessments','reports','packages','applications','contacts',
  'availabilityRules','availabilityBlocks','bookingRequests','websiteAgreements','audit'
];
const MUTATING_METHODS = new Set([
  'createUser','saveSession','saveMfaChallenge','addAudit','createLearner','createAssignment',
  'createLesson','updateLesson','createBookingRequest','updateBookingRequest','approveBookingRequest',
  'saveHighlight','createPackage','recordPayment','updatePayment','replaceLedger','createAssessment',
  'createReport','updateReport','createAgreement','saveAgreement','createDocument','createApplication',
  'updateApplication','saveAvailabilityRule','deleteAvailabilityRule','createAvailabilityBlock',
  'deleteAvailabilityBlock','createWebsiteAgreement','updateWebsiteAgreement','createContact'
]);

function defaultSqlitePath(env = process.env) {
  const home = env.HOME || os.homedir();
  return path.join(home, 'private', 'targettutors.co.za', 'target-tutors.sqlite');
}

function ensurePrivateDirectory(filePath) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(dir, 0o700); } catch {}
}

export class SqliteStore extends MemoryStore {
  constructor({ filePath, encryptionKey }) {
    super();
    if (!encryptionKey || String(encryptionKey).length < 32) {
      throw new Error('sqlite_requires_portal_encryption_key');
    }
    this.storageKind = 'sqlite';
    this.filePath = path.resolve(filePath);
    this.encryptionKey = String(encryptionKey);
    this._depth = 0;
    this._writeTail = Promise.resolve();

    ensurePrivateDirectory(this.filePath);
    this.db = new DatabaseSync(this.filePath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;
      PRAGMA secure_delete = ON;
      CREATE TABLE IF NOT EXISTS tt_store_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        schema_version INTEGER NOT NULL,
        payload BLOB NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
    try { fs.chmodSync(this.filePath, 0o600); } catch {}

    const row = this.db.prepare('SELECT id FROM tt_store_state WHERE id = 1').get();
    if (!row) this._persistCurrent();
    else this._loadCurrent();
  }

  static fromEnv(env = process.env) {
    return new SqliteStore({
      filePath: env.SQLITE_PATH || defaultSqlitePath(env),
      encryptionKey: env.PORTAL_ENCRYPTION_KEY
    });
  }

  _snapshot() {
    const out = { schemaVersion: SCHEMA_VERSION };
    for (const key of ARRAY_KEYS) out[key] = Array.isArray(this[key]) ? this[key] : [];
    out.mfaChallenges = [...this.mfaChallenges.entries()];
    return out;
  }

  _hydrate(state) {
    const source = state && typeof state === 'object' ? state : {};
    for (const key of ARRAY_KEYS) this[key] = Array.isArray(source[key]) ? source[key] : [];
    this.mfaChallenges = new Map(Array.isArray(source.mfaChallenges) ? source.mfaChallenges : []);
  }

  _loadCurrent() {
    const row = this.db.prepare('SELECT schema_version AS schemaVersion, payload FROM tt_store_state WHERE id = 1').get();
    if (!row) return this._hydrate({});
    try {
      const state = decryptField(row.payload, this.encryptionKey);
      if (!state || Number(state.schemaVersion || row.schemaVersion) > SCHEMA_VERSION) {
        throw new Error('unsupported_sqlite_store_version');
      }
      this._hydrate(state);
    } catch (err) {
      const e = new Error('sqlite_data_unreadable_check_encryption_key_and_file_integrity');
      e.cause = err;
      throw e;
    }
  }

  _persistCurrent() {
    const payload = encryptField(this._snapshot(), this.encryptionKey);
    const now = Date.now();
    this.db.prepare(`
      INSERT INTO tt_store_state (id, schema_version, payload, updated_at)
      VALUES (1, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        schema_version = excluded.schema_version,
        payload = excluded.payload,
        updated_at = excluded.updated_at
    `).run(SCHEMA_VERSION, payload, now);
  }

  async _withRead(fn) {
    if (this._depth > 0) return fn();
    await this._writeTail;
    this._loadCurrent();
    this._depth += 1;
    try { return await fn(); }
    finally { this._depth -= 1; }
  }

  async _withWrite(fn) {
    if (this._depth > 0) return fn();
    const execute = async () => {
      this.db.exec('BEGIN IMMEDIATE');
      this._depth += 1;
      try {
        this._loadCurrent();
        const result = await fn();
        this._persistCurrent();
        this.db.exec('COMMIT');
        return result;
      } catch (err) {
        try { this.db.exec('ROLLBACK'); } catch {}
        throw err;
      } finally {
        this._depth -= 1;
      }
    };
    const op = this._writeTail.then(execute, execute);
    this._writeTail = op.then(() => undefined, () => undefined);
    return op;
  }

  async flush() { await this._writeTail; }
  close() { this.db.close(); }
}

for (const name of Object.getOwnPropertyNames(MemoryStore.prototype)) {
  if (name === 'constructor' || typeof MemoryStore.prototype[name] !== 'function') continue;
  const original = MemoryStore.prototype[name];
  SqliteStore.prototype[name] = MUTATING_METHODS.has(name)
    ? async function (...args) { return this._withWrite(() => original.apply(this, args)); }
    : async function (...args) { return this._withRead(() => original.apply(this, args)); };
}

export { defaultSqlitePath };
