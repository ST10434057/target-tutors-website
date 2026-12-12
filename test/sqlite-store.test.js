import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { SqliteStore } from '../src/store/sqlite.js';

const KEY = 'k'.repeat(64);

test('SQLite store persists website data across reopen and encrypts state at rest', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tt-sqlite-'));
  const filePath = path.join(dir, 'target-tutors.sqlite');
  try {
    const first = new SqliteStore({ filePath, encryptionKey: KEY });
    const contact = await first.createContact({ name: 'Persistence Test Parent', email: 'persist@example.test', enquiry: 'Please call me.' });
    const app = await first.createApplication({ kind: 'student', email: 'persist@example.test', payload: { studentName: 'Test Learner' } });
    await first.createWebsiteAgreement({ id: 'agreement-test', details: { email: 'persist@example.test', childName: 'Test Learner' }, downloadTokenHash: 'hash', downloadExpiresAt: Date.now() + 60_000, signedAt: Date.now(), pdfStorageKey: 'agreement.pdf' });
    await first.addAudit({ action: 'test.write', entityType: 'test', entityId: contact.id });
    await first.flush();
    first.close();

    const raw = await fs.readFile(filePath);
    assert.equal(raw.includes(Buffer.from('persist@example.test')), false);
    assert.equal(raw.includes(Buffer.from('Test Learner')), false);

    const second = new SqliteStore({ filePath, encryptionKey: KEY });
    assert.equal((await second.listContacts()).length, 1);
    assert.equal((await second.listApplications()).find(x => x.id === app.id)?.payload.studentName, 'Test Learner');
    assert.equal((await second.getWebsiteAgreement('agreement-test'))?.details.email, 'persist@example.test');
    assert.equal(second.audit.length, 1);
    second.close();
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('SQLite store refuses the wrong encryption key', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tt-sqlite-key-'));
  const filePath = path.join(dir, 'target-tutors.sqlite');
  try {
    const first = new SqliteStore({ filePath, encryptionKey: KEY });
    await first.createContact({ name: 'Key Test', email: 'key@example.test', enquiry: 'Test' });
    await first.flush();
    first.close();
    assert.throws(() => new SqliteStore({ filePath, encryptionKey: 'z'.repeat(64) }), /sqlite_data_unreadable/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
