/**
 * The permission catalogue and default roles. This file is the source of truth;
 * `npm run db:sync-catalog` writes it to the database on every deployment.
 * A permission is added together with the feature that enforces it.
 */
export const PERMISSIONS = {
  'admin.access': ['Administration', 'Sign in to the administration portal', true],
  'executive.view': ['Executive', 'View the executive overview', true],
  'organisation.read': ['Organisation', 'View organisations and brands', false],
  'organisation.manage': ['Organisation', 'Create and change organisations and brands', true],
  'department.read': ['Organisation', 'View departments', false],
  'department.manage': ['Organisation', 'Create, change and archive departments', false],
  'team.read': ['Organisation', 'View teams', false],
  'team.manage': ['Organisation', 'Create, change and archive teams', false],
  'employee.read': ['People', 'View the staff directory', false],
  'employee.read_details': ['People', 'View employment details, roles and account status', false],
  'employee.manage': ['People', 'Invite, change, suspend and reactivate employees', true],
  'role.read': ['Access', 'View roles and their permissions', false],
  'role.manage': ['Access', 'Create and change custom roles', true],
  'role.assign': ['Access', 'Grant and remove roles', true],
  'security.read': ['Security', 'View sign-in attempts and active sessions', true],
  'session.revoke': ['Security', "End other people's sessions", true],
  'audit.read': ['Security', 'View the audit log', true],
  'system.read': ['Administration', 'View system health', true],
  'project.read': ['Projects', 'View every project and its tasks, not only your own', false],
  'project.create': ['Projects', 'Create projects', false],
  'project.manage': ['Projects', 'Change every project, its members and tasks', false],
  'report.review': ['Reports', 'Read and review the daily reports of people who mainly work here', false],
} as const satisfies Record<string, readonly [category: string, description: string, privileged: boolean]>;

export type PermissionKey = keyof typeof PERMISSIONS;
export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];
export const isPrivileged = (key: PermissionKey): boolean => PERMISSIONS[key][2];

/**
 * Authority over work, not over people or the platform. It is left out when
 * comparing rank, so HR can still appoint and manage a project manager without
 * being able to open every project or read every report.
 */
export const isDelivery = (key: PermissionKey): boolean => ['Projects', 'Reports'].includes(PERMISSIONS[key][0]);
const DELIVERY = PERMISSION_KEYS.filter(isDelivery);

const DIRECTORY: PermissionKey[] = ['organisation.read', 'department.read', 'team.read', 'employee.read'];

export interface SystemRole {
  key: string;
  name: string;
  description: string;
  permissions: PermissionKey[];
}

export const SYSTEM_ROLES: SystemRole[] = [
  {
    key: 'ceo',
    name: 'CEO / Executive Owner',
    description: 'Company-wide visibility and authority.',
    permissions: PERMISSION_KEYS,
  },
  {
    key: 'super_admin',
    name: 'Super Administrator',
    description: 'Runs the platform. Does not see executive reporting or daily reports.',
    permissions: PERMISSION_KEYS.filter((k) => k !== 'executive.view' && k !== 'report.review'),
  },
  {
    key: 'head_of_operations',
    name: 'Head of Operations',
    description: 'Supervises departments, teams and staff.',
    permissions: [
      ...DIRECTORY,
      ...DELIVERY,
      'admin.access',
      'department.manage',
      'team.manage',
      'employee.read_details',
      'role.read',
    ],
  },
  {
    key: 'hr_manager',
    name: 'Human Resources Manager',
    description: 'Manages employee records, onboarding and roles.',
    permissions: [
      ...DIRECTORY,
      'admin.access',
      'department.manage',
      'team.manage',
      'employee.read_details',
      'employee.manage',
      'role.read',
      'role.assign',
    ],
  },
  {
    key: 'department_head',
    name: 'Department Head',
    description: 'Leads a department and its teams.',
    permissions: [...DIRECTORY, ...DELIVERY, 'team.manage', 'employee.read_details'],
  },
  {
    key: 'project_manager',
    name: 'Project Manager',
    description: 'Creates and delivers their own projects.',
    permissions: [...DIRECTORY, 'project.create'],
  },
  { key: 'team_lead', name: 'Team Lead', description: 'Leads a team.', permissions: [...DIRECTORY, 'team.manage'] },
  { key: 'software_developer', name: 'Software Developer', description: 'Builds software.', permissions: DIRECTORY },
  { key: 'product_designer', name: 'Product Designer', description: 'Designs products.', permissions: DIRECTORY },
  { key: 'qa_engineer', name: 'QA Engineer', description: 'Tests and verifies releases.', permissions: DIRECTORY },
  { key: 'marketing_officer', name: 'Marketing Officer', description: 'Runs marketing work.', permissions: DIRECTORY },
  { key: 'social_media_manager', name: 'Social Media Manager', description: 'Runs social channels.', permissions: DIRECTORY },
  { key: 'employee', name: 'Employee', description: 'Standard staff access.', permissions: DIRECTORY },
  {
    key: 'contractor',
    name: 'Contractor',
    description: 'Limited staff access. Grant it on a team or department.',
    permissions: ['team.read', 'employee.read'],
  },
  { key: 'external_guest', name: 'External Guest', description: 'Own account only.', permissions: [] },
];
