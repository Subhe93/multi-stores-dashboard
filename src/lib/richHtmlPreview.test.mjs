// M176 (R7): read-only rich text inside the dashboard.
// Run: node --experimental-strip-types --test src/lib/richHtmlPreview.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { richHtmlForDashboard } from './richHtmlPreview.ts';

const resolve = (path) => `https://api.shop.example${path}`;

test('relative upload URLs of images, video and posters become absolute', () => {
  const html = '<p>a<img class="rte-img" src="/uploads/content/a.webp" alt="x"></p>'
    + '<video class="rte-video" src=\'/uploads/products/v.mp4\' poster="/uploads/products/v.webp" controls></video>';
  assert.equal(
    richHtmlForDashboard(html, resolve),
    '<p>a<img class="rte-img" src="https://api.shop.example/uploads/content/a.webp" alt="x"></p>'
      + '<video class="rte-video" src=\'https://api.shop.example/uploads/products/v.mp4\' poster="https://api.shop.example/uploads/products/v.webp" controls></video>',
  );
});

test('absolute URLs, links and text that mentions /uploads are left alone', () => {
  const html = '<p>see src="/uploads/x" <a href="/uploads/content/a.pdf">file</a> <img src="https://cdn.example/a.jpg" alt="src=&quot;/uploads/y&quot;"></p>';
  assert.equal(richHtmlForDashboard(html, resolve), html);
});

test('a YouTube / Vimeo iframe becomes an inert poster box; no iframe is left', () => {
  const poster = '/uploads/video-posters/0f8b2c4e-1a2b-4c3d-8e9f-a0b1c2d3e4f5.webp';
  const out = richHtmlForDashboard(
    `<p>a</p><iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk" width="560" height="315" title="T &amp; <b>" loading="lazy" allowfullscreen data-poster="${poster}"></iframe><p>b</p>`,
    resolve,
  );
  assert.equal(
    out,
    `<p>a</p><span class="rte-node-embed" data-kind="youtube"><img src="https://api.shop.example${poster}" alt="" loading="lazy">`
      + '<span class="rte-node-media-play" aria-hidden="true"></span><span class="rte-node-media-label">T &amp; &lt;b&gt;</span></span><p>b</p>',
  );
});

test('embed preview: Vimeo without title or poster shows its watch URL; a bad poster is ignored', () => {
  const out = richHtmlForDashboard(
    '<iframe src="https://player.vimeo.com/video/123456789?h=abcdef1234&amp;dnt=1" data-poster="/uploads/../x.webp">x</iframe>',
    resolve,
  );
  assert.equal(
    out,
    '<span class="rte-node-embed" data-kind="vimeo"><span class="rte-node-media-play" aria-hidden="true"></span>'
      + '<span class="rte-node-media-label">https://vimeo.com/123456789/abcdef1234</span></span>',
  );
});

test('any other iframe is removed, with its fallback text, closed or not', () => {
  assert.equal(
    richHtmlForDashboard('<p>a</p><iframe src="https://evil.example/x" title="a>b">x</iframe><p>b</p><iframe src="x">', resolve),
    '<p>a</p><p>b</p>',
  );
  assert.ok(!/<iframe/i.test(richHtmlForDashboard('<IFRAME SRC="https://www.youtube.com/embed/videoseries?list=x"></IFRAME>', resolve)));
});

test('empty input', () => {
  assert.equal(richHtmlForDashboard(null, resolve), '');
  assert.equal(richHtmlForDashboard(undefined, resolve), '');
});
