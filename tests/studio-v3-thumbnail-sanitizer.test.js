import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { renderBarcode } from '../document-core/core/barcode.js';
import { PaperPreview } from '../studio-v3/preview.js';

function thumbnail(html) {
  const container = document.createElement('div'), onPage = vi.fn();
  PaperPreview.prototype.thumbnails(container,[{html}],'',onPage);
  return {root:container.querySelector('.thumbnail-scene').shadowRoot,button:container.querySelector('button'),onPage};
}

it('removes active content and non-allowlisted attributes from thumbnail markup',()=> {
  const {root} = thumbnail(`<div class="printform_page" onclick="alert(1)">
    <script>alert(1)</script><iframe srcdoc="<script>alert(1)</script>"></iframe>
    <template><img src="x" onerror="alert(1)"></template><custom-widget></custom-widget>
    <form action="/submit"><input autofocus></form><meta http-equiv="refresh" content="0;url=/">
    <svg><foreignObject><div>Active HTML</div></foreignObject><animate attributeName="href" to="javascript:alert(1)"></animate></svg>
    <span is="custom-widget" nonce="known" tabindex="0" data-v3-id="value">Printed text</span></div>`);
  expect(root.querySelector('script,iframe,template,custom-widget,form,input,meta,foreignObject,animate')).toBeNull();
  expect(root.querySelector('.printform_page').hasAttribute('onclick')).toBe(false);
  const text = root.querySelector('[data-v3-id=value]');
  expect(text.textContent).toBe('Printed text');
  expect(text.getAttributeNames()).toEqual(['data-v3-id']);
});

it('rejects unsafe SVG links and all non-embedded image sources',()=> {
  const {root} = thumbnail(`<svg xmlns:xlink="http://www.w3.org/1999/xlink">
    <a xlink:href="java&#x09;script:alert(1)"><rect width="10" height="10"/></a>
    <use href="https://example.test/other.svg#shape"/><use xlink:href="javascript:alert(1)"/>
    <image xlink:href="data:text/html,malicious"/></svg>
    <img src="https://example.test/logo.png" srcset="https://example.test/x.png 2x">
    <img src="/logo.png"><img src="data:text/html,malicious">`);
  expect(root.querySelector('[href],[xlink\\:href],[src],[srcset]')).toBeNull();
  expect(root.querySelector('rect')).not.toBeNull();
});

it('retains printed layout, barcode and QR geometry, embedded images and fragment references',()=> {
  const barcode = renderBarcode(document,'ABC123');
  const image = 'data:image/png;base64,iVBORw0KGgo=';
  const {root,button,onPage} = thumbnail(`<div class="printform_page" style="width:794px">
    <table><colgroup><col style="width:30%"></colgroup><tbody><tr><td colspan="2">Total</td></tr></tbody></table>
    ${barcode.outerHTML}<svg viewBox="0 0 21 21" xmlns:xlink="http://www.w3.org/1999/xlink"><defs><path id="qr" d="M0 0h7v7H0z"/></defs><use xlink:href="#qr"/></svg>
    <img src="${image}" alt="Logo" width="40"><svg><image href="${image}"/></svg></div>`);
  expect(root.querySelector('.printform_page').style.width).toBe('794px');
  expect(root.querySelector('td').colSpan).toBe(2);
  expect(root.querySelector('[data-pf-barcode-svg]').outerHTML).toBe(barcode.outerHTML);
  expect(root.querySelector('use').getAttribute('xlink:href')).toBe('#qr');
  expect(root.querySelector('img').getAttribute('src')).toBe(image);
  expect(root.querySelector('image').getAttribute('href')).toBe(image);
  button.click(); expect(onPage).toHaveBeenCalledWith(0);
});

it('declares a restrictive Studio CSP compatible with preview scripts and runtime resources',()=> {
  const doc = new DOMParser().parseFromString(readFileSync('studio-v3/index.html','utf8'),'text/html');
  const meta = doc.querySelector('meta[http-equiv="Content-Security-Policy"]');
  expect(meta).not.toBeNull();
  expect(meta.compareDocumentPosition(doc.querySelector('script')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const policy = Object.fromEntries(meta.content.split(';').map(part=>part.trim().split(/\s+/)).filter(parts=>parts[0]).map(([name,...sources])=>[name,sources]));
  expect(policy['default-src']).toEqual(["'none'"]);
  expect(policy['script-src']).toEqual(["'self'","'nonce-cHJpbnRmb3JtLXN0dWRpby12Mw=='"]);
  expect(policy['object-src']).toEqual(["'none'"]);
  expect(policy['base-uri']).toEqual(["'none'"]);
  expect(policy['form-action']).toEqual(["'none'"]);
  expect(policy['style-src']).toEqual(["'self'","'unsafe-inline'"]);
  expect(policy['img-src']).toEqual(["'self'",'data:','blob:']);
  expect(policy['worker-src']).toEqual(["'self'",'blob:']);
  expect(policy['connect-src']).toEqual(["'self'",'https://gpt.yapweijun1996.com','http://127.0.0.1:4317']);
});
