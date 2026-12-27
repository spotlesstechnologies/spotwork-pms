# 0019: Forms, surveys and polls

Accepted, December 2026.

## No role opens the answers

Answers can hold private matters. Only the owner of a form and the readers they name can read them. `form.manage` lets someone create and close forms,
not read them. When an owner has left, someone with that permission can take a form over. That opens its answers, so it goes in the audit log.

## Anonymous means anonymous

An anonymous answer is stored without a name or a time, under a random id. That someone has answered is a separate row, also without a time,
and with no link to the answer. The person writing the answer can still give themselves away by what they write, and the form tells them so.

Results of an anonymous form stay hidden until five people have answered. A form that starts a request cannot be anonymous, and the database refuses it.

## Questions are one document

They are kept as JSON, checked by the API, and settled by the first answer, so results never mix two versions of a question. A form that has been answered can be closed, not deleted.
