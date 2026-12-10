// The discovery board's harness loads only the modules the board needs (#242): openBoard runs the
// page's base layers and plan/discovery (fronts/modules.json), not the other screens' scripts.

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { openBoard } = require('../discovery-board-harness');

test('#242 openBoard shows the discovery board without loading the build front\'s screens', async () => {
  const page = await openBoard();
  assert.equal(page.$('[data-testid="discovery-board"]') === null, false);
  assert.equal(page.run('typeof BacklogLive'), 'undefined');
  assert.equal(page.run('typeof ReleasesSource'), 'undefined');
});
