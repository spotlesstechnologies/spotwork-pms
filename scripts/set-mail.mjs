// Used by set-mail.ps1, which asks for the values. The password is never shown.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { MAIL_HOST: host, MAIL_PORT: port, MAIL_ADDRESS: address, MAIL_PASSWORD: password, LOCALAPPDATA } = process.env;
const file = process.env.MAIL_FILE || join(LOCALAPPDATA, 'spotwork-mail.env');
if (!host || !password || !/^\d+$/.test(port ?? '') || !/^[^\s@<>"]+@[^\s@<>"]+$/.test(address ?? '')) {
  console.error('Something was left out, or the address or port is not right. Nothing was saved.');
  process.exit(1);
}
const nodemailer = createRequire(join(import.meta.dirname, '../spotwork-backend/package.json'))('nodemailer');
// Port 465 is encrypted from the start. On any other, encryption is insisted on before the password is sent.
const url = `${port === '465' ? 'smtps' : 'smtp'}://${encodeURIComponent(address)}:${encodeURIComponent(password)}@${host}:${port}${port === '465' ? '' : '?requireTLS=true'}`;
const from = `SpotWork <${address}>`;
try {
  console.log(`Sending a test message to ${address}...`);
  await nodemailer.createTransport(url, { connectionTimeout: 20_000, greetingTimeout: 20_000, socketTimeout: 30_000 }).sendMail({
    from,
    to: address,
    subject: 'SpotWork can send email',
    text: 'This is a test. If you can read it, SpotWork can use this mailbox.',
  });
} catch (e) {
  const why = {
    EAUTH: 'The server refused the address or password.',
    EDNS: 'That outgoing server was not found. Check its name.',
    ENOTFOUND: 'That outgoing server was not found. Check its name.',
    ETIMEDOUT: 'The server did not answer. Check its name, and try the other port (465 or 587).',
    ECONNECTION: 'The server did not answer. Check its name, and try the other port (465 or 587).',
    ESOCKET: 'A secure connection could not be made. Check the name of the server, and try the other port (465 or 587).',
  };
  console.error(`\nIt did not work, and nothing was saved. ${why[e.code] ?? 'The server refused the message.'}\nDetails: ${String(e.message).replaceAll(password, '***')}`);
  process.exit(1);
}
writeFileSync(file, `SMTP_URL="${url}"\nMAIL_FROM="${from}"\n`, { mode: 0o600 });
console.log(`\nIt worked. Look for the message in the inbox of ${address}, and in its spam folder.\nThe settings are kept in ${file}. That file holds the password, so do not share it.\nSpotWork does not use them yet.`);
