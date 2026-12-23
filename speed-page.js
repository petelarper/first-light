// "Show speed" and "Test speed" on the You page. The measuring is in speed.js; nothing is sent anywhere
const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:24px"><path d="M4 17a8.500 8.500 0 1 1 16 0M12 14l4-5"/></svg>';
export function start(app) {
  const { ui, meter } = app, make = (tag, cls, words) => { const e = document.createElement(tag); if (cls) e.className = cls; if (words) e.textContent = words; return e; };
  const show = ui.button({ id: 'speed-show', where: 'menu', icon: ICON, label: 'Show speed', onClick() { meter.show(!meter.on); told(); } }), state = make('span', 'ui-sub'); show.append(state);
  const told = () => { state.textContent = meter.on ? 'On' : 'Off'; show.setAttribute('aria-pressed', meter.on); }; told();
  ui.button({ id: 'speed-test', where: 'menu', icon: ICON, label: 'Test speed, ten seconds', async onClick() {
    if (app.state.view === 'map') app.view('land'); ui.closeSheet(); ui.close(); await new Promise(r => setTimeout(r, 900));
    if (document.querySelector('.ui-result')) return;   // the card that explains moving came first
    ui.toast('Turning once around. Touch the picture to stop.', { ms: 9000 }); const m = await meter.test(); if (!m) return ui.toast('The test was stopped');
    const box = make('div'), row = make('div', 'acts'), copy = make('button', 'ui-go quiet', 'Copy'), ok = make('button', 'ui-go', 'Done'), words = make('p', '', m.text + '.'); words.style.cssText = 'margin:12px 0;line-height:1.45;user-select:text;-webkit-user-select:text';
    row.append(copy, ok); box.append(make('h2', 'ui-title', `${m.fps} frames a second`), words, row); const r = ui.result(box); ok.onclick = r.close;
    copy.onclick = async () => { try { await navigator.clipboard.writeText(m.text); copy.textContent = 'Copied'; } catch { getSelection().selectAllChildren(words); copy.textContent = 'Selected, now copy it'; } };
  } });
}
