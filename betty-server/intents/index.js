import rivescriptIntent from './rivescript.js';
import dateIntent       from './date.js';
import weatherIntent    from './weather.js';
import conversionIntent from './conversion.js';
import mathIntent       from './math.js';

// Order matters — most specific first, math last (broadest match)
const INTENTS = [rivescriptIntent, dateIntent, weatherIntent, conversionIntent, mathIntent];

export async function intentRouter(text) {
  for (const intent of INTENTS) {
    const reply = await intent(text);
    if (reply !== null) {
      console.log(`[intent:${intent.name}] matched`);
      return reply;
    }
  }
  return null;
}
