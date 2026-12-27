import { describe, expect, it } from 'vitest';
import { AccessContext, type Grant, type Scope } from '../../src/access/access-context.js';
import { type PermissionKey, PERMISSION_KEYS, SYSTEM_ROLES } from '../../src/access/catalog.js';
import { loadEnv } from '../../src/config/env.js';

const root: Scope = { organisationId: 'root', organisationPath: '/root/' };
const child: Scope = { organisationId: 'child', organisationPath: '/root/child/' };
const sibling: Scope = { organisationId: 'sibling', organisationPath: '/root/sibling/' };

const grant = (permissions: PermissionKey[], over: Partial<Grant> & Scope): Grant => ({
  permissions,
  departmentId: null,
  teamId: null,
  includeDescendants: false,
  ...over,
});
const context = (grants: Grant[], allowPrivileged = true) => new AccessContext(grants, { allowPrivileged });

describe('AccessContext', () => {
  it('does not inherit into child organisations unless the grant says so', () => {
    const plain = context([grant(['employee.read'], root)]);
    expect(plain.can('employee.read', root)).toBe(true);
    expect(plain.can('employee.read', child)).toBe(false);

    const tree = context([grant(['employee.read'], { ...root, includeDescendants: true })]);
    expect(tree.can('employee.read', child)).toBe(true);
  });

  it('never reaches upwards or sideways', () => {
    const ctx = context([grant(['employee.read'], { ...child, includeDescendants: true })]);
    expect(ctx.can('employee.read', root)).toBe(false);
    expect(ctx.can('employee.read', sibling)).toBe(false);
  });

  it('limits department and team grants to that department or team', () => {
    const dept = context([grant(['team.manage'], { ...child, departmentId: 'd1' })]);
    expect(dept.can('team.manage', { ...child, departmentId: 'd1', teamId: 't1' })).toBe(true);
    expect(dept.can('team.manage', { ...child, departmentId: 'd2' })).toBe(false);
    expect(dept.can('team.manage', child)).toBe(false);

    const team = context([grant(['team.manage'], { ...child, departmentId: 'd1', teamId: 't1' })]);
    expect(team.can('team.manage', { ...child, departmentId: 'd1', teamId: 't1' })).toBe(true);
    expect(team.can('team.manage', { ...child, departmentId: 'd1' })).toBe(false);
  });

  it('requires an inheriting grant for actions on a whole subtree', () => {
    const wholeTree = { ...root, descendants: true };
    expect(context([grant(['role.manage'], root)]).can('role.manage', wholeTree)).toBe(false);
    expect(context([grant(['role.manage'], { ...root, includeDescendants: true })]).can('role.manage', wholeTree)).toBe(true);
  });

  it('withholds privileged permissions without MFA', () => {
    const ctx = context([grant(['employee.read', 'role.assign'], root)], false);
    expect(ctx.permissions).toEqual(['employee.read']);
    expect(ctx.can('role.assign', root)).toBe(false);
    expect([...ctx.withheld]).toEqual(['role.assign']);
  });

  it('matches nothing when a permission is not held', () => {
    expect(context([]).userWhere('employee.read')).toEqual({ id: { in: [] } });
  });

  it('compares authority by scope as well as by permission', () => {
    const wide = context([grant(['employee.manage'], { ...root, includeDescendants: true })]);
    const narrow = context([grant(['employee.manage'], child)]);
    expect(narrow.isWithin(wide)).toBe(true);
    expect(wide.isWithin(narrow)).toBe(false);
  });
});

describe('role catalogue', () => {
  it('has the fifteen default roles with unique keys and known permissions', () => {
    expect(SYSTEM_ROLES).toHaveLength(15);
    expect(new Set(SYSTEM_ROLES.map((r) => r.key)).size).toBe(15);
    for (const role of SYSTEM_ROLES) expect(PERMISSION_KEYS).toEqual(expect.arrayContaining(role.permissions));
  });

  it('gives executive reporting to the CEO only', () => {
    const holders = SYSTEM_ROLES.filter((r) => r.permissions.includes('executive.view')).map((r) => r.key);
    expect(holders).toEqual(['ceo']);
  });
});

describe('environment', () => {
  const valid = {
    DATABASE_URL: 'postgresql://x',
    JWT_SECRET: 'x'.repeat(32),
    DATA_ENCRYPTION_KEY: Buffer.alloc(32).toString('base64'),
  };

  it('refuses unsafe production settings', () => {
    expect(() => loadEnv({ ...valid, NODE_ENV: 'production' })).toThrow(/SMTP_URL[\s\S]*WORKSPACE_URL/);
    expect(() =>
      loadEnv({
        ...valid,
        NODE_ENV: 'production',
        SMTP_URL: 'smtp://mail',
        WORKSPACE_URL: 'https://work.example',
        ADMIN_URL: 'https://admin.example',
        REQUIRE_MFA_FOR_PRIVILEGED: 'false',
      }),
    ).toThrow('REQUIRE_MFA_FOR_PRIVILEGED');
  });

  it('does not print secret values when it fails', () => {
    try {
      loadEnv({ ...valid, JWT_SECRET: 'tooshort-hunter2' });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).toContain('JWT_SECRET');
      expect(String(error)).not.toContain('hunter2');
    }
  });
});
