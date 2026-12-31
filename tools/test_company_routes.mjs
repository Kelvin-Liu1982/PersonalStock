// 从仓库根目录运行 node tools/test_company_routes.mjs，无需外网。
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { test } from 'node:test';

const code = readFileSync('worker/index.js', 'utf8');
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const config = JSON.parse(readFileSync('registry/research.json', 'utf8'));
const pages = [...config.companies.map(c => c.dashboard),
  ...config.topics.flatMap(t => (t.branches || []).map(b => b.path))]
  .filter(path => path?.startsWith('companies/'));

test('三个看板与三张周报的线上旧网址及查询参数', async () => {
  assert.equal(pages.length, 6);
  for (const page of pages) {
    assert.ok(existsSync(page), page);
    const old = page.slice('companies/'.length);
    const aliases = new Set([old, "公司分析/"+old, old.replace('cosco-shipping/output/', 'cosco-shipping/')]);
    for (const alias of aliases) {
      for (const suffix of [alias, alias.replace(/(index)?\.html$/, '')]) {
        const req = new Request('https://example.org/' + suffix + '?resume=1');
        const res = await worker.fetch(req, {}, {});
        assert.equal(res.status, 308);
        const url = new URL(res.headers.get('location'));
        assert.equal(url.search, '?resume=1');
        assert.equal(url.origin, 'https://example.org');
        const target = suffix === alias ? page : page.replace(/(index)?\.html$/, '');
        assert.equal(decodeURI(url.pathname), '/' + target);
        // 本地模拟静态资源绑定，覆盖无扩展名与目录首页。
        const ASSETS = {
          async fetch(request) {
            let name = decodeURI(new URL(request.url).pathname).slice(1);
            if (name.endsWith('/')) name += 'index.html';
            else if (!name.endsWith('.html')) name += '.html';
            assert.equal(name, page);
            return new Response(readFileSync(name), {headers:{'Content-Type':'text/html'}});
          }
        };
        const result = await worker.fetch(new Request(url), {ASSETS}, {});
        assert.equal(result.status, 200);
        assert.ok((await result.text()).includes('data-page="'+page+'"'));
      }
    }
  }
});

test('旧专题网址与新入口一一对应', async () => {
  const paths = config.topics.flatMap(t => [t.path, ...Object.values(t.pages || {}), ...(t.branches || []).map(b => b.path)]);
  for (const page of paths.filter(p => p?.startsWith('topics/'))) {
    const old = page.replace('topics/', '专题分析/').replace('carrier-cloud/', 'carrier- cloud- analysis/')
      .replace('carrier-comparison/', 'carrier- cross- analysis/').replace('treasury-rates/', '国债利率/')
      .replace('annual-outlook/', 'Annual Outlook/').replace('sector-dividends/', '行业红利/').replace('dividend-index/', '红利研究/');
    const res = await worker.fetch(new Request('https://example.org/'+old+'?basis=avg'), {}, {});
    assert.equal(res.status, 308);
    assert.equal(decodeURI(res.headers.get('location')), 'https://example.org/'+page+'?basis=avg');
    assert.ok(existsSync(page));
  }
});
