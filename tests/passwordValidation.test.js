import assert from 'node:assert/strict';
import test from 'node:test';
import { passwordLengthError } from '../src/utils/passwordValidation.js';

test('rejects empty passwords', () => {
  assert.equal(passwordLengthError(''), 'Password is required.');
});

test('rejects passwords shorter than four characters', () => {
  assert.equal(passwordLengthError('Ab3'), 'Password must be at least 4 characters.');
});

test('accepts four- and eight-character passwords without composition requirements', () => {
  assert.equal(passwordLengthError('a1! '), '');
  assert.equal(passwordLengthError('Ab3!xY7?'), '');
});

test('rejects passwords longer than eight characters without truncating them', () => {
  assert.equal(passwordLengthError('Ab3!xY7?z'), 'Password must be no more than 8 characters.');
});