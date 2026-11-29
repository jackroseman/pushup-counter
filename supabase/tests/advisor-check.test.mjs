import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unexpectedFindings, flattenLints, ADVISOR_TYPES } from './advisor-check.mjs';
import { loadAllowlist } from './catalog-assert.mjs';

const allowlist = loadAllowlist();

const current = {
  lints: [
    {
      name: 'auth_leaked_password_protection',
      level: 'WARN',
      title: 'Leaked Password Protection Disabled',
      metadata: { type: 'auth', entity: 'Auth' },
    },
    {
      name: 'anon_security_definer_function_executable',
      level: 'WARN',
      findings: [
        { metadata: { schema: 'public', name: 'invite_preview' }, detail: 'invite_preview' },
        { metadata: { schema: 'public', name: 'friend_invite_preview' }, detail: 'friend_invite_preview' },
      ],
    },
    {
      name: 'authenticated_security_definer_function_executable',
      level: 'WARN',
      findings: allowlist.allow
        .find((r) => r.name === 'authenticated_security_definer_function_executable')
        .entities.map((name) => ({ metadata: { schema: 'public', name }, detail: name })),
    },
    {
      name: 'rls_enabled_no_policy',
      level: 'INFO',
      findings: [
        { metadata: { schema: 'private', name: 'notification_outbox' }, detail: 'outbox' },
        { metadata: { schema: 'public', name: 'friend_invite_links' }, detail: 'links' },
      ],
    },
    {
      name: 'unused_index',
      level: 'INFO',
      findings: [{ metadata: { schema: 'public', name: 'sets' }, detail: 'sets_device_idx' }],
    },
    {
      name: 'function_search_path_mutable',
      level: 'WARN',
      findings: [],
    },
  ],
};

test('today’s allowlisted WARN findings do not fail the check', () => {
  assert.deepEqual(unexpectedFindings(current, allowlist), []);
});

test('a new WARN in our schemas fails the check', () => {
  const payload = {
    lints: [
      ...current.lints,
      {
        name: 'function_search_path_mutable',
        level: 'WARN',
        findings: [{ metadata: { schema: 'public', name: 'new_helper' }, detail: 'new_helper has a mutable search_path' }],
      },
    ],
  };
  const unexpected = unexpectedFindings(payload, allowlist);
  assert.equal(unexpected.length, 1);
  assert.equal(unexpected[0].name, 'function_search_path_mutable');
  assert.equal(unexpected[0].entity, 'new_helper');
});

test('a new security-definer RPC is not covered by the existing function list', () => {
  const payload = {
    lints: [
      {
        name: 'authenticated_security_definer_function_executable',
        level: 'WARN',
        findings: [
          { metadata: { schema: 'public', name: 'block_user' }, detail: 'block_user' },
          { metadata: { schema: 'public', name: 'brand_new_rpc' }, detail: 'brand_new_rpc' },
        ],
      },
    ],
  };
  const unexpected = unexpectedFindings(payload, allowlist);
  assert.equal(unexpected.length, 1);
  assert.equal(unexpected[0].entity, 'brand_new_rpc');
});

test('INFO unused-index findings do not fail', () => {
  const payload = {
    lints: [{ name: 'unused_index', level: 'INFO', metadata: { schema: 'public', name: 'sets' }, detail: 'unused' }],
  };
  assert.deepEqual(unexpectedFindings(payload, allowlist), []);
});

test('flattenLints accepts a flat Management API list', () => {
  const flat = flattenLints({
    lints: [
      { name: 'auth_leaked_password_protection', level: 'WARN', metadata: { entity: 'Auth' }, detail: 'disabled' },
    ],
  });
  assert.equal(flat.length, 1);
  assert.equal(flat[0].entity, 'Auth');
  assert.deepEqual(unexpectedFindings({ lints: flat }, allowlist), []);
});

test('hosted check calls only the Management API advisor endpoints that exist', () => {
  assert.deepEqual(ADVISOR_TYPES, ['security', 'performance']);
  assert.ok(!ADVISOR_TYPES.includes('health'), 'there is no /v1/projects/{ref}/advisors/health route');
});

