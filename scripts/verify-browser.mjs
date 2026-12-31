import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 4173;
const URL = `http://127.0.0.1:${PORT}/`;

function startPreviewServer() {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      'npx',
      ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    const timeout = setTimeout(() => reject(new Error('Preview server timed out')), 10000);
    proc.stdout.on('data', (chunk) => {
      if (chunk.toString().includes(String(PORT))) {
        clearTimeout(timeout);
        resolve(proc);
      }
    });
    proc.stderr.on('data', (chunk) => {
      const msg = chunk.toString();
      if (msg.toLowerCase().includes('error')) {
        clearTimeout(timeout);
        reject(new Error(msg));
      }
    });
  });
}

async function run() {
  const server = await startPreviewServer();
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });

  const errors = [];

  try {
    // 1. Desktop (1440x900)
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    await page.addInitScript(() => {
      window.__sawEmptyConnectionsFlash = false;
      window.__watchEmptyConnectionsFlash = true;
      const checkText = () => {
        if (!window.__watchEmptyConnectionsFlash) return;
        const text = document.body?.innerText || '';
        if (text.includes('No matching connections found')) {
          window.__sawEmptyConnectionsFlash = true;
        }
      };
      const observer = new MutationObserver(checkText);
      const start = () => {
        if (document.body) {
          checkText();
          observer.observe(document.body, {
            childList: true,
            subtree: true,
            characterData: true,
          });
        } else {
          requestAnimationFrame(start);
        }
      };
      start();
    });

    for (const viewPath of ['/?view=ego', '/?view=global']) {
      const targetUrl = new globalThis.URL(viewPath, URL).toString();
      await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('g.graph-node', { timeout: 10000 });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('g.graph-node', { timeout: 10000 });
      const sawFlash = await page.evaluate(() => window.__sawEmptyConnectionsFlash);
      if (sawFlash) {
        throw new Error(`Saw "No matching connections found" flash on ${viewPath}`);
      }
    }
    await page.evaluate(() => {
      window.__watchEmptyConnectionsFlash = false;
    });

    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('g.graph-node', { timeout: 10000 });

    const svgBox = await page.locator('main svg').first().boundingBox();
    assert.ok(svgBox && svgBox.width > 450 && svgBox.height > 400, 'Graph SVG has valid geometry');
    await page.locator('button[title="Download graph as PNG image"]').waitFor({ state: 'visible' });

    // Filter whole app by specific author (Paul) and verify graph + URL sync
    await page.locator('select[aria-label="Filter by Author or Speaker"]').selectOption('bible:Paul');
    await page.locator('header:has-text("Author: Paul")').waitFor({ state: 'visible' });
    assert.ok(page.url().includes('author=bible%3APaul'), 'URL syncs author filter');
    await page.locator('button[title="Clear author filter"]').click();

    // Verify Author dropdown narrows cleanly to active scope (The Gospels -> 4 authors)
    await page.locator('aside select').first().selectOption('gospels');
    const gospelOptText = await page
      .locator('select[aria-label="Filter by Author or Speaker"] option')
      .first()
      .textContent();
    assert.equal(gospelOptText, 'All Authors in Selection (4)', 'Author filter scoped to Gospels');
    await page.locator('aside select').first().selectOption('all');

    // Verify rendered node labels have visible non-zero bounding boxes
    const firstNodeBox = await page.locator('g.graph-node text').first().boundingBox();
    assert.ok(firstNodeBox && firstNodeBox.width > 10 && firstNodeBox.height > 8, 'Node text label renders cleanly');

    const initialNodes = await page.locator('g.graph-node').count();
    assert.ok(initialNodes > 10, `Expected > 10 nodes, saw ${initialNodes}`);

    // Verify no horizontal overflow and zero overlap between top overlay pills & header across widths
    for (const checkVp of [
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 768, height: 900 },
    ]) {
      await page.setViewportSize(checkVp);
      await page.waitForTimeout(80);
      const layoutIssues = await page.evaluate(() => {
        const issues = [];
        if (document.documentElement.scrollWidth > window.innerWidth) {
          issues.push(`horizontal overflow ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
        }
        const header = document.querySelector('header');
        if (header && header.scrollWidth > header.clientWidth + 1) {
          issues.push(`header overflow ${header.scrollWidth} > ${header.clientWidth}`);
        }
        // Check header children don't overlap each other
        const hChildren = Array.from(header?.children || []).filter((c) => {
          const r = c.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        });
        for (let i = 0; i < hChildren.length; i++) {
          for (let j = i + 1; j < hChildren.length; j++) {
            const a = hChildren[i].getBoundingClientRect();
            const b = hChildren[j].getBoundingClientRect();
            const overlaps = !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1);
            if (overlaps) issues.push(`header children ${i} & ${j} overlap`);
          }
        }
        // Check top overlay row pills inside <main> don't overlap each other or header
        const topRow = document.querySelector('main > div > div.absolute.top-3');
        if (topRow) {
          const headerRect = header.getBoundingClientRect();
          const pills = Array.from(topRow.children).filter((c) => {
            const r = c.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          });
          for (let i = 0; i < pills.length; i++) {
            const a = pills[i].getBoundingClientRect();
            if (a.top < headerRect.bottom - 1) {
              issues.push(`top overlay pill ${i} overlaps header`);
            }
            for (let j = i + 1; j < pills.length; j++) {
              const b = pills[j].getBoundingClientRect();
              const overlaps = !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1);
              if (overlaps) issues.push(`top overlay pills ${i} & ${j} overlap`);
            }
          }
        }
        return issues;
      });
      assert.deepEqual(layoutIssues, [], `Layout overlap/overflow at ${checkVp.width}x${checkVp.height}`);
    }
    // Verify Custom Text button is reachable at smaller desktop/tablet widths (sm-xl)
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.locator('header button[aria-label="Custom Text"]').waitFor({ state: 'visible' });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(80);

    // Keyboard accessibility: Focus a neighbor node with Tab/focus + Enter to inspect, Fit-to-View button
    const secondNode = page.locator('g.graph-node').nth(1);
    const secondNodeLabel = (await secondNode.locator('text').textContent())?.trim() ?? '';
    await secondNode.focus();
    await secondNode.press('Enter');
    await page.locator(`aside h2:has-text("${secondNodeLabel}")`).waitFor({ state: 'visible' });

    await page.locator('button[aria-label="Fit graph to view"]').click();

    // Passage pagination: Open Passages for Jesus and click "Show more passages"
    await page.locator('g.graph-node').first().click();
    await page.getByRole('button', { name: /^Passages/ }).click();
    const initialPassageCount = await page.locator('aside article').count();
    await page.locator('button:has-text("Show more passages")').click();
    await page.waitForTimeout(80);
    const expandedPassageCount = await page.locator('aside article').count();
    assert.ok(
      expandedPassageCount > initialPassageCount,
      `Expected Show more passages to increase count (${initialPassageCount} -> ${expandedPassageCount})`
    );
    await page.locator('aside button:has-text("Full chapter")').first().click();
    await page.locator('[role="dialog"]').waitFor({ state: 'visible' });
    const prevChapterTitle = await page.locator('[role="dialog"] h2').textContent();
    await page.locator('[role="dialog"] button[aria-label="Next chapter"]').click();
    const nextChapterTitle = await page.locator('[role="dialog"] h2').textContent();
    assert.notEqual(prevChapterTitle, nextChapterTitle, 'Next chapter steps to the following chapter');
    await page.keyboard.press('Escape');
    await page.locator('[role="dialog"]').waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Related' }).click();

    // One-click Exclude word from Related Words list & clean removal from sidebar
    const firstExcludeBtn = page.locator('aside button[aria-label^="Exclude "]').nth(1);
    const excludeLabel = (await firstExcludeBtn.getAttribute('aria-label')) ?? '';
    const excludedWordName = excludeLabel.replace(/^Exclude\s+/, '');
    await firstExcludeBtn.click();
    await page.locator(`aside button[aria-label="Remove ${excludedWordName.toLowerCase()}"]`).click();

    // Keyboard shortcuts help popover
    await page.locator('header button[aria-label="Keyboard shortcuts"]').click();
    await page.locator('[role="region"][aria-label="Keyboard shortcuts reference"]').waitFor({ state: 'visible' });
    await page.keyboard.press('Escape');
    await page.locator('[role="region"][aria-label="Keyboard shortcuts reference"]').waitFor({ state: 'hidden' });

    // Multi-book cross-scripture set (Combine Multiple Books -> Isaiah + 2 Nephi)
    await page.getByRole('button', { name: 'Combine Multiple Books' }).click();
    await page.getByRole('button', { name: 'Isaiah + 2 Nephi' }).click();
    await page.locator('header:has-text("Isaiah + 2 Nephi")').waitFor({ state: 'visible' });
    await page.waitForSelector('g.graph-node');
    await page.getByRole('button', { name: 'New Testament' }).click();
    await page.locator('header:has-text("King James New Testament")').waitFor({ state: 'visible' });
    await page.waitForSelector('g.graph-node');

    // Header variant-aware search ("loveth" -> suggests "Love" via loveth)
    const headerSearch = page.locator('header input[type="text"]');
    await headerSearch.fill('loveth');
    await page.locator('header button:has-text("via loveth")').first().waitFor({ state: 'visible' });
    await headerSearch.fill('');
    await headerSearch.press('Escape');
    await page.locator('#word-search-listbox').waitFor({ state: 'hidden' });

    // Touch-friendly Re-center pill on neighbor click + Back history button
    await page.locator('g.graph-node').nth(1).click();
    await page.locator('main button:has-text("Re-center")').click();
    await page.waitForSelector('button[title^="Back to "]');
    await page.locator('button[title^="Back to "]').click();

    // Header Share Link button is present
    await page.locator('header button[aria-label="Copy shareable study link"]').waitFor({ state: 'visible' });

    // Thematic Map & Cluster Legend + Cluster Isolate toggle
    await page.getByRole('button', { name: 'Thematic Map' }).click();
    await page.waitForSelector('text=Thematic Clusters');
    await page.locator('button[aria-label^="Isolate cluster"]').first().click();
    await page.locator('button:has-text("Clear filter")').waitFor({ state: 'visible' });
    await page.locator('button:has-text("Clear filter")').click();

    // Compare Writers (specific NT authors + grid export + Compare Two reload persistence + Explore Graph)
    await page.getByRole('button', { name: 'Compare Writers' }).click();
    assert.equal(
      await page.locator('select[aria-label="Filter by Author or Speaker"]').isDisabled(),
      true,
      'Author filter is disabled in Compare Writers view'
    );
    await page.locator('main h3:has-text("Matthew")').waitFor({ state: 'visible' });
    await page.locator('main h3:has-text("Paul")').waitFor({ state: 'visible' });
    await page.locator('main h3:has-text("Peter")').waitFor({ state: 'visible' });
    await page.locator('main button:has-text(".csv")').waitFor({ state: 'visible' });

    // Filter author cards with Find author input
    await page.locator('input[aria-label="Find author"]').fill('Peter');
    await page.locator('main h3:has-text("Peter")').waitFor({ state: 'visible' });
    assert.equal(await page.locator('main h3:has-text("Matthew")').count(), 0);
    await page.locator('button[aria-label="Clear author search"]').click();
    await page.locator('main h3:has-text("Matthew")').waitFor({ state: 'visible' });

    // Refreshing directly while on Compare Writers must immediately display author cards without tab-switching
    await page.reload({ waitUntil: 'networkidle' });
    assert.ok(page.url().includes('view=compare'), `Expected view=compare in URL after reload, got ${page.url()}`);
    await page.locator('main h3:has-text("Matthew")').waitFor({ state: 'visible' });
    await page.locator('main h3:has-text("Paul")').waitFor({ state: 'visible' });
    await page.locator('main button[aria-label="Copy comparison as Markdown"]').waitFor({ state: 'visible' });

    await page.getByRole('button', { name: 'By Section' }).click();
    await page.locator('main h3:has-text("Pauline Epistles")').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'All Authors' }).click();

    await page.getByRole('button', { name: 'Compare Two' }).click();
    await page.locator('main h3:has-text("Unique to Paul")').waitFor({ state: 'visible' });
    await page.locator('main h3:has-text("Shared Themes")').waitFor({ state: 'visible' });
    await page.locator('main h3:has-text("Unique to James")').waitFor({ state: 'visible' });
    await page.locator('main button:has-text("Export Diff .md")').waitFor({ state: 'visible' });
    await page.locator('main button[aria-label="Copy author diff as Markdown"]').waitFor({ state: 'visible' });
    await page.locator('button[aria-label="Swap Author A and Author B"]').click();
    assert.equal(await page.locator('select[aria-label="Compare Author A"]').inputValue(), 'bible:James');
    await page.locator('button[aria-label="Swap Author A and Author B"]').click();
    assert.equal(await page.locator('select[aria-label="Compare Author A"]').inputValue(), 'bible:Paul');
    await page.reload({ waitUntil: 'networkidle' });
    assert.ok(page.url().includes('cmpMode=diff'), `Expected cmpMode=diff after reload, got ${page.url()}`);
    await page.locator('main h3:has-text("Unique to Paul")').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'All Authors' }).click();

    // Jump from author card to Word Focus graph and clear author filter
    await page.locator('main button:has-text("Explore Graph")').first().click();
    await page.waitForSelector('g.graph-node');
    await page.locator('button[title="Clear author filter"]').click();
    await page.getByRole('button', { name: 'Compare Writers' }).click();
    await page.locator('main h3:has-text("Matthew")').waitFor({ state: 'visible' });

    // Bridge Words (including substring autocomplete + Triad passages + Markdown/SVG export)
    await page.getByRole('button', { name: 'Bridge Words' }).click();
    await page.locator('main:has-text("Proximity Bridge Flow")').waitFor({ state: 'visible' });
    await page.locator('main button:has-text("Export .md")').waitFor({ state: 'visible' });
    await page.locator('main button[aria-label="Copy bridge words as Markdown"]').waitFor({ state: 'visible' });
    await page.locator('main button[aria-label="Download diagram as SVG"]').waitFor({ state: 'visible' });
    await page.locator('input[aria-label="First bridge word"]').click();
    await page.locator('input[aria-label="First bridge word"]').fill('rist');
    await page.locator('main form button:has-text("Christ")').first().waitFor({ state: 'visible' });
    await page.locator('main form button:has-text("Christ")').first().dispatchEvent('mousedown');
    await page.locator('input[aria-label="First bridge word"]').fill('grace');
    await page.locator('main form button[type="submit"]').click();
    await page.locator('button[aria-label="Swap bridge words"]').click();
    assert.equal(await page.locator('input[aria-label="First bridge word"]').inputValue(), 'peace');
    await page.locator('button[aria-label="Swap bridge words"]').click();
    assert.equal(await page.locator('input[aria-label="First bridge word"]').inputValue(), 'grace');
    const triadBadge = page.locator('main button:has-text("All 3 in")').first();
    if ((await triadBadge.count()) > 0) {
      await triadBadge.click();
      await page.locator('aside:has-text("Co-occurring Triad")').waitFor({ state: 'visible' });
    }
    await page.locator('main .grid button:has-text("↔")').first().click();
    await page.locator('button[title="Bookmark verse in Journal"]').first().waitFor({ state: 'visible' });

    // Save bookmark & reflection in Journal, then reload to verify persistence + URL state
    await page.locator('button[title="Bookmark verse in Journal"]').first().click();
    await page.getByRole('button', { name: /^Journal/ }).click();
    await page.locator('aside button:has-text("Export .md")').waitFor({ state: 'visible' });
    await page.locator('aside textarea').first().fill('Key verse insight');

    await page.reload({ waitUntil: 'networkidle' });
    assert.ok(page.url().includes('view=bridge'), `Expected URL sync, got ${page.url()}`);
    await page.getByRole('button', { name: /^Journal/ }).click();
    const savedNote = await page.locator('aside textarea').first().inputValue();
    assert.equal(savedNote, 'Key verse insight', 'Journal note persisted in localStorage');

    // Selecting a word connection on Word Focus and switching to Entire Bible preserves the pair in Inspector
    await page.getByRole('button', { name: 'Word Focus' }).click();
    await page.waitForSelector('g.graph-node');
    await page.locator('button[aria-label="Fit graph to view"]:has-text("100%")').waitFor({ state: 'visible' });
    await page.locator('button[aria-label="Zoom in"]').click();
    await page.locator('button[aria-label="Fit graph to view"]:has-text("125%")').waitFor({ state: 'visible' });
    await page.locator('button[aria-label="Fit graph to view"]').click();
    await page.getByRole('button', { name: 'Related' }).click();
    await page.locator('aside button:has-text("avg ")').first().click();
    await page.locator('aside:has-text("Co-occurring Pair")').waitFor({ state: 'visible' });
    assert.ok(page.url().includes('pair='), `Expected pair= query param when inspecting pair, got ${page.url()}`);
    await page.getByRole('button', { name: 'Entire Bible' }).click();
    await page.locator('header:has-text("Entire King James Bible (66 Books)")').waitFor({ state: 'visible' });
    await page.waitForSelector('g.graph-node');
    await page.locator('aside:has-text("Co-occurring Pair")').waitFor({ state: 'visible' });
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('aside:has-text("Co-occurring Pair")').waitFor({ state: 'visible' });
    await page.locator('aside button:has-text("Single word")').click();

    await page.getByRole('button', { name: 'Compare Writers' }).click();
    await page.locator('main').getByRole('button', { name: 'Covenant', exact: true }).click();
    await page.locator('main h3:has-text("Moses")').waitFor({ state: 'visible' });
    await page.locator('main h3:has-text("David")').waitFor({ state: 'visible' });
    await page.locator('main h3:has-text("Paul")').waitFor({ state: 'visible' });

    await page.getByRole('button', { name: 'Book of Mormon' }).click();
    await page.locator('header:has-text("The Book of Mormon (15 Books)")').waitFor({ state: 'visible' });
    await page.getByRole('heading', { name: 'Nephi (Son of Lehi)', exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('heading', { name: 'Alma the Younger', exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('heading', { name: 'King Benjamin', exact: true }).waitFor({ state: 'visible' });

    // Switch to Plate Writers mode in Book of Mormon (small authors < 1,000 wds hidden by default)
    await page.getByRole('button', { name: 'Plate Writers' }).click();
    await page.getByRole('heading', { name: 'Mormon', exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('heading', { name: 'Enos', exact: true }).waitFor({ state: 'visible' });
    assert.equal(
      await page.getByRole('heading', { name: 'Amaleki', exact: true }).count(),
      0,
      'Small author Amaleki (<1,000 wds) is excluded by default'
    );
    await page.locator('select[aria-label="Minimum author word count"]').selectOption('500');
    await page.getByRole('heading', { name: 'Amaleki', exact: true }).waitFor({ state: 'visible' });
    await page.locator('select[aria-label="Minimum author word count"]').selectOption('1000');

    // Switch back to Speakers & Voices and inspect Christ in 3 Nephi
    await page.getByRole('button', { name: 'Speakers & Voices' }).click();
    await page.locator('main').getByRole('button', { name: 'Faith', exact: true }).click();
    await page.getByRole('heading', { name: 'Jesus Christ (3 Nephi)', exact: true }).waitFor({ state: 'visible' });

    const christSection = page.locator('section', {
      has: page.getByRole('heading', { name: 'Jesus Christ (3 Nephi)', exact: true }),
    });
    await christSection.locator('button').first().click();
    await page.locator('aside:has-text("Author: Jesus Christ (3 Nephi)")').waitFor({ state: 'visible' });

    await page.getByRole('button', { name: /^Passages/ }).click();
    await page.locator('aside:has-text("Across the 15 Books")').waitFor({ state: 'visible' });

    // Custom Text workflow: load sample, verify live word/section counter, analyze, verify dynamic title, empty Compare Writers message, & reload persistence
    await page.locator('header button[aria-label="Custom Text"]').click();
    await page.locator('[role="dialog"]').waitFor({ state: 'visible' });
    await page.locator('[role="dialog"] button:has-text("Load Sample")').click();
    await page.locator('[role="dialog"]:has-text("10 sections")').waitFor({ state: 'visible' });
    await page.locator('[role="dialog"] button:has-text("Analyze Text")').click();
    await page.locator('header:has-text("Custom Text · 1 Corinthians 13 (Charity)")').waitFor({ state: 'visible' });
    const titleAfterCustom = await page.title();
    assert.ok(
      titleAfterCustom.includes('1 Corinthians 13'),
      `Expected dynamic document.title for custom text, got ${titleAfterCustom}`
    );

    await page.getByRole('button', { name: 'Compare Writers' }).click();
    await page.locator('main:has-text("Author Comparison Uses Scripture Collections")').waitFor({ state: 'visible' });
    await page.reload({ waitUntil: 'networkidle' });
    assert.ok(page.url().includes('scope=custom'), `Expected scope=custom URL sync after reload, got ${page.url()}`);
    await page.locator('main button:has-text("Switch to New Testament Authors")').click();
    await page.locator('main h3:has-text("Paul")').waitFor({ state: 'visible' });

    // Re-open Custom Text modal and verify Saved Custom Texts chip strip appears
    await page.locator('header button[aria-label="Custom Text"]').click();
    await page.locator('[role="dialog"]:has-text("Saved Custom Texts")').waitFor({ state: 'visible' });
    await page.keyboard.press('Escape');
    await page.locator('[role="dialog"]').waitFor({ state: 'hidden' });

    // Top search combobox keyboard navigation ('/' focus + ArrowDown + Enter) + Passages Export buttons
    await page.getByRole('button', { name: 'Word Focus' }).click();
    await page.waitForSelector('g.graph-node');
    await page.locator('button[aria-label="Fit graph to view"]:has-text("100%")').waitFor({ state: 'visible' });
    await page.locator('button[aria-label="Zoom in"]').click();
    await page.locator('button[aria-label="Fit graph to view"]:has-text("125%")').waitFor({ state: 'visible' });
    await page.locator('button[aria-label="Fit graph to view"]').click();
    const searchInput = page.locator('input[aria-label="Search word to focus or compare"]');
    await searchInput.click();
    await searchInput.fill('merc');
    await page.locator('#word-search-listbox').waitFor({ state: 'visible' });
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForSelector('g.graph-node');
    await searchInput.click();
    await searchInput.fill('lov');
    await page.locator('#word-search-listbox').waitFor({ state: 'visible' });
    await page.keyboard.press('Enter');
    await page.locator('aside:has-text("Forms:")').waitFor({ state: 'visible' });
    await page.locator('aside button:has-text("Read verses")').click();
    await page.locator('aside button[aria-label="Export matching passages as Markdown"]').waitFor({ state: 'visible' });

    // Study Journal: Add standalone reflection note and verify Copy / Export buttons appear
    await page.locator('aside button:has-text("Journal")').click();
    await page.locator('aside button:has-text("Add note")').click();
    await page.locator('input[aria-label="New reflection title"]').fill('Grace Study Takeaway');
    await page.locator('textarea[aria-label="New reflection body"]').fill('Faith and grace reinforce each other across Romans and 2 Nephi.');
    await page.locator('aside button:has-text("Save note")').click();
    await page.locator('aside:has-text("Grace Study Takeaway")').waitFor({ state: 'visible' });
    await page.locator('aside button:has-text("Copy")').waitFor({ state: 'visible' });

    await context.close();

    // 2. Mobile (390x844)
    const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobilePage = await mobileContext.newPage();
    mobilePage.on('pageerror', (err) => errors.push(`mobile pageerror: ${err.message}`));
    mobilePage.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`mobile console.error: ${msg.text()}`);
    });

    await mobilePage.goto(URL, { waitUntil: 'networkidle' });
    await mobilePage.waitForSelector('g.graph-node');
    await mobilePage.locator('header button[aria-label="Copy shareable study link"]').waitFor({ state: 'visible' });
    const mobileOverflow = await mobilePage.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    assert.equal(mobileOverflow, false, 'No horizontal overflow on mobile');

    // Toggle left drawer, verify backdrop below 60px header, and close via backdrop click
    await mobilePage.locator('button[title="Toggle Settings"]').click();
    await mobilePage.locator('aside:has-text("Text Source")').first().waitFor({ state: 'visible' });
    const backdrop = mobilePage.locator('[data-testid="drawer-backdrop"]');
    await backdrop.waitFor({ state: 'visible' });
    const backdropBox = await backdrop.boundingBox();
    assert.ok(backdropBox && backdropBox.y >= 59, `Drawer backdrop sits below header (y=${backdropBox?.y})`);
    await backdrop.click({ position: { x: 350, y: 200 } });
    await backdrop.waitFor({ state: 'hidden' });

    await mobilePage.locator('button[title="Toggle Inspector"]').click();
    await mobilePage.locator('aside:has-text("Closest Related Words")').first().waitFor({ state: 'visible' });

    await mobileContext.close();

    assert.deepEqual(errors, [], `Expected zero browser errors, found: ${errors.join('; ')}`);
    console.log('Real Chrome E2E verification passed (Desktop 1440x900 & Mobile 390x844)!');
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
