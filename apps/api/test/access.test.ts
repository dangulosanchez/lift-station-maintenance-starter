import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canDelegate, effectivePermissions, hasPermission } from '@pm/contracts';

test('direct grants add capabilities and revocations take precedence', () => {
  const permissions = effectivePermissions('viewer', {
    grant: ['inspections:write', 'stations:read'],
    revoke: ['stations:read'],
  });
  assert.deepEqual(permissions, ['inspections:read', 'inspections:write']);
  assert.equal(hasPermission({ permissions, active: false }, 'inspections:write'), false);
  assert.equal(canDelegate(permissions, ['inspections:write']), true);
  assert.equal(canDelegate(permissions, ['admin:access']), false);
});
