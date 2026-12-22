import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const jpg = readFileSync(new URL('../public/share-home-v1.jpg', import.meta.url));
describe('homepage message preview', () => {
  it('provides a complete public OG image in the initial HTML', () => {
    expect(index).toContain('property="og:image" content="https://xem-cung.vercel.app/share-home-v1.jpg"');
    expect(index).toContain('property="og:image:type" content="image/jpeg"');
    expect(index).toContain('property="og:image:width" content="1200"');
    expect(index).toContain('property="og:image:height" content="630"');
    expect(index).toContain('name="twitter:card" content="summary_large_image"');
  });
  it('serves an actual landscape JPEG with a centered red and white brand mark', async () => {
    expect(await sharp(jpg).metadata()).toMatchObject({format:'jpeg',width:1200,height:630});
    const pixels=await sharp(jpg).extract({left:250,top:210,width:700,height:210}).removeAlpha().raw().toBuffer();
    let red=0, white=0;
    for(let i=0;i<pixels.length;i+=3){if(pixels[i]>155&&pixels[i+1]<90&&pixels[i+2]<95)red++;if(pixels[i]>220&&pixels[i+1]>220&&pixels[i+2]>220)white++;}
    expect(red).toBeGreaterThan(1000); expect(white).toBeGreaterThan(1000);
  });
});
