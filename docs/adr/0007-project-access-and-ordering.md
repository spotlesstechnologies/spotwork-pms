# 0007: Project access by membership, and one lock per project

Accepted, December 2026.

## Access

A project is visible to its members, and to holders of `project.read` over its organisation or
department. Members need no company-wide role, so a contractor can work on one project and see
nothing else. Every project and task query starts from `visibleProjects` in
`src/projects/project-access.ts`.

Project permissions are left out when comparing rank (`isDelivery` in the permission catalogue).
Otherwise HR, who cannot open projects, could no longer appoint, suspend or edit a project manager.

*Cost:* HR can appoint someone to a role that sees projects HR cannot see. Appointing people is
their job, the grant is audited, and nobody can change their own roles.

## Order on the board

Each change to a project's tasks first locks the project's row, then checks rights and rules
against the current data. A move renumbers the whole column. This is why simultaneous moves cannot
lose a card and two people cannot build a circular dependency between them.

*Cost:* changes within one project happen one at a time. Each takes milliseconds. Fractional
positions would avoid the lock, but not the dependency race.

## Workflow

Statuses and allowed moves are rows belonging to a project, copied from a default at creation, so
changing one project's workflow will not affect another's. Editing them has no screen yet.
