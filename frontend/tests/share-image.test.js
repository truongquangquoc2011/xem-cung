import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import handler from '../api/share-image.js';
const id='sunny-dancer';
const backdrop='https://phimimg.com/uploads/movies/sunny-dancer-thumb.webp';
const poster='https://phimimg.com/uploads/movies/sunny-dancer-poster.webp';
function response() { return { statusCode: 0, headers: {}, output: null,
  status(code) { this.statusCode=code; return this; }, setHeader(k,v) {this.headers[k]=v;},
  end() {return this;}, send(data) {this.output=data; return this;}
}; }
const request=()=>({ method:'GET', query:{phim:id} });

describe('same-domain link preview JPEG',()=>{
  beforeEach(()=>{ vi.stubEnv('SHARE_API_ORIGIN','https://backend.example.test'); vi.stubEnv('VITE_API_URL','https://backend.example.test'); });
  afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
  it('converts a landscape WebP into 1200x630 JPEG', async()=>{
    const webp=await sharp({create:{width:240,height:135,channels:3,background:'#ff0000'}}).webp().toBuffer();
    const mocked=vi.fn(async url=>String(url).includes('/api/movies/') ? new Response(JSON.stringify({id,title:'Sunny Dancer',backdrop,poster})) :
      new Response(webp,{headers:{'content-type':'image/webp'}}));
    vi.stubGlobal('fetch',mocked);
    const res=response();await handler(request(),res);
    const metadata=await sharp(res.output).metadata();
    expect(res.statusCode).toBe(200);
    expect(res.headers['Content-Type']).toBe('image/jpeg');
    expect(metadata).toMatchObject({format:'jpeg',width:1200,height:630});
    expect(String(mocked.mock.calls[1][0])).toBe(backdrop);
    // Simulate a messaging app cropping 1200x630 down to a centered 16:10 card.
    // The entire watermark, including its left edge, must survive inside the card.
    const card = await sharp(res.output).extract({left:96,top:0,width:1008,height:630}).png().toBuffer();
    const corner = await sharp(card).extract({left:24,top:40,width:247,height:64}).removeAlpha().raw().toBuffer();
    let white = 0;
    for (let i=0;i<corner.length;i+=3) if (corner[i]>225 && corner[i+1]>225 && corner[i+2]>225) white++;
    expect(white).toBeGreaterThan(100);
  });
  it('rejects arbitrary image origins and tries trusted poster',async()=>{
    const png=await sharp({create:{width:100,height:150,channels:3,background:'#00ff00'}}).png().toBuffer();
    const mocked=vi.fn(async url=>String(url).includes('/api/movies/') ?
      new Response(JSON.stringify({id,title:'Sunny',backdrop:'https://127.0.0.1/private',poster})) :
      new Response(png,{headers:{'content-type':'image/png'}}));
    vi.stubGlobal('fetch',mocked);
    const res=response();await handler(request(),res);
    expect(String(mocked.mock.calls[1][0])).toBe(poster);
    expect((await sharp(res.output).metadata()).format).toBe('jpeg');
  });
  it('returns a branded JPEG without caching if upstream is unavailable',async()=>{
    vi.stubGlobal('fetch',vi.fn(async()=>{throw new Error('offline');}));
    const res=response();await handler(request(),res);
    expect((await sharp(res.output).metadata())).toMatchObject({format:'jpeg',width:1200,height:630});
    expect(res.headers['Cache-Control']).toBe('no-store');
  });
});
