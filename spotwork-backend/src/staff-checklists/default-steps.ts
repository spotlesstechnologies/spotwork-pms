import type { StaffChecklistKind, StaffStepWho } from '../generated/prisma/client.js';

interface DefaultStep {
  title: string;
  detail: string;
  who: StaffStepWho;
  days: number;
}
const step = (days: number, who: StaffStepWho, title: string, detail = ''): DefaultStep => ({ title, detail, who, days });

/** Used until a company writes its own. Days count from the first or the last day. */
export const DEFAULT_STEPS: Record<StaffChecklistKind, DefaultStep[]> = {
  JOINING: [
    step(-7, 'HR', 'Get the contract signed'),
    step(-5, 'HR', 'Ask for bank and tax details', 'Keep them in the payroll system, not in SpotWork.'),
    step(-3, 'HR', 'Prepare a laptop, phone and access to other systems'),
    step(-1, 'MANAGER', 'Plan the first week'),
    step(0, 'MANAGER', 'Welcome them and introduce the team'),
    step(0, 'PERSON', 'Complete your profile', 'In SpotWork, under Settings.'),
    step(3, 'PERSON', 'Read the company policies'),
    step(7, 'MANAGER', 'Talk about the first week'),
    step(30, 'MANAGER', 'Agree on goals for the first three months'),
  ],
  LEAVING: [
    step(-14, 'HR', 'Confirm the last day in writing'),
    step(-7, 'MANAGER', 'Hand over their projects, tasks and people'),
    step(-3, 'PERSON', 'Write down what your colleagues need to know'),
    step(-3, 'HR', 'Talk with them about their time here'),
    step(0, 'PERSON', 'Return equipment and keys'),
    step(0, 'HR', 'End their SpotWork account', 'On their page in the admin portal. Nothing does this by itself.'),
    step(0, 'HR', 'End their access to other systems'),
    step(5, 'HR', 'Settle the final pay and unused leave'),
  ],
};
