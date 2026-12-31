# API

Base path `/api/v1`. The contract is `spotwork-backend/openapi.json`, generated from
the code and checked in CI; browse it at `http://localhost:4000/api/docs` in development.
The web applications' types come from it (`shared/lib/api-schema.ts`).

## Conventions

- **Programs** use a key in the same place: `Authorization: Bearer sw_…`. Each person makes their own in Settings. It opens projects, tasks, knowledge, the calendar and the structure of the company; elsewhere the answer is `KEY_NOT_ALLOWED`.
- **Authentication**: `Authorization: Bearer <access token>`, valid 10 minutes.
  `POST /auth/refresh` exchanges the HttpOnly refresh cookie for another and rotates the cookie.
- **Errors** always look like this. Use `code` in programs and `message` for people:

  ```json
  { "statusCode": 403, "code": "ROLE_ABOVE_YOURS", "message": "You can only grant…", "requestId": "…" }
  ```

- **Updates** are `PATCH`: an absent field is unchanged, `null` clears it.
- **Lists** page by `page` and `pageSize`; append-only logs page by `cursor`.
- `can…` and `actions` fields say what the caller may do, for showing controls. They are not the check.

| Code | Meaning |
|---|---|
| `UNAUTHENTICATED`, `SESSION_ENDED` | Refresh, then sign in |
| `REFRESH_RACE` | Another tab refreshed first; retry shortly |
| `VALIDATION_FAILED` | See `details` |
| `ROLE_ABOVE_YOURS`, `OUTRANKED`, `OWN_ACCOUNT` | Escalation rules |
| `MOVE_NOT_ALLOWED` | The project's workflow has no such step |
| `INVALID_WORKFLOW` | The statuses or moves break a rule; the message says which |
| `WORKFLOW_CHANGED` | Someone else saved the workflow first; read it again |
| `STATUS_IN_USE`, `OUTCOME_FIXED` | Choose where its tasks go; tasks may not change outcome that way |
| `WAITING`, `OPEN_SUBTASKS` | Finish other tasks first |
| `CIRCULAR_DEPENDENCY` | Tasks would wait for each other |
| `SPRINT_RUNNING`, `SPRINT_STARTED`, `SPRINT_NOT_STARTED`, `SPRINT_COMPLETED` | One sprint runs at a time, and a completed one is fixed |
| `EMPTY_SPRINT`, `SPRINT_DATES` | Add tasks, or change its dates, before starting |
| `TASK_CLOSED`, `SUBTASK` | Only open main tasks move between sprints |
| `PROJECT_ARCHIVED`, `OWNER_STAYS` | Restore the project, or choose another owner, first |
| `NOT_A_MEMBER` | Only people in the project can be assigned, own a risk or be mentioned |
| `NO_BUDGET`, `CURRENCY_FIXED`, `FUTURE_COST` | Set a budget first; its currency stays once money is spent; costs are not dated ahead |
| `RELEASED`, `EMPTY_RELEASE` | A release that is out is fixed; finish something before sending one out |
| `TOO_MANY_RECURRING`, `INVALID_RULE` | 50 repeating tasks a project; the message says what is wrong with the days |
| `INVALID_TEMPLATE`, `TEMPLATE_TOO_LARGE` | Choose another template; save it without tasks |
| `CHECKLIST_FULL` | 100 items at most |
| `DAY_CLOSED` | Daily reports cover today and the seven days before |
| `REPORT_CHANGED`, `ALREADY_REVIEWED`, `REPORT_APPROVED` | Read the report again |
| `OWN_REPORT` | Someone else must review it |
| `NOT_JOINED`, `ANNOUNCEMENTS_ONLY`, `CHANNEL_ARCHIVED` | Join first; only its managers write there; restore it first |
| `FIXED_PEOPLE`, `PROJECT_CHANNEL`, `EVERYONE_STAYS` | Its people cannot be changed here; the message says why |
| `LAST_MANAGER` | Make someone else a manager of the channel first |
| `NOT_COVERED`, `PERSON_UNAVAILABLE`, `NOBODY` | Choose someone who works where the channel belongs, or whom you can find in the directory |
| `INVALID_PLACE`, `INVALID_CHANNEL` | Choose where you work; the message says which settings clash |
| `EMPTY_MESSAGE`, `INVALID_THREAD`, `INVALID_FORWARD` | Write something; the message replied to or forwarded is gone |
| `TOO_MANY_REACTIONS` | 20 different reactions a message |
| `PUSH_OFF`, `UNKNOWN_PUSH_SERVICE` | Browser notifications have no keys here; the browser uses a service SpotWork does not know |
| `FILE_TYPE_BLOCKED`, `FILE_TOO_LARGE`, `EMPTY_FILE`, `NOT_A_FILE`, `NOT_A_RECORDING` | The upload is a program, too large, empty, not sent as `application/octet-stream`, or not sound |
| `FILE_INFECTED`, `SCANNER_DOWN` | A virus was found; nothing can be uploaded until the scanner answers again |
| `INVALID_FILE`, `TOO_MANY_FILES`, `TOO_MANY_UPLOADS` | The file is already used, is not the caller's or waited over a day; the task is full; 50 uploads are waiting |
| `FOLDER_EXISTS`, `FOLDER_NOT_EMPTY`, `INVALID_FOLDER`, `TOO_DEEP` | Choose another name; empty it first; it would be in itself; 8 levels |
| `CURRENT_VERSION`, `TOO_MANY_VERSIONS`, `PLACE_FULL` | It is in use already; 100 versions a document; 5,000 documents or 500 folders a place |
| `NOTHING_TO_FORWARD` | The message holds only files |
| `INVALID_TIME`, `INVALID_RANGE` | The times clash, or cover too long; the message says which |
| `NOT_REPEATING`, `INVALID_DAY` | Only a day on which a repeating event takes place can be cancelled by itself |
| `EVENT_CANCELLED`, `INVALID_CALENDAR` | It is over for good; choose a department of that organisation |
| `KEY_ENDED`, `KEY_NOT_ALLOWED`, `TOO_MANY_KEYS` | Make a new key; it opens only some routes, or only reads; end one first |
| `INVALID_ADDRESS`, `TOO_MANY_WEBHOOKS`, `NOT_FAILED` | The message says what is wrong with the address; 50 webhooks a company; only a failed message can be sent again |
| `BAD_SIGNATURE`, `INVALID_BODY`, `TOO_MANY_REPOSITORIES` | The secret at GitHub or GitLab is wrong; choose JSON there; 10 repositories a project |
| `INVALID_AUTOMATION`, `NOT_A_MEMBER`, `TOO_MANY_AUTOMATIONS` | The message says what is missing; choose people of the project; 50 a project |
| `AUTOMATION_CHANGED` | Someone else changed it. Read it again |
| `CHECKLIST_RUNNING`, `CHECKLIST_CLOSED` | One checklist for joining or leaving at a time; open a finished one again to change it |
| `STILL_GIVEN`, `NOT_GIVEN`, `RETIRED` | Take the thing back first; nobody has it; it is no longer used |
| `SWAP_OPEN`, `SWAP_WAITS`, `SWAP_CLOSED`, `NO_PLANNER`, `INVALID_SHIFT` | A colleague was asked already; the colleague has not agreed yet; it was settled, or the shift has begun; nobody plans for both; the shift asked for in return is not theirs any more |
| `SHIFT_OVERLAP`, `INVALID_TIMES`, `SAME_WEEK` | Someone works then already; the times make no shift; copy to another week |
| `CASE_CLOSED`, `STILL_KEPT`, `HANDLER_NEEDED`, `NO_READER`, `READER_GONE`, `HAS_READER` | Open the HR case again first; it is still kept; name who can open it; nobody in HR can read it yet; the chosen reader cannot open it any more, choose again; someone reads it already |
| `TOO_MANY_TRIES` | Five wrong tries at the earlier password; wait 15 minutes |
| `RATE_LIMITED` | Wait a minute |

## Watching and own data

- `GET /health/checks` and `GET /health/metrics` take `Authorization: Bearer <MONITOR_TOKEN>`. The first answers 503 with `NEEDS_ATTENTION` when something is wrong; the second is in the format of Prometheus.
- `POST /auth/my-data` with one's `password` answers with what SpotWork holds about the caller, as listed in `my-data.service.ts`. Files are named, not contained.

## Live updates

Connect with Socket.IO, WebSocket only, at `/api/v1/live` with `auth: { token }`. The server sends `event`, whose
kinds are in `src/live/live.dto.ts`. Events may be lost: after every connection, ask for what is on screen again.
Send each message with a random `clientId`, and repeat the same one when unsure whether it arrived.

## Adding an endpoint

Validate with a DTO in a `*.dto.ts` file, guard with `@RequirePermission` (project routes instead
start from `visibleProjects`, since members may hold no role), check scope in the service, audit changes in the same transaction. Then run `npm run build && npm run openapi`
in the backend and `npm run api:types && npm run shared:sync` in the frontend. The
authorisation tests pick the new route up on their own and fail if it is unprotected.
