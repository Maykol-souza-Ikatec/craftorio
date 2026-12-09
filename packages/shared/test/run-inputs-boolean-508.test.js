// #508: a yes/no input's refusal names the value it got (packages/shared/run-inputs.js toBoolean, refusal):
// "Input "cleanup" must be true or false" alone left the owner guessing which value was wrong.
const test = require('node:test');
const assert = require('node:assert/strict');
const { refusal, toBoolean } = require('../run-inputs');

const BOOLEAN = { type: 'boolean', default: false };

const messageOf = (fn) => {
  try {
    fn();
  } catch (err) {
    return String(err.message);
  }
  return null;
};

test('#508 toBoolean: refusing a word, the error keeps the start\'s words and names the value it got', () => {
  const message = messageOf(() => toBoolean('cleanup', 'maybe'));
  assert.equal(typeof message, 'string', 'toBoolean must throw for "maybe"');
  assert.match(message, /^Input "cleanup" must be true or false/);
  assert.match(message, /"maybe"/);
});

test('#508 toBoolean: a number or a non-ASCII word is named as text, quoted', () => {
  assert.match(messageOf(() => toBoolean('cleanup', 2)) || '', /"2"/);
  assert.match(messageOf(() => toBoolean('cleanup', 'sím')) || '', /"sím"/);
});

test('#508 refusal: the line the run dialog shows for a yes/no names the value it got', () => {
  const line = refusal('cleanup', BOOLEAN, 'maybe');
  assert.equal(typeof line, 'string');
  assert.match(line, /^Input "cleanup" must be true or false/);
  assert.match(line, /"maybe"/);
});
