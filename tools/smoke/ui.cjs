const { chromium } = require('playwright');
const S = process.env.S;
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', e => errors.push('pageerror: ' + e)); p.on('console', m => m.type()==='error' && errors.push('console: ' + m.text()));
  p.on('response', r => { if (r.url().includes('/api/') && r.status() >= 500) errors.push('HTTP ' + r.status() + ' ' + r.url()); });
  const res = []; const ok = (n, c, d='') => { res.push([n, !!c]); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' :: ' + d)); };
  await p.goto('http://127.0.0.1:5198/');
  await p.getByLabel('Your notes').waitFor();
  // language picker lists many languages
  const langs = await (async()=>{await p.waitForTimeout(1500);return p.getByLabel('Language').locator('option').count();})();
  ok('language picker has 40+ options', langs >= 40, langs);
  await p.getByLabel('Your notes').fill("Erkläre das Ohmsche Gesetz in einfachen Worten bitte.");
  await p.getByLabel('Language').selectOption('de');
  await p.waitForTimeout(800);
  const voiceOpts = await p.getByLabel(/Voice/).locator('option').allInnerTexts().catch(()=>[]);
  ok('German voices shown', voiceOpts.some(t=>/Sam|Kim/.test(t)), voiceOpts.join('|'));
  await p.getByRole('button', { name: 'Create lesson' }).click();
  await p.waitForURL(/#\/lesson\/lsn_/);
  ok('lesson page loads', await p.getByText('Lesson ready').waitFor({ timeout: 60000 }).then(()=>true).catch(()=>false));
  const h1 = await p.locator('h1').first().innerText();
  ok('German title shown', /Ohm/.test(h1), h1);
  ok('audio elements/buttons present', (await p.locator('audio, button:has-text("Play"), button:has-text("Listen")').count()) > 0);
  await p.screenshot({ path: S + '/shots/lesson-de.png', fullPage: true });
  // other pages
  for (const [name, hash, h1t] of [['Podcast studio','#/podcast','Turn your notes into a podcast'],['Long session','#/session','A long listening session'],['Library','#/library','Your library'],['Review','#/review','Review'],['Agent','#/agent','PodClass Agent'],['Settings','#/settings','Settings and status']]) {
    await p.goto('http://127.0.0.1:5198/' + hash); await p.waitForTimeout(1200);
    const h = await p.locator('h1').first().innerText().catch(()=>'(none)');
    const body = await p.locator('body').innerText();
    ok('page ' + name + ' renders', h === h1t && !/no such endpoint|newer than the PodClass server/i.test(body), h);
    await p.screenshot({ path: S + '/shots/' + name.replace(' ','-') + '.png', fullPage: true });
  }
  // settings: test LLM
  await p.goto('http://127.0.0.1:5198/#/settings'); await p.getByRole('button', { name: /Test the language model/ }).click();
  ok('settings LLM test passes', await p.getByText(/Answered in/).first().waitFor({ timeout: 30000 }).then(()=>true).catch(()=>false), await p.locator('main').innerText());
  const st = await p.locator('main').innerText(); ok('settings shows speech languages', /24|languages|English/i.test(st), st);
  // agent
  await p.goto('http://127.0.0.1:5198/#/agent'); await p.getByLabel('Message').fill('What is the status of my server?'); await p.getByRole('button', { name: 'Send' }).click();
  ok('agent answers', await p.getByText(/Done\. Your server is ready/).waitFor({ timeout: 30000 }).then(()=>true).catch(()=>false), await p.locator('main').innerText());
  await p.screenshot({ path: S + '/shots/agent.png', fullPage: true });
  // library shows lesson
  await p.goto('http://127.0.0.1:5198/#/library'); await p.waitForTimeout(1500);
  ok('library lists the lesson', /Ohm/i.test(await p.locator('main').innerText()));
  // podcast via UI
  await p.goto('http://127.0.0.1:5198/#/podcast'); await p.getByLabel(/notes/i).first().fill("Explain Ohm's law in simple words please for the podcast.");
  await p.getByRole('button', { name: /Write|Create|Make/i }).first().click();
  ok('podcast script appears', await p.getByText(/Welcome everyone/).first().waitFor({ timeout: 90000 }).then(()=>true).catch(()=>false), await p.locator('main').innerText());
  await p.screenshot({ path: S + '/shots/podcast.png', fullPage: true });
  // lesson -> podcast via the lesson page button
  await p.goto(p.url().split('#')[0] + '#/library'); await p.waitForTimeout(1200);
  await p.getByRole('link', { name: /Ohm/i }).first().click().catch(()=>{});
  await p.getByRole('button', { name: 'Make a podcast from this lesson' }).click().catch(()=>{});
  ok('lesson turned into a podcast', await p.getByText(/Welcome everyone/).first().waitFor({ timeout: 90000 }).then(()=>true).catch(()=>false), (await p.locator('main').innerText()).slice(0,300));
  // long session via UI
  await p.goto('http://127.0.0.1:5198/#/session'); await p.getByLabel(/notes/i).first().fill("Explain Ohm's law and circuits in detail, please.");
  await p.getByRole('button', { name: /Plan|Start|Create|Make/i }).first().click();
  ok('session page opens and finishes a part', await p.getByText(/Part 1|ready/i).first().waitFor({ timeout: 120000 }).then(()=>true).catch(()=>false), (await p.locator('main').innerText()).slice(0,300));
  await p.waitForTimeout(8000); await p.screenshot({ path: S + '/shots/session.png', fullPage: true });
  // review page after cards
  await p.goto('http://127.0.0.1:5198/#/review'); await p.waitForTimeout(1500); ok('review page has no error', !/error|could not/i.test(await p.locator('main').innerText()), await p.locator('main').innerText());
  // mobile overflow check
  await p.setViewportSize({ width: 360, height: 740 });
  for (const h of ['#/', '#/library', '#/settings', '#/agent', '#/podcast', '#/session']) { await p.goto('http://127.0.0.1:5198/' + h); await p.waitForTimeout(700); const o = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth); ok('no sideways scroll on phone ' + h, !o); }
  console.log('console/page errors:', JSON.stringify(errors));
  ok('no browser errors', errors.length === 0, errors.join('\n'));
  console.log(res.filter(r=>!r[1]).length + ' failed of ' + res.length);
  await b.close();
})();
