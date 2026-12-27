# Design system

Source: `shared/`. Tokens are in `shared/styles.css`, components in `shared/ui`.

- **Identity**: petrol ink, with one amber spot in the mark. Each organisation has its own
  coloured **spot**, shown beside its name everywhere, so people working across brands always know where they are.
- **Two applications, one language**: the admin portal's navigation is always dark, so nobody
  mistakes it for the workspace.
- **Colour roles, never raw values**: `ink`, `muted`, `surface`, `primary`, `good`, `warn`, `bad`.
  Status is always written, never shown by colour alone.
- **Panels, not card grids**: one bordered surface per subject, with rows inside.
- **States**: `QueryView` gives every list loading, error with retry, and loaded states;
  `EmptyState` says what to do next. Failures appear beside the control that failed; toasts only confirm success.
- **Forms**: `Field` connects label, hint and error. **Confirmation**: `ConfirmButton`, whose button names the action.
- **Navigation** lists a module only once it works and the person may use it.

The browser tests scan every screen against WCAG 2.2 A and AA rules in light and dark, and
check that nothing scrolls sideways at 360 px. Automated scans find only some problems;
a screen reader review is Phase 6 work.
