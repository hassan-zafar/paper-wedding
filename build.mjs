import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { render, renderSharing, validate } from './src/render.mjs';

const read = file => JSON.parse(readFileSync(file, 'utf8'));
const privateFile = 'private/invitation.json';
const guestFile = 'private/guests.json';
const keyFile = 'private/link-keys.json';
if (existsSync(guestFile) && !existsSync(privateFile)) throw new Error('Create private/invitation.json before adding guests');
const config = read(existsSync(privateFile) ? privateFile : 'examples/invitation.json');
const guests = existsSync(guestFile) ? read(guestFile) : [];
validate(config, guests);

const keys = new Map(existsSync(keyFile) ? Object.entries(read(keyFile)) : []);
const used = new Set();
for (const guest of guests) {
  if (!keys.has(guest.id)) keys.set(guest.id, randomBytes(16).toString('hex'));
  const code = keys.get(guest.id);
  if (typeof code !== 'string' || !/^[a-f0-9]{32}$/.test(code) || used.has(code)) {
    throw new Error('Invalid or duplicate link key');
  }
  used.add(code);
}

// Only replace our own build output. Stage first so a rendering failure leaves the old site intact.
if (existsSync('dist') && readdirSync('dist').length && !existsSync('dist/.paper-wedding')) {
  throw new Error('Move the existing dist directory before building');
}
const stage = mkdtempSync('.paper-build-');
try {
  for (const file of ['invitation.js', 'invitation.css', 'sound.js', 'paper.js']) {
    copyFileSync(join('src', file), join(stage, file));
  }
  const notice = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Invitation</title><p>Please open your personal invitation link.</p></html>';
  writeFileSync(join(stage, '.paper-wedding'), '');
  writeFileSync(join(stage, '404.html'), notice);
  writeFileSync(join(stage, 'index.html'), config.generalPage ? render(config) : notice);
  const links = [];
  for (const guest of guests) {
    const code = keys.get(guest.id);
    mkdirSync(join(stage, code));
    writeFileSync(join(stage, code, 'index.html'), render(config, guest));
    links.push({ name: guest.name, events: guest.events, path: code + '/' });
  }
  if (guests.length || existsSync(keyFile)) {
    const save = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
    save(keyFile, Object.fromEntries(keys));
    save('private/links.json', links);
    writeFileSync('private/share.html', renderSharing(config, links), { mode: 0o600 });
  }
  rmSync('dist', { recursive: true, force: true });
  renameSync(stage, 'dist');
} finally {
  rmSync(stage, { recursive: true, force: true });
}
console.log(`Built dist with ${guests.length} personal invitations.`);
