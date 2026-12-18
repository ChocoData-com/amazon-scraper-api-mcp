// Unit tests for the tool catalogue and dispatcher (run `npm test`, which builds first).
// A fake client records calls, so no API key or network is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS, callTool, UnknownToolError } from '../dist/tools.js';

function fakeClient() {
  const calls = [];
  const rec = (method) => async (arg) => {
    calls.push({ method, arg });
    return { method };
  };
  return {
    calls,
    client: {
      product: rec('product'),
      search: rec('search'),
      offers: rec('offers'),
      bestsellers: rec('bestsellers'),
      bestsellerCategories: rec('bestsellerCategories'),
      createBatch: rec('createBatch'),
      getBatch: rec('getBatch'),
    },
  };
}

const tool = (name) => TOOLS.find((t) => t.name === name);

test('catalogue lists the new tools', () => {
  assert.deepEqual(TOOLS.map((t) => t.name), [
    'amazon_product',
    'amazon_search',
    'amazon_offers',
    'amazon_bestsellers',
    'amazon_bestseller_categories',
    'amazon_batch_create',
    'amazon_batch_status',
  ]);
});

test('zip_code is offered on product, search and offers, not on bestsellers', () => {
  for (const n of ['amazon_product', 'amazon_search', 'amazon_offers']) {
    assert.ok(tool(n).inputSchema.properties.zip_code, `${n} should accept zip_code`);
  }
  assert.equal(tool('amazon_bestsellers').inputSchema.properties.zip_code, undefined);
});

test('offers schema matches the API parameters', () => {
  const s = tool('amazon_offers').inputSchema;
  assert.deepEqual(s.required, ['query']);
  assert.deepEqual(Object.keys(s.properties).sort(),
    ['all_pages', 'condition', 'domain', 'max_pages', 'page', 'prime_only', 'query', 'zip_code']);
  assert.deepEqual(s.properties.condition.enum, ['new', 'used']);
  assert.equal(s.properties.max_pages.maximum, 10);
});

test('bestsellers schema: list, category, page 1 or 2, no required fields', () => {
  const s = tool('amazon_bestsellers').inputSchema;
  assert.equal(s.required, undefined);
  assert.deepEqual(s.properties.list.enum, ['best_sellers', 'new_releases']);
  assert.deepEqual(s.properties.page.enum, [1, 2]);
});

test('batch endpoint enum includes offers and bestsellers', () => {
  assert.deepEqual(tool('amazon_batch_create').inputSchema.properties.endpoint.enum,
    ['amazon.product', 'amazon.search', 'amazon.offers', 'amazon.bestsellers']);
});

test('every tool name dispatches to the matching SDK method', async () => {
  const { client, calls } = fakeClient();
  const expected = {
    amazon_product: 'product',
    amazon_search: 'search',
    amazon_offers: 'offers',
    amazon_bestsellers: 'bestsellers',
    amazon_bestseller_categories: 'bestsellerCategories',
    amazon_batch_create: 'createBatch',
    amazon_batch_status: 'getBatch',
  };
  for (const t of TOOLS) {
    const out = await callTool(client, t.name, { id: 'b1', query: 'B09HN3Q81F' });
    assert.equal(out.method, expected[t.name]);
  }
  assert.equal(calls.length, TOOLS.length);
});

test('offers arguments pass through unchanged', async () => {
  const { client, calls } = fakeClient();
  const args = { query: 'B09HN3Q81F', domain: 'de', all_pages: true, max_pages: 2, zip_code: '10115' };
  await callTool(client, 'amazon_offers', args);
  assert.deepEqual(calls[0], { method: 'offers', arg: args });
});

test('batch status passes the id', async () => {
  const { client, calls } = fakeClient();
  await callTool(client, 'amazon_batch_status', { id: 'abc' });
  assert.deepEqual(calls[0], { method: 'getBatch', arg: 'abc' });
});

test('unknown tool throws UnknownToolError', async () => {
  const { client } = fakeClient();
  await assert.rejects(callTool(client, 'nope', {}), UnknownToolError);
});

test('every tool has a title and annotations; only batch_create is a write', () => {
  for (const t of TOOLS) {
    const write = t.name === 'amazon_batch_create';
    assert.ok(t.title, t.name);
    assert.equal(t.annotations.title, t.title);
    assert.equal(t.annotations.readOnlyHint, !write, t.name);
    assert.equal(t.annotations.destructiveHint, write, t.name);
    assert.equal(t.annotations.openWorldHint, t.name !== 'amazon_batch_status', t.name);
  }
});
