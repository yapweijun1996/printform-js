import { expect, test } from "@playwright/test";

async function host(page) {
  await page.goto("/index001.html");
  await page.evaluate(async () => {
    await window.PrintForm.formatAll();
    document.body.replaceChildren();
  });
}

test("preserves drawn canvas pixels in every repeated section and N-up page", async ({ page }) => {
  await host(page);
  const result = await page.evaluate(async () => {
    const form = document.createElement("div");
    form.className = "printform";
    form.style.cssText = "font:12px/12px Arial";
    const canvas = (name, red) => `<canvas width="12" height="12" data-name="${name}" data-red="${red}"></canvas>`;
    form.innerHTML = `<div class="pheader" style="height:20px">${canvas("header", 0)}</div>` +
      [1, 2, 3].map(i => `<div class="prowitem" style="height:80px">${canvas(`row${i}`, i * 40)}</div>`).join("") +
      `<div class="pfooter" style="height:20px">${canvas("footer", 160)}</div>` +
      `<div class="pfooter_pagenum" style="height:20px">${canvas("page", 200)}<span data-page-number></span></div>`;
    document.body.append(form);
    form.querySelectorAll("canvas").forEach(node => {
      const context = node.getContext("2d");
      context.fillStyle = `rgb(${node.dataset.red},0,0)`;
      context.fillRect(0, 0, node.width, node.height);
    });
    await window.PrintForm.formatAll({
      papersizeWidth: 260, papersizeHeight: 150, nUp: 2, repeatFooter: true, repeatFooterPagenum: true,
      insertDummyRowItemWhileFormatTable: false, insertFooterSpacerWhileFormatTable: false,
      insertFooterSpacerWithDummyRowItemWhileFormatTable: false, fillPageHeightAfterFooter: false
    });
    const pages = Array.from(document.querySelectorAll(".printform_page"));
    return {
      sourceRemoved: !form.isConnected,
      pages: pages.map(node => Array.from(node.querySelectorAll("canvas"), canvas => ({
        name: canvas.dataset.name,
        pixel: Array.from(canvas.getContext("2d").getImageData(5, 5, 1, 1).data),
        red: Number(canvas.dataset.red)
      })))
    };
  });
  expect(result.sourceRemoved).toBe(true);
  expect(result.pages.map(nodes => nodes.map(node => node.name))).toEqual(
    [1, 2, 3].map(i => ["header", `row${i}`, "footer", "page"])
  );
  result.pages.flat().forEach(({ pixel, red }) => expect(pixel).toEqual([red, 0, 0, 255]));
});

test("preserves caption, repeated cell and Range canvas bitmaps through measured table splits", async ({ page }) => {
  await host(page);
  const result = await page.evaluate(() => {
    const form = document.createElement("div");
    form.className = "printform";
    form.style.cssText = "font:12px/16px Arial";
    const canvas = name => `<canvas width="12" height="12" data-name="${name}" style="display:block"></canvas>`;
    const blocks = Array.from({ length: 18 }, (_, i) => `<div>Clause ${i + 1}</div>`).join("");
    form.innerHTML = `<table class="ptac" style="width:260px;border-collapse:collapse"><caption>${canvas("caption")}</caption><tr><td data-pf-cell-policy="repeat" style="width:40px;padding:0">${canvas("repeat")}</td><td style="padding:0">${canvas("range")}${blocks}</td></tr></table>`;
    document.body.append(form);
    form.querySelectorAll("canvas").forEach(node => node.getContext("2d").fillRect(0, 0, 12, 12));
    const output = window.PrintForm.format(form, {
      papersizeHeight: 140, papersizeWidth: 260, insertDummyRowItemWhileFormatTable: false,
      insertFooterSpacerWhileFormatTable: false, insertFooterSpacerWithDummyRowItemWhileFormatTable: false,
      fillPageHeightAfterFooter: false
    });
    return Array.from(output.querySelectorAll(".ptac-rowitem_processed"), row => Array.from(row.querySelectorAll("canvas"), node => ({
      name: node.dataset.name, alpha: node.getContext("2d").getImageData(5, 5, 1, 1).data[3]
    })));
  });
  expect(result.length).toBeGreaterThan(1);
  expect(result[0].map(node => node.name)).toEqual(["caption", "repeat", "range"]);
  result.slice(1).forEach(nodes => expect(nodes.map(node => node.name)).toEqual(["repeat"]));
  result.flat().forEach(node => expect(node.alpha).toBe(255));
});

for (const [attributes, first, step, reset] of [
  ["", 1, 1, false], ['start="5"', 5, 1, false], ["reversed", 14, -1, false],
  ['reversed start="30"', 30, -1, true]
]) {
  test(`preserves list numbering across pages (${attributes || "default"})`, async ({ page }) => {
    await host(page);
    const result = await page.evaluate(({ attributes, reset }) => {
      const form = document.createElement("div");
      form.className = "printform";
      form.style.cssText = "font:12px/16px Arial";
      const items = Array.from({ length: 14 }, (_, i) => `<li ${reset && i === 4 ? 'value="50"' : ""}>Clause ${i + 1}</li>`).join("");
      form.innerHTML = `<table class="ptac" style="width:260px;border-collapse:collapse"><tr><td style="padding:0"><ol ${attributes} style="margin:0;padding-left:30px">${items}</ol></td></tr></table>`;
      document.body.append(form);
      const output = window.PrintForm.format(form, {
        papersizeHeight: 200, papersizeWidth: 260, insertDummyRowItemWhileFormatTable: false,
        insertFooterSpacerWhileFormatTable: false, insertFooterSpacerWithDummyRowItemWhileFormatTable: false,
        fillPageHeightAfterFooter: false
      });
      return Array.from(output.querySelectorAll("ol"), list => {
        let number = list.hasAttribute("start") ? list.start : list.reversed ? list.children.length : 1;
        return Array.from(list.children, item => {
          if (item.hasAttribute("value")) number = item.value;
          const record = { number, text: item.textContent, marker: getComputedStyle(item).listStyleType };
          number += list.reversed ? -1 : 1;
          return record;
        });
      });
    }, { attributes, reset });
    expect(result.length).toBeGreaterThan(1);
    expect(result.flat().map(node => node.text)).toEqual(Array.from({ length: 14 }, (_, i) => `Clause ${i + 1}`));
    expect(result.flat().map(node => node.number)).toEqual(Array.from({ length: 14 }, (_, i) => reset && i >= 4 ? 50 + (i - 4) * step : first + i * step));
    result.flat().forEach(node => expect(node.marker).not.toBe("none"));
  });
}

test("a split list item has only one numbered marker", async ({ page }) => {
  await host(page);
  const result = await page.evaluate(() => {
    const form = document.createElement("div");
    form.className = "printform";
    form.style.cssText = "font:12px/16px Arial";
    const blocks = Array.from({ length: 18 }, (_, i) => `<div>Part ${i + 1}</div>`).join("");
    form.innerHTML = `<table class="ptac" style="width:260px;border-collapse:collapse"><tr><td style="padding:0"><ol start="9" style="margin:0;padding-left:30px"><li data-long>${blocks}</li><li data-next>Next clause</li></ol></td></tr></table>`;
    document.body.append(form);
    const output = window.PrintForm.format(form, {
      papersizeHeight: 140, papersizeWidth: 260, insertDummyRowItemWhileFormatTable: false,
      insertFooterSpacerWhileFormatTable: false, insertFooterSpacerWithDummyRowItemWhileFormatTable: false,
      fillPageHeightAfterFooter: false
    });
    return {
      markers: Array.from(output.querySelectorAll("[data-long]"), item => getComputedStyle(item).listStyleType),
      parts: Array.from(output.querySelectorAll("[data-long] > div"), item => item.textContent),
      next: getComputedStyle(output.querySelector("[data-next]")).listStyleType
    };
  });
  expect(result.markers.length).toBeGreaterThan(1);
  expect(result.markers[0]).not.toBe("none");
  expect(result.markers.slice(1)).toEqual(result.markers.slice(1).map(() => "none"));
  expect(result.parts).toEqual(Array.from({ length: 18 }, (_, i) => `Part ${i + 1}`));
  expect(result.next).not.toBe("none");
});
