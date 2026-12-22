import { describe, expect, it } from 'vitest';
import { bg, sized } from './images';

const CLOUD = 'https://res.cloudinary.com/demo/image/upload';

describe('sized', () => {
  it('asks Cloudinary for twice the slot, rounded up', () => {
    expect(sized(`${CLOUD}/v1712/anime_log/images/frieren.jpg`, 340)).toBe(
      `${CLOUD}/c_limit,w_720,f_auto,q_auto/v1712/anime_log/images/frieren.jpg`
    );
  });

  it('replaces a size that is already there', () => {
    expect(sized(`${CLOUD}/c_limit,w_480,f_auto,q_auto/v1/a.jpg`, 56)).toBe(
      `${CLOUD}/c_limit,w_160,f_auto,q_auto/v1/a.jpg`
    );
  });

  it('keeps folders that only look like options', () => {
    expect(sized(`${CLOUD}/anime_log/a.jpg`, 100)).toBe(`${CLOUD}/c_limit,w_240,f_auto,q_auto/anime_log/a.jpg`);
  });

  it('leaves other addresses alone', () => {
    expect(sized('/media/anime_log/a.jpg', 300)).toBe('/media/anime_log/a.jpg');
    expect(sized('blob:http://localhost/123', 300)).toBe('blob:http://localhost/123');
    expect(sized(null, 300)).toBeNull();
  });
});

describe('bg', () => {
  it('quotes the address', () => {
    expect(bg('/a (1).jpg')).toEqual({ backgroundImage: 'url("/a (1).jpg")' });
    expect(bg(null)).toBeUndefined();
  });
});
