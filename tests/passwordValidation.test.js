import assert from 'node:assert/strict';
import test from 'node:test';
import { passwordLengthError } from '../src/utils/passwordValidation.js';

test('rejects empty passwords', () => {
  assert.equal(passwordLengthError(''), 'Password is required.');
});

test('rejects passwords shorter than twelve characters', () => {
  assert.equal(passwordLengthError('Ab3!long'), 'Password must be at least 12 characters.');
});

test('accepts longer passwords up to bcrypt’s UTF-8 byte limit without composition requirements', () => {
  assert.equal(passwordLengthError('Ab3!longpass'), '');
  assert.equal(passwordLengthError('a'.repeat(72)), '');
});

test('rejects passwords that exceed bcrypt’s UTF-8 byte limit', () => {
  assert.equal(passwordLengthError('é'.repeat(37)), 'Password must use no more than 72 UTF-8 bytes.');
});