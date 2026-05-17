const UNIT_GROUPS = {
  length: {
    units: {
      km:  { factor: 1000,     names: ['km', 'kilometer', 'kilometers', 'kilometre', 'kilometres'] },
      m:   { factor: 1,        names: ['m', 'meter', 'meters', 'metre', 'metres'] },
      cm:  { factor: 0.01,     names: ['cm', 'centimeter', 'centimeters', 'centimetre', 'centimetres'] },
      mi:  { factor: 1609.344, names: ['mi', 'mile', 'miles'] },
      ft:  { factor: 0.3048,   names: ['ft', 'foot', 'feet'] },
      in:  { factor: 0.0254,   names: ['in', 'inch', 'inches'] },
    },
  },
  weight: {
    units: {
      kg:  { factor: 1,        names: ['kg', 'kilogram', 'kilograms'] },
      g:   { factor: 0.001,    names: ['g', 'gram', 'grams'] },
      lb:  { factor: 0.453592, names: ['lb', 'lbs', 'pound', 'pounds'] },
      oz:  { factor: 0.028350, names: ['oz', 'ounce', 'ounces'] },
    },
  },
  volume: {
    units: {
      l:   { factor: 1,        names: ['l', 'liter', 'liters', 'litre', 'litres'] },
      ml:  { factor: 0.001,    names: ['ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres'] },
      gal: { factor: 3.78541,  names: ['gal', 'gallon', 'gallons'] },
      floz:{ factor: 0.029574, names: ['fl oz', 'fluid ounce', 'fluid ounces'] },
    },
  },
  speed: {
    units: {
      kmh: { factor: 1,        names: ['kmh', 'km/h', 'kph', 'kilometers per hour', 'kilometres per hour'] },
      mph: { factor: 1.60934,  names: ['mph', 'miles per hour'] },
      ms:  { factor: 3.6,      names: ['m/s', 'meters per second', 'metres per second'] },
    },
  },
};

const TEMP_ALIASES = {
  c: ['c', '°c', 'celsius', 'centigrade'],
  f: ['f', '°f', 'fahrenheit'],
  k: ['k', 'kelvin'],
};

const aliasMap = {};
for (const [group, { units }] of Object.entries(UNIT_GROUPS)) {
  for (const [key, { names }] of Object.entries(units)) {
    for (const name of names) aliasMap[name.toLowerCase()] = { group, key };
  }
}
const tempAliasMap = {};
for (const [key, aliases] of Object.entries(TEMP_ALIASES)) {
  for (const a of aliases) tempAliasMap[a] = key;
}

function parseUnit(str) {
  const s = str.toLowerCase().trim().replace(/[.,!?]+$/, '');
  if (tempAliasMap[s]) return { type: 'temp', key: tempAliasMap[s] };
  if (aliasMap[s])     return { type: 'unit', ...aliasMap[s] };
  return null;
}

function convertTemp(value, from, to) {
  const c = from === 'c' ? value : from === 'f' ? (value - 32) * 5 / 9 : value - 273.15;
  if (to === 'c') return c;
  if (to === 'f') return c * 9 / 5 + 32;
  if (to === 'k') return c + 273.15;
}

function formatNumber(n) {
  return String(+n.toPrecision(6)).replace(/\.?0+$/, '');
}

const CONVERT_RE = /(?:convert\s+)?(\d+(?:[.,]\d+)?)\s+(.+?)\s+(?:to|in|into)\s+(.+)/i;

export default async function conversionIntent(text) {
  const m = text.replace(/[.,!?]+$/, '').match(CONVERT_RE);
  if (!m) return null;

  const value    = parseFloat(m[1].replace(',', '.'));
  const fromInfo = parseUnit(m[2]);
  const toInfo   = parseUnit(m[3]);
  if (!fromInfo || !toInfo) return null;

  if (fromInfo.type === 'temp' && toInfo.type === 'temp') {
    const result = convertTemp(value, fromInfo.key, toInfo.key);
    return `${value} ${m[2]} is ${formatNumber(result)} ${m[3]}`;
  }

  if (fromInfo.type === 'unit' && toInfo.type === 'unit') {
    if (fromInfo.group !== toInfo.group) return null;
    const { units } = UNIT_GROUPS[fromInfo.group];
    const base   = value * units[fromInfo.key].factor;
    const result = base / units[toInfo.key].factor;
    return `${value} ${m[2]} is ${formatNumber(result)} ${m[3]}`;
  }

  return null;
}
