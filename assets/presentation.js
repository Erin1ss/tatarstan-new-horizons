// This itinerary has matching, bundled driving geometry in day-2-car.geojson.
export const islandPlan = {
  stopIds: ['kremlin', 'sviyazhsk', 'monastery'],
  explanation: 'Первый день — Казанский кремль. На второй день выезжайте в Свияжск и осмотрите Успенский монастырь.'
};

const $ = selector => document.querySelector(selector);
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const smooth = t => t*t*(3-2*t);
const names = ['Знакомство', 'Остров-град', 'Настройка поездки', 'Дорога', 'Два дня пути', 'Свободный просмотр'];

function animate(signal, duration, draw) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    let frame;
    const start = performance.now();
    function abort() { cancelAnimationFrame(frame); reject(signal.reason); }
    signal.addEventListener('abort', abort, {once:true});
    function tick(now) {
      const t = duration ? Math.min(1, (now-start)/duration) : 1;
      draw(smooth(t));
      if (t < 1) frame = requestAnimationFrame(tick);
      else { signal.removeEventListener('abort', abort); resolve(); }
    }
    tick(start);
  });
}

export function installPresentation(app) {
  const trigger = $('#presentation-open'), form = $('#planner-form');
  let session, scene, hud, pointer, shutter, plate, highlight, index, busy;
  let checkpoints = [], pos = { x: 0, y: 0 };
  const cleanHover = () => { highlight?.removeAttribute('data-demo-target'); highlight = null; };
  function hideCursor() { cleanHover(); pointer.classList.remove('visible','press'); }
  function mapStage(expanded) {
    $('#plan-map-stage').classList.toggle('demo-map-stage',expanded);
    if(app.map()?.loaded) app.map().map.resize();
  }
  function cleanScene() {
    scene?.abort();
    app.map()?.controller?.cancel(true);
    plate?.remove(); plate = null;
    if ($('#plan-map-stage').classList.contains('demo-map-stage')) mapStage(false);
    hideCursor();
  }
  function exit() {
    if (!session) return;
    cleanScene();
    session.abort(); session = scene = null;
    hud.remove(); pointer.remove(); shutter.remove();
    document.documentElement.classList.remove('demo-active');
    const target = index >= 3 ? $('#plan-title') : trigger;
    target.focus({preventScroll:true});
  }
  function capture() {
    return { data:app.capture(), inputs:[...form.elements].map(e=>[e.value,e.checked]),
      details:$('.planner-options').open, status:$('#planner-status').textContent, y:scrollY };
  }
  function restore(state) {
    app.restore(state.data);
    [...form.elements].forEach((el,i)=>{
      if (el.type==='checkbox' || el.type==='radio') el.checked=state.inputs[i][1];
      else if (el.tagName==='INPUT') el.value=state.inputs[i][0];
    });
    $('#trip-days').dispatchEvent(new Event('input',{bubbles:true}));
    $('.planner-options').open=state.details;
    $('#planner-status').textContent=state.status;
    scrollTo({top:state.y,behavior:'instant'});
  }
  async function frameElement(el, signal, top=false) {
    const start = scrollY;
    const rect = el.getBoundingClientRect();
    const header = $('.masthead').offsetHeight;
    const offset = top ? header+14 : Math.max(header+18,(innerHeight-rect.height)*.46);
    const end = Math.max(0, Math.min(document.documentElement.scrollHeight-innerHeight, start+rect.top-offset));
    await animate(signal,reduced()?0:Math.min(850,220+Math.abs(end-start)*.19), t=>{
      scrollTo({top:start+(end-start)*t,behavior:'instant'});
    });
  }
  async function aim(el, signal, action) {
    if (typeof el==='string') el=$(el);
    if (!el) throw Error('Missing demonstration target');
    const control=el.matches('input[type=radio],input[type=checkbox]') ? el.closest('label') : el;
    const rect=control.getBoundingClientRect();
    if (rect.top<$('.masthead').offsetHeight+12 || rect.bottom>innerHeight-65) {
      hideCursor(); await frameElement(control,signal);
    }
    cleanHover();
    pointer.classList.add('visible');
    const from = {...pos};
    await animate(signal,reduced()?0:530,t=>{
      const r=control.getBoundingClientRect();
      pos.x=from.x+(r.left+r.width*.51-from.x)*t;
      pos.y=from.y+(r.top+r.height*.53-from.y)*t-Math.sin(t*Math.PI)*Math.min(27,innerHeight*.03);
      pointer.style.transform='translate3d('+pos.x+'px,'+pos.y+'px,0)';
    });
    highlight=control; control.dataset.demoTarget='hover';
    await animate(signal,reduced()?0:125,()=>{});
    if (action) {
      control.dataset.demoTarget='press';pointer.classList.add('press');
      await animate(signal,reduced()?0:95,()=>{});
      el.focus({preventScroll:true});
      action(el); pointer.classList.remove('press');
      await animate(signal,reduced()?0:145,()=>{});
    }
    cleanHover();
  }
  const click=(selector,signal)=>aim(selector,signal,el=>el.click());
  async function until(signal, condition, limit) {
    const end=performance.now()+limit;
    while (!condition() && performance.now()<end) await animate(signal,75,()=>{});
    signal.throwIfAborted(); return !!condition();
  }
  function showPlate() {
    plate=document.createElement('figure');plate.className='demo-road';
    plate.innerHTML='<div><img src="assets/presentation-volga.webp" alt=""><img src="assets/presentation-road.svg" alt="Автомобильная дорога от Казани до Свияжска и обратно"></div><figcaption>Казань — Свияжск · сохранённый участок<br><small>Esri · Vantor · Earthstar Geographics · GIS User Community · © OpenStreetMap</small></figcaption>';
    $('#plan-map-stage').append(plate);
  }
  async function perform(i,signal) {
    if(i===0) {
      $('#day-tab-1').click();
      await frameElement($('#top'),signal,true);
    } else if(i===1) {
      await frameElement($('#route'),signal,true);
      await click('#day-tab-2',signal);
      await click('#stop-list [data-stop-id="monastery"]',signal);
      hideCursor(); await frameElement($('#place-detail'),signal);
    } else if(i===2) {
      await frameElement($('#planner'),signal,true);
      for(const input of form.querySelectorAll('[name=exclude]:checked,[name=mustVisit]:checked')) input.click();
      await aim('#trip-days',signal,el=>{el.value='2';el.dispatchEvent(new Event('input',{bubbles:true}));});
      for(const [name,value] of [['area','nearby'],['interest','unesco'],['pace','relaxed'],['transport','car']]) {
        const input=form.querySelector('[name="'+name+'"][value="'+value+'"]');
        await aim(input,signal,el=>{if(!el.checked)el.click();});
      }
      if(!$('.planner-options').open) await click('.planner-options summary',signal);
      for(const id of islandPlan.stopIds) await click('[name=mustVisit][value="'+id+'"]',signal);
      await click('.planner-options summary',signal); hideCursor();
    } else if(i===3) {
      await click('.planner-submit',signal); hideCursor();
      await frameElement($('#plan-map-stage'),signal);
      if(!await until(signal,()=>!$('.planner-submit').disabled,7500)) throw Error('Planner timeout');
      mapStage(true);
      let mapped=false;
      const update=app.mapUpdate();
      Promise.resolve(update).then(()=>{mapped=true;},()=>{});
      const ready=await until(signal,()=>mapped && app.map()?.loaded && app.map()?.routeFeature &&
        !app.map().failed && app.map().map.areTilesLoaded(),2200);
      if(ready) {
        const controller=app.map().controller;
        await controller.start(5400);
        await until(signal,()=>!controller.isPlaying,6500);
      } else {
        showPlate();
        const view=plate.firstElementChild;
        await animate(signal,reduced()?0:3200,t=>{view.style.transform='scale('+(1+.21*(1-t))+') translateX('+(-3*(1-t))+'%)';});
      }
    } else if(i===4) {
      await frameElement($('#plan-timeline'),signal);
      const stop=$('#plan-timeline [data-stop-id="monastery"]') || $('#plan-timeline [data-stop-id]');
      await click(stop,signal);
      hideCursor(); await frameElement($('#plan-timeline'),signal);
    }
  }
  function updateHud() {
    hud.querySelector('output').textContent=String(index+1).padStart(2,'0')+' / 06';
    hud.querySelector('output').setAttribute('aria-label',names[index]);
    hud.dataset.busy=String(busy);
    hud.querySelector('[data-do=prev]').disabled=busy||index===0;
    hud.querySelector('[data-do=next]').disabled=busy;
  }
  async function go(to, restart=false) {
    if(!session || (busy&&!restart) || to<0) return;
    if(to>=5){exit();return;}
    cleanScene();
    if(restart){restore(checkpoints[0]);checkpoints.length=1;}
    scene=new AbortController();const {signal}=scene;
    const backwards = to < index && !restart;
    index=to;busy=true;updateHud();
    try {
      if(backwards && checkpoints[to+1]) {
        const saved=checkpoints[to+1];restore(saved);
        if(to===3){mapStage(true);if(saved.offline)showPlate();}
      } else {
        await perform(to,signal);
        signal.throwIfAborted();
        checkpoints[to+1]={...capture(),offline:!!plate};
      }
    } catch(error) {
      if(!signal.aborted){console.warn('Презентация прервана',error);exit();}
    } finally {
      if(!signal.aborted){busy=false;updateHud();hud.focus({preventScroll:true});}
    }
  }
  function start() {
    if(session || $('.planner-submit').disabled) return;
    session=new AbortController();
    const {signal}=session;
    hud=document.createElement('div');hud.className='demo-hud';hud.tabIndex=-1;
    hud.setAttribute('role','group');hud.setAttribute('aria-label','Управление презентацией');
    hud.innerHTML='<button data-do="prev" aria-label="Предыдущая сцена" title="Назад (←)">←</button><output aria-live="polite"></output><button data-do="next" aria-label="Следующая сцена" title="Далее (пробел)">→</button><button data-do="restart" aria-label="Начать сначала" title="Сначала">↺</button><button data-do="exit" title="Свободный просмотр (Esc)">Выйти</button>';
    shutter=document.createElement('div');shutter.className='demo-shutter';
    pointer=document.createElement('div');pointer.className='demo-pointer';pointer.setAttribute('aria-hidden','true');
    pointer.innerHTML='<svg viewBox="0 0 25 32"><path d="M3 2 22 17l-9 1.5 4 9-4.3 2-4.2-9L3 26Z" fill="#192e27" stroke="#fff9ef" stroke-width="2" stroke-linejoin="round"/></svg>';
    document.body.append(shutter,pointer,hud);
    document.documentElement.classList.add('demo-active');
    pos={x:innerWidth*.72,y:innerHeight*.6};
    function command(key) {
      if(key==='exit')exit();
      else if(key==='restart')go(0,true);
      else go(index+(key==='next'?1:-1));
    }
    hud.onclick=e=>{const btn=e.target.closest('button');if(btn)command(btn.dataset.do);};
    shutter.onclick=e=>{
      shutter.style.pointerEvents='none';
      const underlying=document.elementFromPoint(e.clientX,e.clientY);
      shutter.style.pointerEvents='';
      if(!underlying?.closest('a,button,input,summary,select,textarea,label')) command('next');
    };
    shutter.addEventListener('wheel',e=>e.preventDefault(),{passive:false,signal});
    window.addEventListener('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey)return;
      if(e.key==='Tab'){
        const buttons=[...hud.querySelectorAll('button:enabled')];
        const at=buttons.indexOf(document.activeElement);
        e.preventDefault();buttons[(at+(e.shiftKey?-1:1)+buttons.length)%buttons.length].focus();return;
      }
      if(e.key===' ' && e.target.closest('.demo-hud button'))return;
      const cmd=({' ':'next',ArrowRight:'next',PageDown:'next',ArrowLeft:'prev',PageUp:'prev',Escape:'exit'})[e.key];
      if(cmd){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)command(cmd);}
    },{capture:true,signal});
    window.addEventListener('pagehide',exit,{once:true,signal});
    for (const asset of ['presentation-volga.webp','presentation-road.svg']) { const img=new Image(); img.src=new URL(asset,import.meta.url); }
    checkpoints=[capture()];busy=false;hud.focus({preventScroll:true});go(0);
  }
  trigger.addEventListener('click',start);
  return {get signal(){return session ? scene?.signal : null;}};
}
