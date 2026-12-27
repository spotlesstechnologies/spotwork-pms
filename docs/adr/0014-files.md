# 0014: Files

Accepted, December 2026.

## Upload first, use after

`POST /files` takes one file as the whole body of the request and answers with its id. The id is then given to a task, a
report or a message. So a screen can show progress, a message is still sent exactly once, and every place that takes files
works the same way.

Until it is used, only whoever uploaded it can open it. If a day passes, it is deleted. A file belongs to one place
at most, and the database enforces that.

## Contents go through the API

Azure can give out signed links that let a browser fetch a file directly. That would save the API some work, but
anyone holding such a link can open the file until it expires, and the scan would come after the upload. Instead every download asks again
whether this person may see the task, report or message. Someone taken out of a private channel loses its files at that moment.

The API writes an upload to a temporary file and never holds it in memory. Files are limited to 25 MB (`MAX_FILE_MB`), which also
suits ClamAV's usual limits. Larger films would need signed links, and another decision.

## Scanned before it is kept

ClamAV checks each file before it is stored. Anything but a clear "OK" is a refusal: when the scanner is
down, uploads stop. Production does not start without one. In development there may be none; files are then marked
"not checked for viruses" wherever they are shown.

Programs and scripts are refused by name as well, as no scanner knows every new one. This does not look inside archives; ClamAV does.

## What a file is, its contents decide

A browser says what type a file is, and can be made to say anything. The first bytes decide instead, and only pictures
and voice notes are ever shown in a page. SVG is not among them, because it can carry scripts. The rest is
only ever downloaded.

## Storage

Two drivers sit behind one small interface: a folder, and Azure Blob Storage. Contents are stored under the id. Names, owners and
places are in the database. The folder suits one server; several need Azure.

## Deleting

Taking a file away frees its row at once, in the same transaction, so nobody can open it again. An hourly job then deletes
the contents, and only then the row, so a failure in storage is tried again and never forgotten.
