# 0022: The knowledge base

Accepted, December 2026.

## Spaces belong to a place

A space belongs to a company, a department or a project. Whoever works at the place reads it; the people of a project read its spaces. Contractors and guests read only
spaces of their projects and those they write in.

`knowledge.manage` lets someone create spaces at a place, choose writers and publish. Department heads hold it for their department. In a project, its managers do this and its
members write.

## Readers see what was published, never the draft

A page keeps the text being written apart from the published one. Readers, the search and the lists use only the published text. Pictures and files added to a
draft stay hidden from readers until the page is published.

Where a space asks for a review, writers send a page and someone who publishes there decides. A page that changes after it was sent goes back to being a draft, so nobody publishes
words they have not read. Every publication is kept as a version. Bringing one back makes it the draft; it is not published by itself.

## Two people on one page

Each save says which version it began from. If someone else saved in between, the save is refused and the writer keeps their text to copy. Text is not merged live. That
would need a second kind of storage and server for something that happens rarely on pages of this kind. Whiteboards, where it is common, do work live (ADR 0024).

## What may be in a page

The editor sends a tree, not HTML. The API keeps only the kinds of node, mark and attribute it knows, checks every link, and drops the rest. The browser draws the tree with
React and never inserts HTML. So no page can carry a script, whoever wrote it.

## Nothing is deleted

Pages and spaces are put aside, and can be brought back. A published page can be put aside only by someone who could publish it.

Someone who has left a place is not told of new comments there, because even a title may be private.
