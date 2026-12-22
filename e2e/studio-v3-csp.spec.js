import {test,expect} from './studio-v3-test.js';
import {newProject,designOf,compileProject} from '../studio-v3/model.js';
import {saveProject} from '../studio-v3/file-io.js';
import {syntheticPdf,syntheticPng} from './fixtures/reference-documents.js';

test.setTimeout(120000);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const ready = page=>expect(page.locator('[data-action=export]')).toBeEnabled({timeout:30000});

test('Studio CSP blocks injected script and unexpected network requests while the preview renders',async({page})=> {
  const gateway = 'https://gpt.yapweijun1996.com/demo/v1/__csp_probe';
  const runner = 'http://127.0.0.1:4317/__csp_probe';
  const denied = 'https://unexpected.example/__csp_probe';
  const requests = [];
  await page.route('**/__csp_probe',async route=> {
    requests.push(route.request().url());
    await route.fulfill({body:'ok',headers:{'access-control-allow-origin':'*'}});
  });
  await page.goto('/studio-v3/'); await ready(page);
  await expect(page.frameLocator('#preview-frame').locator('.printform_page').first()).toBeVisible();
  await expect(page.locator('#thumbnails .thumbnail-scene .printform_page').first()).toBeVisible();
  const result = await page.evaluate(async ({gateway,runner,denied})=> {
    window.cspProbe = 0;
    const script = document.createElement('script'); script.textContent = 'window.cspProbe++'; document.body.append(script);
    const button = document.createElement('button'); button.setAttribute('onclick','window.cspProbe++'); document.body.append(button); button.click();
    const probe = async url=> { try { return (await fetch(url)).ok; } catch { return false; } };
    return {executed:window.cspProbe,gateway:await probe(gateway),runner:await probe(runner),denied:await probe(denied)};
  },{gateway,runner,denied});
  expect(result).toEqual({executed:0,gateway:true,runner:true,denied:false});
  expect(requests.sort()).toEqual([gateway,runner].sort());
});

test('built preview thumbnails retain printed media and discard active SVG and HTML content',async({page})=> {
  // Alter only the thumbnail HTML in the real preview report, retaining its source and token.
  await page.addInitScript(()=> {
    if (window !== window.top) return;
    window.addEventListener('message',event=> {
      if (!event.isTrusted || event.data?.source !== 'printform-studio-v3-preview' || event.data.type !== 'rendered') return;
      const data = event.data;
      data.payload.pages[0].html += `<svg data-csp-probe="svg" viewBox="0 0 21 21" xmlns:xlink="http://www.w3.org/1999/xlink">
        <defs><path id="qr-probe" d="M0 0h7v7H0z"/></defs><use xlink:href="#qr-probe"/>
        <a xlink:href="java&#x09;script:window.cspProbe=1"><rect width="1" height="1"/></a>
        <animate attributeName="href" to="javascript:window.cspProbe=1"/></svg>
        <img data-csp-probe="remote" src="https://unexpected.example/logo.png" srcset="https://unexpected.example/logo.png 2x" onerror="window.cspProbe=1">`;
      event.stopImmediatePropagation();
      window.dispatchEvent(new MessageEvent('message',{source:event.source,data}));
    });
  });
  await page.goto('/studio-v3/'); await ready(page);
  const project = newProject('invoice',true), design = designOf(project);
  project.manifest.title = 'CSP media fixture'; project.sampleData = {...project.sampleData,code:'ABC123'};
  design.blocks.header.enabled = true;
  design.assets = [{id:'brand',src:PNG,alt:'Fictional logo'}];
  design.logo = {assetId:'brand',width:64,height:32,fit:'contain'};
  design.blocks.footer.enabled = true;
  design.footer = [{id:'code',kind:'barcode',label:'Barcode',pointer:'/code',barcode:{format:'CODE128',moduleWidth:2,height:48,displayValue:true}}];
  await page.locator('#open-file').setInputFiles({name:'csp-media.printform.json',mimeType:'application/json',buffer:Buffer.from(saveProject(compileProject(project,design)))});
  await expect(page.locator('#document-name')).toHaveValue('CSP media fixture'); await ready(page);
  const thumb = page.locator('#thumbnails .thumbnail-scene');
  const logo = thumb.locator('img[data-v3-id=header-logo]').first();
  await expect(logo).toHaveAttribute('src',PNG);
  await expect.poll(()=>logo.evaluate(node=>node.naturalWidth)).toBe(1);
  await expect(thumb.locator('[data-pf-barcode-svg] text').first()).toHaveText('ABC123');
  await expect(thumb.locator('[data-csp-probe=svg] use').first()).toHaveAttribute('xlink:href','#qr-probe');
  await expect(thumb.locator('[data-csp-probe=svg] a').first()).not.toHaveAttribute('xlink:href',/./);
  await expect(thumb.locator('[data-csp-probe=svg] animate')).toHaveCount(0);
  await expect(thumb.locator('[data-csp-probe=remote][src], [data-csp-probe=remote][srcset], [data-csp-probe=remote][onerror]')).toHaveCount(0);
});

test.describe('CSP worker and reference compatibility',()=> {
  test.use({blockServiceWorkers:false});
  test('allows the service worker, local PDF text extraction and raster attachments',async({page})=> {
    await page.goto('/studio-v3/'); await ready(page);
    await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration())?.active)),{timeout:60000}).toBe(true);
    await page.locator('[data-ai-toggle]').click();
    const input = page.getByLabel('Add reference PDF or image',{exact:true});
    await input.setInputFiles([syntheticPdf(),syntheticPng()]);
    await expect(page.locator('.ai-reference-card')).toHaveCount(2,{timeout:30000});
    await page.locator('.ai-reference-files>summary').click();
    await expect(page.locator('.ai-reference-card').filter({hasText:'fictional-reference.pdf'})).toBeVisible();
    await expect(page.locator('.ai-reference-card').filter({hasText:'fictional-reference.png'})).toBeVisible();
  });
});
