# Design system

Source: `shared/`. Tokens are in `shared/styles.css`, components in `shared/ui`, the frame around every page in `shared/shell`.

- **Identity**: follows the owner's prototype of the staff app: navy sidebar, white top bar, blue banner, white cards on pale grey,
  Inter. Some of its colours were darkened slightly until text on them met 4.5:1. Counts that want attention are white on red.
  Each organisation has its own coloured **spot** beside its name.
- **Nothing in the prototype's sample data is used.** Every name, figure and percentage comes from the API.
- **Shared work**: a screen both applications use, such as the task panel, boards, calendar or requests, lives in `shared/work`,
  never in one application's `features`. The gold of administration comes from tokens overridden under `[data-app='admin']`.
- **Two applications, one language**: administration is navy throughout, its top bar included, with gold for the page you are on, so nobody
  mistakes it for the workspace.
- **Colour roles, never raw values**: `ink`, `muted`, `surface`, `primary`, `good`, `warn`, `bad`. Inside the sidebar and the bar,
  `on-nav` and `on-bar` give the same components colours that suit them.
- **Status is always written**, never shown by colour alone. In charts, completed is green, pending amber, in progress blue and blocked
  orange, in that order. These were checked for the common kinds of colour blindness; green and amber are close in the light
  theme, so each part keeps its name and number beside it.
- **Figures lead somewhere**: `StatCard` opens the list it counts, and the browser tests compare the two.
- **A task opens beside the work** it was clicked in. Its panel covers everything on a phone, returns the keyboard to where it was, and has a page of its own for a longer look.
- **States**: `QueryView` gives every list loading, error with retry, and loaded states; `EmptyState` says what to do next.
- **Forms**: `Field` connects label, hint and error. **Confirmation**: `ConfirmButton`, whose button names the action.
- **Navigation** lists a module or a view only once it works and the person may use it.
- **Keyboard**: `Ctrl K` searches. Letters such as `g` then `p` can be switched off, for people who dictate or press keys by accident.

The browser tests scan every screen against WCAG 2.2 A and AA rules in light and dark, and
check that nothing scrolls sideways at 360 px. Automated scans find only some problems;
a screen reader review is part of Phase 7.
