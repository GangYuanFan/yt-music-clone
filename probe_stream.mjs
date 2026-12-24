import { Innertube, Platform } from 'youtubei.js';

// v18.3.0 ships a throwing stub for eval; official fix per ytjs.dev docs:
Platform.shim.eval = async (data) => new Function(data.output)();

const yt = await Innertube.create();
const info = await yt.music.getInfo('SJKoWAd5ySo');
const fmt = info.chooseFormat({ quality: 'best', type: 'audio', format: 'mp4' });
console.log('ITAG:', fmt.itag, 'MIME:', fmt.mime_type);

const url = await fmt.decipher(yt.session.player);
console.log('URL typeof:', typeof url, 'len:', url?.length);
console.log('URL head:', url?.slice?.(0, 80));
if (typeof url === 'string') {
  const r = await fetch(url, { headers: { Range: 'bytes=0-1023' } });
  console.log('UPSTREAM:', r.status, r.headers.get('content-type'), 'clen:', r.headers.get('content-length'), 'crange:', r.headers.get('content-range'));
  const buf = await r.arrayBuffer();
  console.log('BODY bytes:', buf.byteLength);
}
