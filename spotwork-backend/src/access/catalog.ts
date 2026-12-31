/**
 * The permission catalogue and default roles. This file is the source of truth;
 * `npm run db:sync-catalog` writes it to the database on every deployment.
 * A permission is added together with the feature that enforces it.
 */
export const PERMISSIONS = {
  'admin.access': ['Administration', 'Sign in to the administration portal'],
  'executive.view': ['Executive', 'View the executive overview'],
  'organisation.read': ['Organisation', 'View organisations and brands'],
  'organisation.manage': ['Organisation', 'Create and change organisations and brands'],
  'department.read': ['Organisation', 'View departments'],
  'department.manage': ['Organisation', 'Create, change and archive departments'],
  'team.read': ['Organisation', 'View teams'],
  'team.manage': ['Organisation', 'Create, change and archive teams'],
  'employee.read': ['People', 'View the staff directory'],
  'employee.read_details': ['People', 'View employment details, roles and account status'],
  'employee.manage': ['People', 'Invite, change, suspend and reactivate employees'],
  'role.read': ['Access', 'View roles and their permissions'],
  'role.manage': ['Access', 'Create and change custom roles'],
  'role.assign': ['Access', 'Grant and remove roles'],
  'security.read': ['Security', 'View sign-in attempts and active sessions'],
  'session.revoke': ['Security', "End other people's sessions"],
  'audit.read': ['Security', 'View the audit log'],
  'integration.manage': ['Administration', 'Connect other services, and decide about SpotWork AI'],
  'system.read': ['Administration', 'View system health'],
  'project.read': ['Projects', 'View every project and its tasks, not only your own'],
  'project.create': ['Projects', 'Create projects'],
  'project.manage': ['Projects', 'Change every project, its members and tasks'],
  'report.review': ['Reports', 'Read and review the daily reports of people who mainly work here'],
  'request.manage': ['Requests', 'Set up kinds of request, and see and pass on the requests of people who mainly work here. Confidential ones stay private'],
  'workforce.manage': ['Workforce', 'See and look after the leave, attendance and timesheets of people who mainly work here. For the whole company: also kinds of leave, holidays and hours of work'],
  'equipment.manage': ['Workforce', 'Keep the list of equipment of the companies here, and who has what'],
  'hr_case.manage': ['Workforce', 'Open and handle confidential HR cases about people who mainly work here, never about oneself'],
  'analytics.view': ['Reports', 'Build, save and export reports. Each figure covers only what the person may see anyway'],
  'objective.manage': ['Goals', 'Set the goals and KPIs of the company, departments and teams here'],
  'performance.manage': ['Workforce', 'See personal goals, reviews and development plans of people who mainly work here'],
  'knowledge.manage': ['Knowledge', 'Create spaces of the knowledge base for the people here, choose their writers and publish'],
  'document.manage': ['Documents', 'Look after the company and department files here: add, organise and delete them. Private files stay private'],
  'form.manage': ['Forms', 'Create forms, surveys and polls for the people here. Answers are read only by the owner of a form and the readers they name'],
  'channel.manage': ['Communication', 'Create announcements and company-wide channels, manage public channels, and keep company calendars. Private conversations stay private'],
} as const satisfies Record<string, readonly [category: string, description: string]>;

export type PermissionKey = keyof typeof PERMISSIONS;
export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];

/**
 * Authority over work, not over people or the platform. It is left out when
 * comparing rank, so HR can still appoint and manage a project manager without
 * being able to open every project, read every report or address everyone.
 */
export const isDelivery = (key: PermissionKey): boolean => ['Projects', 'Reports', 'Communication', 'Requests', 'Workforce', 'Forms', 'Goals', 'Knowledge', 'Documents'].includes(PERMISSIONS[key][0]);
const DELIVERY = PERMISSION_KEYS.filter((k) => isDelivery(k) && k !== 'request.manage' && k !== 'workforce.manage' && k !== 'performance.manage' && k !== 'equipment.manage' && k !== 'hr_case.manage');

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
    description: 'Company-wide visibility and authority. HR cases stay with HR.',
    permissions: PERMISSION_KEYS.filter((k) => k !== 'hr_case.manage'),
  },
  {
    key: 'super_admin',
    name: 'Super Administrator',
    description: 'Runs the platform. Does not see executive reporting, daily reports, leave, attendance, performance reviews or HR cases.',
    permissions: PERMISSION_KEYS.filter((k) => k !== 'executive.view' && k !== 'report.review' && k !== 'workforce.manage' && k !== 'performance.manage' && k !== 'hr_case.manage'),
  },
  {
    key: 'head_of_operations',
    name: 'Head of Operations',
    description: 'Supervises departments, teams and staff.',
    permissions: [
      ...DIRECTORY,
      ...DELIVERY,
      'request.manage',
      'workforce.manage',
      'performance.manage',
      'equipment.manage',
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
      'request.manage',
      'workforce.manage',
      'performance.manage',
      'equipment.manage',
      'hr_case.manage',
      'analytics.view',
      'form.manage',
      'knowledge.manage',
      'document.manage',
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
    permissions: [...DIRECTORY, 'project.create', 'analytics.view'],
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
