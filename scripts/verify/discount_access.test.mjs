import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';

function load(path, imports = {}) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  vm.runInNewContext(js, { exports, require: (name) => imports[name] });
  return exports;
}
const { ACCESS } = load('../../src/app/access.ts');
const nav = load('../../src/app/nav.ts', { './access': { ACCESS } });
const { discountsRoutes } = load('../../src/features/discounts/routes.tsx', {
  '@/app/access': { ACCESS }, '@/app/lazyPage': { lazyPage: () => () => undefined },
});

for (const role of ['owner', 'admin', 'manager']) {
  test(`${role} sees Discount Codes immediately below Barcode Labels and can open its route`, () => {
    const items = nav.navFor(role).flatMap(section => section.items);
    const index = items.findIndex(item => item.to === '/discount-codes');
    assert.ok(index > 0);
    assert.equal(items[index - 1].to, '/inventory/labels');
    assert.equal(discountsRoutes[0].handle.roles.includes(role), true);
  });
}
for (const role of ['cashier', 'baker', 'customer']) {
  test(`${role} cannot see or open discount management`, () => {
    assert.equal(nav.navFor(role).flatMap(section => section.items).some(item => item.to === '/discount-codes'), false);
    assert.equal(discountsRoutes[0].handle.roles.includes(role), false);
  });
}
