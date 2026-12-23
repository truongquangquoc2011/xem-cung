import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QualityControl } from './QualityControl';

const shared = { selected: -1, open: true, onOpenChange: () => {}, onSelect: () => {}, sharpness: 'off' as const, onSharpnessChange: () => {} };
describe('compact quality menu', () => {
  it('shows a fixed source resolution once inside the menu, plus sharpening levels', () => {
    const html = renderToStaticMarkup(<QualityControl {...shared} options={[]} actualHeight={960} mode="fixed" />);
    const menu = html.slice(html.indexOf('class="cp-quality-menu"'));
    expect(menu.match(/960p/g)).toHaveLength(1);
    expect(menu).toContain('Chất lượng gốc');
    expect(menu).toContain('Tăng độ nét');
    expect(menu).toContain('Vừa');
    expect(menu).toContain('Cao');
  });
  it('shows only preferred resolutions which exist in HLS and auto', () => {
    const html = renderToStaticMarkup(<QualityControl {...shared} options={[{index:0,height:360,bitrate:0},{index:1,height:720,bitrate:0},{index:2,height:1080,bitrate:0}]} actualHeight={720} mode="hls" />);
    const menu = html.slice(html.indexOf('class="cp-quality-menu"'));
    expect(menu).toContain('Tự động');
    expect(menu).toContain('Full HD');
    expect(menu).not.toContain('360p');
    expect(menu).not.toContain('2160p');
  });
});
