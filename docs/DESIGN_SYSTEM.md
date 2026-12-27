# Design system

Source: `shared/`. Tokens are in `shared/styles.css`, components in `shared/ui`, the frame around every page in `shared/shell`.

- **Identity**: navy sidebar, royal blue top bar, white panels on pale grey, Inter. The amber spot of the mark returns
  only for counts that want attention. Each organisation has its own coloured **spot** beside its name.
- **Two applications, one language**: administration is navy throughout, with gold for the page you are on, so nobody
  mistakes it for the workspace.
- **Colour roles, never raw values**: `ink`, `muted`, `surface`, `primary`, `good`, `warn`, `bad`. Inside the sidebar and the bar,
  `on-nav` and `on-bar` give the same components colours that suit them.
- **Status is always written**, never shown by colour alone. In charts, completed is green, pending amber, in progress blue and blocked
  orange, in that order. These were checked for the common kinds of colour blindness; green and amber are close in the light
  theme, so each part keeps its name and number beside it.
- **Figures lead somewhere**: `StatCard` opens the list it counts, and the browser tests compare the two.
- **States**: `QueryView` gives every list loading, error with retry, and loaded states; `EmptyState` says what to do next.
- **Forms**: `Field` connects label, hint and error. **Confirmation**: `ConfirmButton`, whose button names the action.
- **Navigation** lists a module or a view only once it works and the person may use it.
- **Keyboard**: `Ctrl K` searches. Letters such as `g` then `p` can be switched off, for people who dictate or press keys by accident.

The browser tests scan every screen against WCAG 2.2 A and AA rules in light and dark, and
check that nothing scrolls sideways at 360 px. Automated scans find only some problems;
a screen reader review is part of Phase 7.
