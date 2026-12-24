import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deviceWhat, deviceWho, isPin } from './devices.ts';

test('a device is told by whose it is and what it runs on', () => {
  const names = { u1: 'Ηλέκτρα' };
  assert.equal(deviceWho({ kind: 'kid', userId: 'u1' }, names), 'Ηλέκτρα');
  assert.equal(deviceWho({ kind: 'shared' }, names), 'Όλα τα παιδιά');
  assert.equal(deviceWho({ kind: 'parent' }, names), 'Γονιός');
  assert.equal(deviceWho({ kind: 'kid', userId: 'gone' }, names), 'Παιδί που λείπει');
  assert.equal(deviceWhat({ label: 'iphone' }), 'iPhone');
  assert.equal(deviceWhat({ label: 'toaster' }), 'Άλλη συσκευή');
});

test('a PIN is exactly four digits', () => {
  for (const ok of ['0000', '1234']) assert.ok(isPin(ok));
  for (const bad of ['123', '12345', 'abcd', '12 4', '']) assert.ok(!isPin(bad));
});
