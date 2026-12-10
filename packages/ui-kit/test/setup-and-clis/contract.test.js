// #247 the contract test of the screen module shell/setup-and-clis (fronts/modules.json): the window.api methods its
// files call exist in packages/contract/contract.json, and its page tests' fake answers match their
// channels' result schemas (packages/ui-kit/test/helpers/screen-contract.js).
require('../helpers/screen-contract').screenContractTests('shell/setup-and-clis');
