// The admin's review card says "På Shipholm" with src/lib/host.ts; the mails decide the same with
// onShipholm in server/mailings.mjs. The two must agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onShipholm as serverRule } from '../mailings.mjs';
import { onShipholm as adminRule, hostOf, isListed } from '../../src/lib/host.ts';

test('the review card and the mails agree on which apps run on Shipholm', () => {
  const cases = [
    ['https://hoppabock.skolappar.org/'], ['https://klockjakten.shipholm.dev/'], ['https://x.skolappar.com/a'],
    ['https://www.skolappar.org/'], ['https://www.skolappar.com/'], ['https://skolappar.org/'],
    ['https://example.com/'], ['https://evil-shipholm.dev/'], ['https://shipholm.dev.example.com/'],
    ['not an address'], ['https://example.com/', 'https://quizla.shipholm.dev/'],
  ];
  for (const urls of cases) assert.equal(adminRule(...urls), serverRule(...urls), urls.join(' '));
  assert.equal(adminRule(null, undefined), false);
});

test('host and listing', () => {
  assert.equal(hostOf('https://Example.com/app'), 'example.com');
  assert.equal(hostOf('nope'), null);
  assert.deepEqual(['approved', 'featured', 'pending', 'needs_work', 'delisted'].map(isListed), [true, true, false, false, false]);
});
