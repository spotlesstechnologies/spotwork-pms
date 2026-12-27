# 4. Roles are granted at a scope

**Decision.** A grant joins a person, a role and a place in the hierarchy. Reaching child organisations is an explicit choice on the grant, not implied.

**Why.** Someone may lead one team and be ordinary staff elsewhere. Implicit inheritance would show every subsidiary to anyone employed by the parent.

**Consequence.** Checks need the resource's full place, so every future table carries `organisationId`, and `departmentId` or `teamId` where they apply.
