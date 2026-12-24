// debug8: client URL + matching UA on mid-file range
import { Innertube, Platform } from 'youtubei.js';
Platform.shim.eval = async (data) => new Function(data.output)();
const uas = {
  IOS: { 'User-Agent': 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_1_0 like Mac OS X;)', 'X-Goog-Api-Format-Version': '2' },
  ANDROID: { 'User-Agent': 'com.google.android.youtube/19.44.38 (Linux; U; Android 11) gzip', 'X-Goog-Api-Format-Version': '2' },
};
for (const client of ['IOS', 'ANDROID']) {
  try {
    const yt = await Innertube.create({ client });
    const info = await yt.music.getInfo('WUhZz2RNsRg');
    let fmt;
    try { fmt = info.chooseFormat({ quality: 'best', type: 'audio', format: 'mp4' }); } catch { console.log(client, 'no mp4 fmt'); continue; }
    const url = await fmt.decipher(yt.session.player);
    const h = uas[client];
    const r0 = await fetch(url, { headers: { ...h, Range: 'bytes=0-1' } });
    const total = r0.headers.get('content-range')?.split('/')[1];
    const r1 = await fetch(url, { headers: { ...h, Range: 'bytes=0-1048575' } });
    let n1 = 0; try { n1 = (await r1.arrayBuffer()).byteLength; } catch {}
    const r2 = await fetch(url, { headers: { ...h, Range: 'bytes=1048576-2097151' } });
    console.log(client, 'probe:', r0.status, 'chunk1:', r1.status, n1, 'chunk2:', r2.status, r2.headers.get('content-range') || '');
    try { await r0.body?.cancel(); } catch {}
    try { await r2.body?.cancel(); } catch {}
  } catch (e) { console.log(client, 'ERR', e.message.slice(0, 100)); }
}
