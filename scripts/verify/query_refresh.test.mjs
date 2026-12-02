import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { QueryClient } from '@tanstack/react-query';

function loadModule(file, globals) {
  const source = readFileSync(new URL(file, import.meta.url), 'utf8').replace(/^import .*;$/gm, '');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, ...globals });
  return exports;
}

test('statement timeouts stop after one request while transient reads can retry once', () => {
  const { queryClient } = loadModule('../../src/lib/queryClient.ts', { QueryClient });
  const { retry } = queryClient.getDefaultOptions().queries;
  assert.equal(retry(0, { code: '57014' }), false);
  assert.equal(retry(0, new Error('canceling statement due to statement timeout')), false);
  assert.equal(retry(0, new Error('network')), true);
  assert.equal(retry(1, new Error('network')), false);
});

test('business events coalesce, a lost connection enables polling, and rejoining catches up once', () => {
  let connection, receive, flush, cleanup, status;
  const domains = [];
  const queries = [
    { queryKey: ['inventory'], meta: { eventRefresh: true } },
    { queryKey: ['orders'], meta: { eventRefresh: true } },
    { queryKey: ['catalog'] },
  ];
  const channel = {
    on: (_kind, _filter, callback) => { receive = callback; return channel; },
    subscribe: callback => { connection = callback; return channel; },
  };
  const hooks = loadModule('../../src/hooks/useRealtimeInvalidation.ts', {
    createContext: initial => initial, useContext: () => status,
    useState: initial => [initial, next => { status = next; }],
    useRef: current => ({ current }), useEffect: effect => { cleanup = effect(); },
    useAuth: () => ({ user: { id: 'user' }, profile: { business_id: 'biz', role: 'manager' } }),
    useToast: () => ({}), isSupabaseConfigured: true, FALLBACK_REFETCH_MS: 30000,
    useQueryClient: () => ({ invalidateQueries: ({ predicate }) => domains.push(queries.filter(predicate).map(q => q.queryKey[0])) }),
    supabase: { channel: () => channel, removeChannel: () => {} },
    setTimeout: cb => { assert.equal(flush, undefined); flush = cb; return 1; },
    clearTimeout: () => { flush = undefined; }, keysForTopic: topic => [[topic]],
  });
  hooks.useRealtimeInvalidation();
  assert.equal(hooks.useEventRefresh().refetchInterval, 30000);
  connection('SUBSCRIBED');
  assert.equal(hooks.useEventRefresh().refetchInterval, false);
  assert.deepEqual(domains.pop(), ['inventory', 'orders']);
  receive({ payload: { business_id: 'another', topic: 'catalog' } });
  assert.equal(flush, undefined);
  for (const topic of ['inventory', 'inventory', 'catalog']) receive({ payload: { business_id: 'biz', topic } });
  flush();
  assert.deepEqual(domains.pop(), ['inventory', 'catalog']);
  connection('TIMED_OUT');
  assert.equal(hooks.useEventRefresh().refetchInterval, 30000);
  connection('SUBSCRIBED');
  connection('SUBSCRIBED');
  assert.deepEqual(domains, [['inventory', 'orders']]);
  cleanup();
  connection('CLOSED');
  assert.equal(status, 'live');
});
