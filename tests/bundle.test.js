'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { Script } = require('node:vm');

function source(file) {
  return readFileSync(resolve(__dirname, '../web', file), 'utf8').replace(/\r\n?/g, '\n');
}

test('standalone HTML contains only local inline assets in game load order', async () => {
  const { bundle } = await import('../scripts/bundle.mjs');
  const html = bundle();
  assert.equal(html, bundle());
  assert.doesNotMatch(html, /<link\b|<script\b[^>]*\bsrc=|@import\s|url\s*\(/i);
  assert.ok(html.includes('<style>' + source('style.css') + '</style>'));
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const files = [...source('index.html').matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  assert.ok(files.length > 0);
  assert.deepEqual(scripts, files.map(source));
  for (const script of scripts) new Script(script);
});

test('standalone CSP permits each exact embedded script without unsafe-eval', async () => {
  const { bundle } = await import('../scripts/bundle.mjs');
  const html = bundle();
  const expected = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code]) =>
    "'sha256-" + createHash('sha256').update(code, 'utf8').digest('base64') + "'");
  const policy = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.equal(policy.match(/script-src ([^;]+)/)[1], expected.join(' '));
  assert.match(policy, /connect-src 'none'/);
  assert.match(policy, /object-src 'none'/);
});
