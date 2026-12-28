# 0024: Whiteboards

Accepted, December 2026.

## Who opens a board

A board is private to its maker until they open it to people, or to a project, department or company where they themselves belong. No role opens a private board. The maker also
chooses whether a place may only look or also draw.

## Drawing together

A board is a set of things, each with an id. Changes are saved one thing at a time and each batch gets the next number of the board. A browser asks for everything
after the last number it knows, so a lost connection only means a longer answer. When two people change the same thing at the same moment, the later change counts; changes to
different things never disturb each other. Deleted things are kept as marks, so that others learn of it.

Everything is drawn from known shapes with checked numbers. A board has no HTML and no links to pictures.

We chose this over a library for shared documents. Things on a board rarely need merging, the rules stay on the server, and PostgreSQL remains the only store.

## Live updates

The API lets a connection into a board's room only after checking that its person may open the board. When a board is closed to someone, or deleted, everybody is sent out, and
those who may still open it come back by themselves. The messages say *that* something changed; the content is fetched with a request, which checks access again.
Pointers are the one exception: a position and a person, never stored.

## Without a mouse

The things on a board can be reached and moved with the keyboard, and are listed in words beside the drawing.
