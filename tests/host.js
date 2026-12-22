'use strict';
// Test double for Operit2. No Java globals, system tools or real plugin data.
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const registered = {};
const stored = new Map();
const requests = [];
const bindings = new Map();
const cards = [{ id: 'card-b', name: '乙' }, { id: 'card-a', name: '甲' }];
const objects = new WeakMap();
const copy = x => JSON.parse(JSON.stringify(x));
const io = {
  read(key, fallback) { return stored.has(key) ? copy(stored.get(key)) : copy(fallback); },
  write(key, value) { stored.set(key, copy(value)); },
};
global.PluginConfig = {
  async use(name, defaults) {
    assert(['environment', 'snapshots'].includes(name));
    const config = {};
    for (const [key, fallback] of Object.entries(defaults)) config[key] = io.read(name + '.' + key, fallback);
    objects.set(config, name);
    return config;
  },
  async flush(config) {
    const name = objects.get(config);
    assert(name);
    for (const [key, value] of Object.entries(config)) io.write(name + '.' + key, value);
  },
};
global.RuntimeContext = { register: exports => Object.assign(registered, exports) };
global.withContext = async (kind, env, fn) => {
  assert.equal(kind, 'main');
  // Evaluate without imported module bindings, just like a serialized runner.
  return copy(await vm.runInNewContext(`(${fn.toString()})()`, { ...registered, ...copy(env) }));
};
global.CryptoJS = {
  MD5(s) {
    const hex = crypto.createHash('md5').update(s).digest('hex');
    return { toString: () => hex }; // API 2.0.1 WordArray, not a bare string
  },
  binary: { randomHex: n => crypto.randomBytes(n).toString('hex') },
};
function bind(card, chatId = 'test-chat') {
  bindings.set(chatId, { kind: 'card', participants: [card] });
  return { chatId, metadata: { executionContext: { chatId, participantId: card.id } } };
}
async function callDependency(id, method, payload) {
  requests.push({ id, method, payload });
  assert.equal(id, 'com.operit.character_cards');
  if (method === 'character.list') { assert.deepEqual(payload, {}); return cards; }
  assert.equal(method, 'chat.presentation');
  assert.deepEqual(Object.keys(payload), ['chatId']);
  assert(bindings.has(payload.chatId));
  return bindings.get(payload.chatId);
}
// One instance per settings page. Keep keyed state and live refs across renders.
function screenContext(states = new Map()) {
  const UI = new Proxy({}, { get: (_, type) => (props = {}, children = []) => ({ type, props, children }) });
  return {
    UI,
    useState(key, initial) {
      if (!states.has(key)) states.set(key, initial);
      return [states.get(key), value => states.set(key, value)];
    },
    useRef(key, initial) {
      if (!states.has(key)) states.set(key, { current: initial });
      return states.get(key);
    },
  };
}
const device = { model: 'V2505A', manufacturer: 'vivo', androidVersion: '16', sdkVersion: 36,
  batteryLevel: 80, batteryCharging: false, additionalInfo: { deviceName: 'V2505A' } };
module.exports = { screenContext, stored, io, bind, bindings, requests, device, callDependency };
