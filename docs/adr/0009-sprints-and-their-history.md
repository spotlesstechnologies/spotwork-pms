# 0009: Sprints and their history

Accepted, December 2026.

- A sprint belongs to one project, and one runs at a time in it. A partial unique index holds this even if two managers press Start together.
- Managers create, start and complete sprints. Members can move tasks in and out, and set points, as they can
  with milestones. Each change is kept in the task's history.
- Only main tasks are planned and sized. Subtasks go with their main task, so nothing is counted twice.
- The burndown is recorded, not reconstructed. While a sprint runs, every change writes that day's totals to `SprintDay`,
  in the same transaction. A day without a row is the same as the day before, so no nightly job is needed.
- Work finished before the start does not count towards a sprint. Unfinished work leaves it on completion, and the record is
  then fixed. Reopening a finished task sends it to the backlog and changes no past figure.

*Cost:* points corrected later do not correct a past sprint.

*Use:* points and averages help a team decide how much to plan. They are shown per project and never per person,
and must not be used to judge or compare people.
