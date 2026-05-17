const DAYS   = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

function ordinal(n) {
  const s = ['th','st','nd','rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function formatDate(d) {
  return `${DAYS[d.getDay()]}, the ${ordinal(d.getDate())} of ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function offsetDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

const DATE_RE = /(?:what(?:'s|\s+is|\s+was|\s+will\s+\w+\s+be)?[\w\s]*?\b)(yesterday|today|tomorrow|in\s+(\d+)\s+(day|week|month)s?|(\d+)\s+(day|week|month)s?\s+ago)/i;

export default async function dateIntent(text) {
  const m = text.match(DATE_RE);
  if (!m) return null;

  const token = m[1].toLowerCase().trim();
  const now   = new Date();
  let offset  = 0;
  let label   = token;

  if (token === 'yesterday')     { offset = -1; }
  else if (token === 'today')    { offset =  0; }
  else if (token === 'tomorrow') { offset = +1; }
  else {
    const inMatch  = token.match(/^in\s+(\d+)\s+(day|week|month)s?$/);
    const agoMatch = token.match(/^(\d+)\s+(day|week|month)s?\s+ago$/);
    const ref      = inMatch || agoMatch;
    if (!ref) return null;
    const n    = parseInt(ref[1]);
    const unit = ref[2];
    const mult = unit === 'week' ? 7 : unit === 'month' ? 30 : 1;
    offset     = inMatch ? +(n * mult) : -(n * mult);
  }

  const dated = formatDate(offsetDays(now, offset));

  if (offset === 0)  return `today is ${dated}`;
  if (offset === -1) return `yesterday was ${dated}`;
  if (offset === +1) return `tomorrow will be ${dated}`;
  if (offset > 0)    return `in ${label.replace(/^in\s+/, '')} it will be ${dated}`;
  return `${label} it was ${dated}`;
}
