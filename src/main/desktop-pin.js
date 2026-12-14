'use strict';

// The deck owns the only live instance. Project its painted pixels, never
// a second renderer with the same subscriptions, actions or permissions.
const html = '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'">' +
  '<style>body{margin:0;background:#11151a}img{width:100vw;height:100vh;object-fit:contain;display:block}</style><img alt="">';

// Executes only in the trusted local deck. A replacement with the same public
// slot ID gets a new identity. Exclude covered tiles and transient menus.
function visibleTiles() {
  const {document,innerWidth,innerHeight,crypto}=globalThis;
  const tiles = [];
  if (document.hidden || document.querySelector('dialog[open], [aria-modal="true"]:not([hidden])')) return tiles;
  for (const el of document.querySelectorAll('.key[data-id], [data-widget-id]')) {
    if (el.closest('[hidden],[inert]') || el.querySelector('webview,iframe,video,input,textarea')) continue;
    const rect = el.getBoundingClientRect();
    const x = Math.ceil(rect.left), y = Math.ceil(rect.top);
    const width = Math.floor(rect.right) - x, height = Math.floor(rect.bottom) - y;
    if (x < 0 || y < 0 || width < 24 || height < 24 || x+width > innerWidth || y+height > innerHeight) continue;
    if (![.2,.5,.8].every(u => [.2,.5,.8].every(v => el.contains(document.elementFromPoint(x+u*width,y+v*height))))) continue;
    const widget = el.dataset.widgetId;
    const name = widget ? el.getAttribute('aria-label') || widget : el.querySelector('.label')?.textContent || el.dataset.id;
    el.dataset.pinInstance ??= crypto.randomUUID();
    tiles.push({ instance: el.dataset.pinInstance, id: widget || el.dataset.id, widget: Boolean(widget),
      name: name.slice(0,70), rect: {x,y,width,height} });
  }
  return tiles;
}

function fitPin(area, rect, target) {
  const scale = Math.min(1, Math.min(360,area.width-24)/rect.width, Math.min(220,area.height-24)/rect.height);
  const width = Math.max(1,Math.round(rect.width*scale)), height = Math.max(1,Math.round(rect.height*scale));
  const right = area.x+area.width-width-12, bottom = area.y+area.height-height-12;
  let x = right, y = area.y+12;
  if (target) {
    y = target.y;
    x = target.x+target.width+8;
    if (x>right) x = target.x-width-8 >= area.x ? target.x-width-8 : target.x+target.width-width-12;
  }
  return {x:Math.round(Math.max(area.x,Math.min(right,x))), y:Math.round(Math.max(area.y,Math.min(bottom,y))),width,height};
}

const collect = '(' + visibleTiles.toString() + ')()';
const escape = label => String(label).replace(/[\x00-\x1f]/g,' ').replaceAll('&','&&');

class DesktopPin {
  constructor({ BrowserWindow, Menu, screen, reader, deck, lockDown, t, report }) {
    Object.assign(this,{BrowserWindow,Menu,screen,reader,deck,lockDown,t,report});
  }

  stop() {
    const current=this.current;
    this.current=null;
    clearTimeout(current?.timer);
    clearTimeout(current?.watchdog);
    if (current && !current.win.isDestroyed()) current.win.destroy();
  }

  async choose() {
    const { Menu, t } = this;
    const deck = this.deck();
    const entries = [];
    if (this.current) entries.push({label:t('Remove desktop pin'),click:()=>this.stop()});
    const tiles = deck ? await deck.webContents.executeJavaScript(collect) : [];
    if (tiles.length && this.deck()===deck) {
      const pin = (tile,app) => { void this.pin(deck,tile,app).catch(this.report); };
      const targets = this.reader()?.captureWindows().filter(item=>{
        const area=this.screen.getPrimaryDisplay().workArea;
        const rect=this.screen.screenToDipRect(null,item.bounds);
        return rect.x+rect.width>area.x && rect.x<area.x+area.width &&
          rect.y+rect.height>area.y && rect.y<area.y+area.height;
      }).slice(0,32) ?? [];
      for (const tile of tiles) {
        const submenu = [{label:t('Main monitor'),click:()=>pin(tile)}];
        if (targets.length) submenu.push({label:t('Beside an app window'),submenu:targets.map(app=>({
          label:escape(app.executable+' · '+app.title.slice(0,60)),click:()=>pin(tile,app),
        }))});
        entries.push({label:t(tile.widget ? 'Widget' : 'Key')+' · '+escape(tile.name),submenu});
      }
    } else entries.push({label:t('Show a visible key or widget first'),enabled:false});
    Menu.buildFromTemplate(entries).popup();
  }

  async pin(deck,tile,app) {
    this.stop();
    if (this.deck()!==deck || deck.isDestroyed()) return;
    const win=new this.BrowserWindow({ title:'Lastra · '+this.t('Desktop pin'), show:false, frame:false,
      focusable:false, skipTaskbar:true, resizable:false, movable:false, minimizable:false, maximizable:false,
      fullscreenable:false, alwaysOnTop:true, hasShadow:false, backgroundColor:'#11151a',
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,spellcheck:false} });
    const current=this.current={win,deck,tile,app};
    win.setIgnoreMouseEvents(true);
    win.setAlwaysOnTop(true,'floating');
    this.lockDown(win.webContents);
    win.once('closed',()=>{ if (this.current===current) this.stop(); });
    try {
      await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));
      await this.frame(current);
    } catch (error) {
      if (this.current===current) this.stop();
      throw error;
    }
  }

  async frame(current) {
    const {deck,win,tile,app}=current;
    const active=()=>this.current===current && this.deck()===deck && !deck.isDestroyed() && !win.isDestroyed();
    const cancel=()=>{ if (this.current===current) this.stop(); };
    if (!active()) return cancel();
    current.watchdog=setTimeout(cancel,4000);
    current.watchdog.unref();
    const source=async()=>{
      if (!active()) return null;
      const candidates=await deck.webContents.executeJavaScript(collect);
      return candidates.find(row=>row.instance===tile.instance && row.id===tile.id && row.widget===tile.widget);
    };
    try {
      const before=await source();
      if (!before || !active()) return cancel();
      const contents=deck.webContents, zoom=contents.getZoomFactor();
      const rect=Object.fromEntries(Object.entries(before.rect).map(([name,value])=>[name,Math.round(value*zoom)]));
      const image=await contents.capturePage(rect);
      const after=await source();
      if (!active() || !after || image.isEmpty() || zoom!==contents.getZoomFactor() ||
          JSON.stringify(before.rect)!==JSON.stringify(after.rect)) return cancel();
      const area=this.screen.getPrimaryDisplay().workArea;
      let target;
      if (app) {
        const row=this.reader()?.pinWindow(app.id,app.path);
        if (!row?.bounds) return cancel();
        target=this.screen.screenToDipRect(null,row.bounds);
        if (target.x+target.width<=area.x || target.x>=area.x+area.width ||
            target.y+target.height<=area.y || target.y>=area.y+area.height) return cancel();
      }
      const bounds=fitPin(area,rect,target);
      if (JSON.stringify(bounds)!==current.bounds) {
        win.setBounds(bounds);
        current.bounds=JSON.stringify(bounds);
      }
      const url=image.resize({width:bounds.width,height:bounds.height,quality:'good'}).toDataURL();
      if (url!==current.url) {
        await win.webContents.executeJavaScript('document.images[0].src='+JSON.stringify(url)+';void 0');
        current.url=url;
      }
      if (!active()) return cancel();
      if (!win.isVisible()) win.showInactive();
      clearTimeout(current.watchdog);
      current.timer=setTimeout(()=>void this.frame(current),1000);
      current.timer.unref();
    } catch (error) {
      if (active()) this.report(error);
      cancel();
    }
  }
}

module.exports={DesktopPin,fitPin,visibleTiles};
