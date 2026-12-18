import assert from 'node:assert/strict';
import test from 'node:test';
import bcrypt from 'bcryptjs';
import { authenticateStudentByFirstName } from '../server/services/studentAuthentication.js';

test('student authentication checks every same-name candidate and selects the password match', async () => {
  const password = 'Student-Password!2026';
  const matchingHash = await bcrypt.hash(password, 4);
  const otherHash = await bcrypt.hash('Different-Password!2026', 4);
  let queryText;
  let queryValues;
  const database = {
    async query(sql, values) {
      queryText = sql;
      queryValues = values;
      return {
        rows: [
          { id: 'first', password_hash: matchingHash, is_active: true },
          { id: 'second', password_hash: otherHash, is_active: true },
        ],
      };
    },
  };

  const result = await authenticateStudentByFirstName(database, '  ASTER  ', password);

  assert.equal(result.student.id, 'first');
  assert.equal(result.ambiguous, false);
  assert.match(queryText, /lower\(btrim\(first_name\)\) = lower\(\$1\)/);
  assert.deepEqual(queryValues, ['ASTER']);
});

test('student authentication rejects ambiguous matching passwords and inactive matches', async () => {
  const password = 'Student-Password!2026';
  const passwordHash = await bcrypt.hash(password, 4);
  const database = {
    async query() {
      return {
        rows: [
          { id: 'first', password_hash: passwordHash, is_active: true },
          { id: 'second', password_hash: passwordHash, is_active: true },
        ],
      };
    },
  };
  assert.deepEqual(
    await authenticateStudentByFirstName(database, 'Aster', password),
    { student: null, ambiguous: true },
  );

  database.query = async () => ({
    rows: [{ id: 'inactive', password_hash: passwordHash, is_active: false }],
  });
  assert.deepEqual(
    await authenticateStudentByFirstName(database, 'Aster', password),
    { student: null, ambiguous: false },
  );
});
