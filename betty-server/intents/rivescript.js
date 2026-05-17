import RiveScript from 'rivescript';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BRAIN_DIR  = path.join(__dirname, '..', 'betty', 'brain');

const rs = new RiveScript({ utf8: true, debug: false });

let ready = false;

rs.loadDirectory(BRAIN_DIR).then(() => {
  rs.sortReplies();
  ready = true;
  console.log('[rivescript] brain loaded');
}).catch(e => console.error('[rivescript] load error:', e));

export default async function rivescriptIntent(text) {
  if (!ready) return null;
  try {
    const reply = await rs.reply('user', text.toLowerCase().trim());
    if (!reply || reply.startsWith('ERR:')) return null;
    return reply;
  } catch {
    return null;
  }
}
