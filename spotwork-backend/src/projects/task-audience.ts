import type { AccessService } from '../access/access.service.js';
import type { Tx } from '../prisma/prisma.service.js';

/**
 * Everyone to tell about a task: whoever it is assigned to, watches it or
 * created it. Only those who may still see it, since a role may have gone since.
 */
export async function followersOf(tx: Tx, access: AccessService, taskId: string): Promise<string[]> {
  const task = await tx.task.findUniqueOrThrow({
    where: { id: taskId },
    select: { projectId: true, creatorId: true, assignees: { select: { userId: true } }, watchers: { select: { userId: true } } },
  });
  const all = [...new Set([task.creatorId, ...[...task.assignees, ...task.watchers].map((x) => x.userId)])].filter((id) => id !== null);
  const members = await tx.projectMember.findMany({ where: { projectId: task.projectId, userId: { in: all } }, select: { userId: true } });
  const able = members.map((m) => m.userId);
  for (const userId of all.filter((id) => !able.includes(id))) {
    const role = await access.contextFor(tx, userId);
    if (await tx.project.count({ where: { AND: [{ id: task.projectId }, role.projectWhere('project.read')] } })) able.push(userId);
  }
  return able;
}
