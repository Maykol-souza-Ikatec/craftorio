// Characterization of the chat module before its typed entry (#176): the exports the service
// (chat-turns, pasted-images, voice) and the oracle, po and supervisor modules use today, and what
// partialText returns. Pins what the code does now.
const test = require('node:test');
const assert = require('node:assert/strict');

const chatProgress = () => require('../../domains/chat/chat-progress');
const micPermission = () => require('../../domains/chat/mic-permission');
const pastedImages = () => require('../../domains/chat/pasted-images');
const speech = () => require('../../domains/chat/speech');

const typeOf = (v) => (Array.isArray(v) ? 'array' : typeof v);

test('#176 pin: the chat exports used outside the module', () => {
  const surface = {
    'chat-progress': [chatProgress(), { createChatTurns: 'function', mockSteps: 'function', partialText: 'function', progressItem: 'function' }],
    'mic-permission': [micPermission(), { ensureMicrophoneAccess: 'function' }],
    'pasted-images': [pastedImages(), { clearPending: 'function', discardImage: 'function', pendingDir: 'function', saveImage: 'function' }],
    speech: [speech(), { downloadModel: 'function', status: 'function', transcribe: 'function', DEFAULT_COMMAND: 'string', modelPath: 'function', modelsDir: 'function' }],
  };
  for (const [file, [mod, names]] of Object.entries(surface)) {
    for (const [name, type] of Object.entries(names)) assert.equal(typeOf(mod[name]), type, `${file}.${name}`);
  }
});

test('#176 pin: partialText joins the prose and drops the trailing json block', () => {
  const { partialText } = chatProgress();
  assert.equal(partialText(['Hello ', 'world\n```json\n{"a":1}\n```']), 'Hello \n\nworld');
  assert.equal(partialText(), '');
});
