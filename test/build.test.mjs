import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { render, validate } from '../src/render.mjs';

const sample = () => JSON.parse(readFileSync('examples/invitation.json', 'utf8'));

test('venue dates use the supplied offset and support month boundaries', () => {
  const config = sample();
  config.events[0].start = '2030-05-31T23:30:00-06:00';
  validate(config, []);
  const html = render(config);
  assert.match(html, /Friday, 31 May 2030/);
  assert.match(html, /Sunday, 16 June 2030/);
  assert.match(html, /data-start="2030-05-31T23:30:00-06:00"/);
});

test('invalid dates and event selections fail before publishing', () => {
  const config = sample();
  const guest = { id: 'one', name: 'Guest', events: ['night'] };
  assert.throws(() => validate(config, [guest, guest]), /Duplicate/);
  assert.throws(() => validate(config, [{ ...guest, events: [] }]), /valid/);
  assert.throws(() => validate(config, [{ ...guest, events: ['other'] }]), /valid/);
  assert.throws(() => validate({ ...config, baseUrl: 'http://example.org/' }, []), /HTTPS/);
  config.events[0].start = '2030-02-30T10:00:00Z';
  assert.throws(() => validate(config, []), /ISO/);
});

test('only selected event details appear in an invitation', () => {
  const config = sample();
  for (const [index, event] of config.events.entries()) {
    const html = render(config, { name: '<Guest & Family>', events: [event.scene] });
    const excluded = config.events[1 - index];
    assert.ok(html.includes('&lt;Guest &amp; Family&gt;'));
    assert.ok(html.includes(event.label) && html.includes(event.address));
    assert.ok(!html.includes(excluded.label) && !html.includes(excluded.address));
    assert.ok(!html.includes(excluded.start));
    assert.equal(html.match(/data-cal/g).length, 1);
    assert.ok(!html.includes('{{'));
  }
});

test('build keeps the guest index private and replaces stale invitations', t => {
  const dir = mkdtempSync(join(tmpdir(), 'paper-wedding-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const item of ['build.mjs', 'src', 'examples']) cpSync(item, join(dir, item), { recursive: true });
  const build = () => execFileSync(process.execPath, ['build.mjs'], { cwd: dir });
  const read = file => readFileSync(join(dir, file), 'utf8');
  const write = (file, value) => writeFileSync(join(dir, 'private', file), JSON.stringify(value));
  build();
  assert.match(read('dist/index.html'), /Partner One/);
  mkdirSync(join(dir, 'private'));
  write('invitation.json', { ...sample(), generalPage: false, baseUrl: 'https://example.org/invite/' });
  const guests = JSON.parse(read('examples/guests.json'));
  guests[1].name = 'Guest </script> $&';
  write('guests.json', guests);
  build();
  const links = JSON.parse(read('private/links.json'));
  assert.equal(links.length, 2);
  assert.ok(!read('dist/index.html').includes('Partner One'));
  assert.ok(!read('private/share.html').includes('Guest </script>'));
  assert.ok(read('private/share.html').includes('https://example.org/invite/' + links[1].path));
  for (const link of links) {
    assert.match(link.path, /^[a-f0-9]{32}\/$/);
    assert.ok(!read('dist/' + link.path + 'index.html').includes(links.find(other => other !== link).path));
  }
  assert.ok(!readdirSync(join(dir, 'dist')).some(name => /share|links|guests|json/.test(name)));
  guests[1].name = 'Updated Guest';
  write('guests.json', guests.slice(1));
  build();
  assert.ok(!existsSync(join(dir, 'dist', links[0].path)));
  assert.match(read('dist/' + links[1].path + 'index.html'), /Updated Guest/);
});
