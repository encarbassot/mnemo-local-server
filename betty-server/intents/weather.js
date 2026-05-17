// Patterns: "weather in Madrid", "el tiempo en Barcelona", "weather tomorrow in Paris", "forecast for Rome"
const WEATHER_RE_TIME_FIRST = /(?:weather|forecast|el\s+tiempo)\s+(today|tomorrow|tonight)\s+(?:in|en|for|a)\s+(.+)/i;
const WEATHER_RE_PLACE_FIRST = /(?:what(?:'s|\s+is)\s+(?:the\s+)?weather(?:\s+like)?|weather|forecast|el\s+tiempo)\s+(?:in|en|for|a)\s+(.+)/i;

function describeWind(kmph) {
  const k = parseInt(kmph);
  if (k < 5)  return 'calm';
  if (k < 20) return `light winds at ${k} km/h`;
  if (k < 40) return `winds at ${k} km/h`;
  return `strong winds at ${k} km/h`;
}

export default async function weatherIntent(text) {
  const clean = text.trim().replace(/[.,!?]+$/, '');

  let location = null;
  let when     = 'now';

  const mTime = clean.match(WEATHER_RE_TIME_FIRST);
  if (mTime) { when = mTime[1].toLowerCase(); location = mTime[2].trim(); }
  else {
    const mPlace = clean.match(WEATHER_RE_PLACE_FIRST);
    if (mPlace) location = mPlace[1].trim();
  }

  if (!location) return null;

  console.log(`[weather] fetching for "${location}", when=${when}`);

  let data;
  try {
    const res = await fetch(`https://wttr.in/${encodeURIComponent(location)}?format=j1`, {
      headers: { 'User-Agent': 'betty-van-assistant' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    data = await res.json();
  } catch (e) {
    console.error('[weather] fetch failed:', e.message);
    return null;
  }

  if (when === 'now' || when === 'today' || when === 'tonight') {
    const cur  = data.current_condition[0];
    const temp = cur.temp_C;
    const desc = cur.weatherDesc[0].value.toLowerCase();
    const wind = describeWind(cur.windspeedKmph);
    return `In ${location} it's currently ${temp}°C and ${desc}, ${wind}.`;
  }

  if (when === 'tomorrow') {
    const day   = data.weather[1]; // index 0 = today, 1 = tomorrow
    const min   = day.mintempC;
    const max   = day.maxtempC;
    const desc  = day.hourly[4]?.weatherDesc[0]?.value?.toLowerCase() ?? 'mixed conditions';
    return `Tomorrow in ${location} expect ${min} to ${max}°C and ${desc}.`;
  }

  return null;
}
