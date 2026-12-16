import { readFileSync } from 'node:fs';

const template = readFileSync(new URL('template.html', import.meta.url), 'utf8');
const sharing = readFileSync(new URL('sharing.html', import.meta.url), 'utf8');
const entities = { '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;', "'": '&#39;' };
const escape = value => value.replace(/[&<>"']/g, ch => entities[ch]);

function requireText(value, key) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Missing text for ${key}`);
}

function timestamp(value) {
  // Require a local date, clock time and offset. Date.parse alone normalizes February 30.
  const match = typeof value === 'string' && value.match(/^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:Z|[+-]\d\d:\d\d)$/);
  if (!match || !Number.isFinite(Date.parse(value)) ||
      new Date(match[1]).toISOString().slice(0, 10) !== match[1]) {
    throw new Error(`Expected an ISO date and time with an offset, received ${value}`);
  }
  return Date.parse(value);
}

export function validate(config, guests) {
  if (config.baseUrl !== undefined) {
    const url = new URL(config.baseUrl);
    if (url.protocol !== 'https:' || url.search || url.hash || url.username || url.password ||
        !config.baseUrl.endsWith('/')) throw new Error('Use an HTTPS baseUrl ending with a slash');
  }
  if (!Array.isArray(config.partners) || config.partners.length !== 2) throw new Error('Provide two partners');
  config.partners.forEach(value => requireText(value, 'partner'));
  for (const key of ['location', 'opening', 'closing']) requireText(config[key], key);
  if (typeof config.generalPage !== 'boolean') throw new Error('Set generalPage to true or false');
  if (config.subtitle !== undefined && typeof config.subtitle !== 'string') throw new Error('Invalid subtitle');
  if (!Array.isArray(config.events) || ![1, 2].includes(config.events.length)) throw new Error('Provide one or two events');
  const scenes = new Set();
  let previousEnd = -Infinity;
  for (const event of config.events) {
    if (!['day', 'night'].includes(event.scene) || scenes.has(event.scene) || scenes.has('night')) {
      throw new Error('Use day, night or both in that order');
    }
    scenes.add(event.scene);
    for (const key of ['label', 'venue', 'address', 'description']) requireText(event[key], key);
    const start = timestamp(event.start), end = timestamp(event.end);
    if (start < previousEnd || end <= start) throw new Error('Check event order and end times');
    previousEnd = end;
    if (!Array.isArray(event.schedule) || !event.schedule.length) throw new Error('Provide a schedule');
    for (const row of event.schedule) {
      if (!Array.isArray(row) || row.length !== 2) throw new Error('Expected a time and an activity');
      row.forEach(value => requireText(value, 'schedule'));
    }
  }
  if (!Array.isArray(guests)) throw new Error('Expected a guest list');
  const ids = new Set();
  for (const guest of guests) {
    requireText(guest.name, 'guest name');
    requireText(guest.id, 'guest id');
    if (ids.has(guest.id)) throw new Error('Duplicate guest id');
    ids.add(guest.id);
    if (!Array.isArray(guest.events) || !guest.events.length ||
        new Set(guest.events).size !== guest.events.length || guest.events.some(scene => !scenes.has(scene))) {
      throw new Error('Select valid, distinct events for each guest');
    }
  }
}

// Preserve the calendar day at the venue, regardless of the build machine's time zone.
function dateLabel(event, options) {
  return new Date(event.start.slice(0, 10)).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });
}

const fullDate = event => dateLabel(event, { dateStyle: 'full' });
const month = event => dateLabel(event, { month: 'long', year: 'numeric' });

export function renderSharing(config, links) {
  const items = links.map(({ name, events, path }) => {
    const invited = config.events.filter(event => events.includes(event.scene));
    const group = invited.map(event => event.label).join(' & ');
    const dates = invited.map(event => event.label + ' on ' + fullDate(event)).join(' and ');
    const url = config.baseUrl ? new URL(path, config.baseUrl).href : '';
    const message = `Dear ${name},\n\nWe would love to have you with us for our ${dates} in ${config.location}.\n\n${url}\n\nWith love,\n${config.partners.join(' & ')}`;
    return { name, group, url, message, preview: '../dist/' + path + 'index.html' };
  });
  return sharing.replace('{{items}}', () => JSON.stringify(items).replaceAll('<', '\\u003c'));
}

function scratchCard(events) {
  const days = events.filter((event, i) => !i || event.start.slice(0, 10) !== events[0].start.slice(0, 10));
  if (month(days[0]) !== month(days.at(-1))) {
    return days.map(event => `<p class="multi-date">${fullDate(event)}</p>`).join('');
  }
  return `<p class="small">${days.map(e => dateLabel(e, { weekday: 'long' })).join(' and ')}</p>
            <p class="big">${days.map(e => dateLabel(e, { day: 'numeric' })).join(' <i>&amp;</i> ')}</p>
            <p class="mon">${month(days[0])}</p>`;
}

function sign(event) {
  const night = event.scene === 'night';
  return `<div class="pface${night ? ' nt' : ''}" id="${night ? 'pNight' : 'pDay'}">
            <div class="shadow"><div class="ptag pp" data-torn="${night ? 41 : 31}">
              <p class="day">${fullDate(event)}</p>
              <h2>${escape(event.label)}</h2>
            </div></div>
          </div>`;
}

function sheet(event, couple) {
  const place = event.venue + ', ' + event.address;
  const directions = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(place);
  const rows = event.schedule.map(([time, activity]) =>
    `<li><b>${escape(time)}</b><span>${escape(activity)}</span></li>`).join('\n            ');
  return `<div class="dwrap rise" id="${event.scene}">
    <div class="dsheet" data-paper="#f3e7cc" data-seed="${event.scene === 'day' ? 33 : 43}"
         data-ev data-name="${escape(event.label)}" data-title="${escape(event.label)} | ${couple}"
         data-start="${event.start}" data-end="${event.end}" data-place="${escape(place)}">
      <h3>${escape(event.label)}</h3>
      <div class="dgrid">
        <div>
          <p class="d-lead">${escape(event.description)}</p>
          <span class="lbl">Schedule · ${fullDate(event)}</span>
          <ul class="sched">${rows}</ul>
        </div>
        <div class="meta">
          <div><span class="lbl">Venue</span><p class="val">${escape(event.venue)}</p>
          <p class="addr">${escape(event.address)}</p></div>
          <div class="actions">
            <a class="btn" href="${escape(directions)}" target="_blank" rel="noreferrer">Get directions</a>
            <a class="btn alt" data-cal target="_blank" rel="noreferrer">Add to calendar</a>
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

export function render(config, guest) {
  const events = config.events.filter(event => !guest || guest.events.includes(event.scene));
  const [first, second] = config.partners.map(escape);
  const couple = `${first} &amp; ${second}`;
  const labels = events.map(event => escape(event.label)).join(' &amp; ');
  const location = escape(config.location);
  const recipient = guest ? escape(guest.name) : 'You are invited';
  const values = {
    first, second, couple, labels, recipient, location,
    title: `${recipient} | ${couple} | ${labels}`,
    description: `${location} · ${events.map(e => escape(e.label) + ' on ' + fullDate(e)).join(' · ')}`,
    salutation: guest ? `<span class="en-to">${labels} invitation for</span>` : '',
    assets: guest ? '../' : './',
    opening: escape(config.opening),
    closing: escape(config.closing),
    subtitle: config.subtitle ? `<p class="subtitle" dir="auto">${escape(config.subtitle)}</p>` : '',
    invitation: `invite ${guest ? '<strong>' + recipient + '</strong><br>' : 'you '}to celebrate their wedding`,
    firstEvent: escape(events[0].label),
    month: month(events[0]),
    year: events[0].start.slice(0, 4),
    dateReveal: scratchCard(events),
    dates: events.map(e => `<div><b>${escape(e.label)}</b><span>${dateLabel(e, { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>`).join(''),
    signs: events.map(sign).join('\n'),
    transition: events.length === 2 ? `<div class="duskline" id="duskline"><div class="shadow">
      <div class="dl pp" data-torn="51"><span>Under the stars</span><b>${escape(events[1].label)}</b></div>
    </div></div>` : '',
    details: events.map(e => sheet(e, couple)).join('<div id="gapB"></div>')
  };
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!Object.hasOwn(values, key)) throw new Error('Unknown template field ' + key);
    return values[key];
  });
}
