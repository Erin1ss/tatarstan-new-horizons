const schoolGeometry = window.TNH_ROUTE_GEOJSON['gymnasium-122-to-embankment'];
const [schoolLon,schoolLat] = schoolGeometry.metadata.snappedWaypoints[0].location;
const schoolOrigin = {
  label:'Гимназия № 122 · ул. Восстания, 80',
  lon:schoolLon,lat:schoolLat,source:'presentation'
};
export const schoolPlan = {
  stopIds:['embankment'],
  explanation:'Поездка начинается у гимназии № 122 и заканчивается на набережной Казанки.'
};
export function savedPresentationRoute(ids,mode,origin) {
  return mode==='car' && ids.length===1 && ids[0]==='embankment' &&
    origin?.source==='presentation' && origin.lon===schoolLon && origin.lat===schoolLat
    ? schoolGeometry : null;
}

const $ = selector => document.querySelector(selector);
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const smooth = t => t*t*(3-2*t);
const names = ['Где начинается путь', 'Остров на Волге', 'Слобода и костюм', 'Собрать поездку', 'Дорога к реке', 'Берег Казанки', 'Свободный просмотр'];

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
  let session, scene, hud, pointer, shutter, plate, cultureNote, closingNote, highlight, index, busy, pendingNext=false;
  let checkpoints = [], pos = { x: 0, y: 0 };
  const cleanHover = () => { highlight?.removeAttribute('data-demo-target'); highlight = null; };
  function hideCursor() { cleanHover(); pointer.classList.remove('visible','press'); }
  function mapStage(expanded) {
    $('#plan-map-stage').classList.toggle('demo-map-stage',expanded);
    if(app.map()?.loaded) app.map().map.resize();
  }
  function primaryMapStage(expanded) {
    $('#map-stage').classList.toggle('demo-map-stage',expanded);
    const map=app.primaryMap?.();
    if(map?.loaded) map.map.resize();
  }
  function cleanScene({ preservePlanMap = false } = {}) {
    scene?.abort();
    app.map()?.controller?.cancel(true);
    app.costumePresentation(false);
    if(!preservePlanMap){plate?.remove();plate=null;}
    cultureNote?.remove(); cultureNote = null;
    closingNote?.remove(); closingNote = null;
    if (!preservePlanMap && $('#plan-map-stage').classList.contains('demo-map-stage')) mapStage(false);
    if ($('#map-stage').classList.contains('demo-map-stage')) primaryMapStage(false);
    hideCursor();
  }
  function exit() {
    if (!session) return;
    pendingNext=false;
    cleanScene();
    session.abort(); session = scene = null;
    hud.remove(); pointer.remove(); shutter.remove();
    document.documentElement.classList.remove('demo-active');
    const target = index >= 3 ? $('#plan-title') : trigger;
    target.focus({preventScroll:true});
  }
  function capture() {
    return { data:app.capture(), inputs:[...form.elements].map(e=>[e.value,e.checked]),
      origin:window.TNH_ROUTE_ORIGIN.get(), details:$('.planner-options').open, status:$('#planner-status').textContent, y:scrollY };
  }
  function restore(state) {
    const picker=window.TNH_ROUTE_ORIGIN;
    if (JSON.stringify(picker.get())!==JSON.stringify(state.origin)) {
      if (state.origin) picker.set(state.origin); else picker.clear();
    }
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
    await animate(signal,reduced()?0:780,t=>{
      const r=control.getBoundingClientRect();
      pos.x=from.x+(r.left+r.width*.51-from.x)*t;
      pos.y=from.y+(r.top+r.height*.53-from.y)*t-Math.sin(t*Math.PI)*Math.min(27,innerHeight*.03);
      pointer.style.transform='translate3d('+pos.x+'px,'+pos.y+'px,0)';
    });
    highlight=control; control.dataset.demoTarget='hover';
    await animate(signal,reduced()?0:320,()=>{});
    if (action) {
      control.dataset.demoTarget='press';pointer.classList.add('press');
      await animate(signal,reduced()?0:140,()=>{});
      el.focus({preventScroll:true});
      action(el); pointer.classList.remove('press');
      await animate(signal,reduced()?0:400,()=>{});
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
    plate.innerHTML='<div><img src="assets/presentation-gymnasium.webp" alt=""><object type="image/svg+xml" data="assets/presentation-gymnasium-route.svg" aria-label="Автомобильный маршрут от Гимназии № 122 до набережной Казанки" tabindex="-1"></object></div><figcaption>Гимназия № 122 — набережная Казанки · 8,5 км<br><small>Esri · Vantor · Earthstar Geographics · GIS User Community · маршрут © OpenStreetMap</small></figcaption>';
    $('#plan-map-stage').append(plate);
  }
  function showCultureNote(label='Казанцы · сегодня', copy='От старой Казани к современному берегу: здесь прогулки, спорт и встречи у воды стали частью городской жизни.', host=$('#plan-map-stage')) {
    cultureNote?.remove();
    cultureNote=document.createElement('aside');
    cultureNote.className='demo-culture-note';
    cultureNote.setAttribute('aria-label',label);
    const heading=document.createElement('strong');
    heading.textContent=label;
    const text=document.createElement('p');
    text.textContent=copy;
    cultureNote.append(heading,text);
    host.append(cultureNote);
  }
  function showClosingNote() {
    closingNote?.remove();
    closingNote=document.createElement('aside');
    closingNote.className='demo-closing-note';
    closingNote.setAttribute('aria-label','Завершение маршрута');
    closingNote.innerHTML='<span>Казань · финальная точка</span><strong>Берег Казанки</strong><p>Здесь вода остаётся частью повседневной жизни города.</p>';
    $('#plan-map-stage').append(closingNote);
  }
  async function aimAtPoint(to,signal,action=()=>{}) {
    const from={...pos};
    pointer.classList.add('visible');
    await animate(signal,reduced()?0:780,t=>{
      pos.x=from.x+(to.x-from.x)*t;pos.y=from.y+(to.y-from.y)*t;
      pointer.style.transform='translate3d('+pos.x+'px,'+pos.y+'px,0)';
    });
    await animate(signal,reduced()?0:320,()=>{});
    pointer.classList.add('press');
    await animate(signal,reduced()?0:140,()=>{});
    action();
    pointer.classList.remove('press');
    await animate(signal,reduced()?0:400,()=>{});
  }
  async function aimAtMapStop(map,stop,signal) {
    if(!map?.loaded||!stop?.coordinates) {
      const object=plate?.querySelector('object');
      const rect=object?.getBoundingClientRect();
      if(!rect?.width||!rect?.height)return;
      const end=object.contentDocument?.querySelector('.label.end circle');
      const viewBox=end?.ownerSVGElement?.viewBox?.baseVal;
      const point=end&&viewBox?.width&&viewBox?.height
        ? {x:rect.left+Number(end.getAttribute('cx'))/viewBox.width*rect.width,y:rect.top+Number(end.getAttribute('cy'))/viewBox.height*rect.height}
        : {x:rect.left+rect.width*1148.4/1600,y:rect.top+rect.height*711.4/900};
      await aimAtPoint(point,signal);
      return;
    }
    const target=stop.coordinates;
    map.map.easeTo({center:target,zoom:Math.max(map.map.getZoom(),map.quality==='compatibility'?14.2:14.8),bearing:map.map.getBearing(),pitch:map.cameraPitch(),duration:reduced()?0:650,essential:false});
    await until(signal,()=>!map.map.isMoving(),1100);
    const rect=map.map.getContainer().getBoundingClientRect();
    const projected=map.map.project(target);
    await aimAtPoint({x:rect.left+projected.x,y:rect.top+projected.y},signal,()=>map.focusPlace(stop));
  }
  async function perform(i,signal) {
    if(i===0) {
      $('#day-tab-1').click();
      await frameElement($('#top'),signal,true);
    } else if(i===1) {
      await frameElement($('#route'),signal,true);
      await click('#day-tab-2',signal);
      await click('#stop-list [data-stop-id="monastery"]',signal);
      hideCursor(); primaryMapStage(true);
      showCultureNote('Успенский собор и монастырь · ЮНЕСКО','Объект наследия расположен в Свияжске у слияния трёх рек. Весь остров в список не входит.',$('#map-stage'));
    } else if(i===2) {
      await frameElement($('#route'),signal,true);
      await click('#day-tab-1',signal);
      await click('#stop-list [data-stop-id="sloboda"]',signal);
      hideCursor(); app.costumePresentation(true);
      await frameElement($('#map-stage'),signal);
      await animate(signal,reduced()?0:700,()=>{});
    } else if(i===3) {
      const initial=['kremlin','sviyazhsk','embankment'];
      for(const field of form.querySelectorAll('[name=mustVisit],[name=exclude]')) {
        field.checked=field.name==='mustVisit' && initial.includes(field.value);
      }
      $('.planner-options').open=true;
      const selection=form.querySelector('[name=mustVisit]').closest('fieldset');
      await frameElement(selection,signal);
      await animate(signal,reduced()?0:650,()=>{});
      for(const id of ['kremlin','sviyazhsk']) await click('[name=mustVisit][value="'+id+'"]',signal);
      await aim('[name=mustVisit][value=embankment]',signal);
      await aim('#trip-days',signal,el=>{el.value='1';el.dispatchEvent(new Event('input',{bubbles:true}));});
      await click('[name=area][value=city]',signal);
      await click('[name=transport][value=car]',signal);
      await aim('#origin-query',signal,el=>{
        el.value='Гимназия № 122 · ул. Восстания, 80';
        el.dispatchEvent(new Event('input',{bubbles:true}));
        window.TNH_ROUTE_ORIGIN.set(schoolOrigin);
      });
      await click('#stop-list [data-stop-id="embankment"]',signal);
      hideCursor(); primaryMapStage(true);
      const primary=app.primaryMap?.();
      if(primary?.loaded)primary.map.resize();
      showCultureNote('Казань · берег Казанки','Точка прибытия выбрана. Дальше — путь от гимназии до воды.',$('#map-stage'));
    } else if(i===4) {
      await click('.planner-submit',signal); hideCursor();
      await frameElement($('#plan-map-stage'),signal);
      if(!await until(signal,()=>!$('.planner-submit').disabled,7500)) throw Error('Planner timeout');
      mapStage(true);
      showCultureNote();
      let mapped=false;
      const update=app.mapUpdate();
      Promise.resolve(update).then(()=>{mapped=true;},()=>{});
      const ready=await until(signal,()=>mapped && app.map()?.loaded && app.map()?.routeFeature &&
        !app.map().failed && app.map().map.areTilesLoaded(),2200);
      if(ready) {
        const controller=app.map().controller;
        controller.start(12000);
        await until(signal,()=>!controller.isPlaying,13200);
      } else {
        showPlate();
        const view=plate.firstElementChild;
        await animate(signal,reduced()?0:12000,t=>{view.style.transform='scale('+(1+.025*(1-t))+') translateX('+(-.8*(1-t))+'%)';});
      }
    } else if(i===5) {
      mapStage(true);
      const map=app.map?.();
      if(!map?.loaded||map.failed){if(!plate)showPlate();}
      const stop=$('#plan-timeline [data-stop-id="embankment"]') || $('#plan-timeline [data-stop-id]');
      await click(stop,signal);
      hideCursor();
      if(!map?.loaded||map.failed) {if(!plate)showPlate();}
      else map.map.resize();
      const selected=map?.loaded&&!map.failed?map.activeStops?.find(item=>item.id==='embankment'):null;
      await aimAtMapStop(map,selected,signal);
      showClosingNote();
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
    if(to>=6){exit();return;}
    const preservePlanMap=to===5 && $('#plan-map-stage').classList.contains('demo-map-stage');
    cleanScene({preservePlanMap});
    if(restart){restore(checkpoints[0]);checkpoints.length=1;}
    scene=new AbortController();const {signal}=scene;
    const backwards = to < index && !restart;
    index=to;busy=true;updateHud();
    try {
      if(backwards && checkpoints[to+1]) {
        const saved=checkpoints[to+1];restore(saved);
        if(to===2)app.costumePresentation(true);
        if(to===4){mapStage(true);if(saved.offline)showPlate();showCultureNote();}
        if(to===5){mapStage(true);if(saved.offline)showPlate();showClosingNote();}
      } else {
        await perform(to,signal);
        signal.throwIfAborted();
        checkpoints[to+1]={...capture(),offline:!!plate};
      }
    } catch(error) {
      if(!signal.aborted){console.warn('Презентация прервана',error);exit();}
    } finally {
      if(!signal.aborted){
        busy=false;updateHud();hud.focus({preventScroll:true});
        if(pendingNext){
          pendingNext=false;
          requestAnimationFrame(()=>{if(!signal.aborted)go(to+1);});
        }
      }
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
      else if(key==='restart'){pendingNext=false;go(0,true);}
      else if(key==='next'&&busy){pendingNext=true;}
      else go(index+(key==='next'?1:-1));
    }
    hud.onclick=e=>{const btn=e.target.closest('button');if(btn)command(btn.dataset.do);};
    shutter.onclick=e=>{
      if(e.button!==0)return;
      e.preventDefault();e.stopPropagation();
      command('next');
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
    for (const asset of ['presentation-gymnasium.webp','presentation-gymnasium-route.svg']) { const img=new Image(); img.src=new URL(asset,import.meta.url); }
    checkpoints=[capture()];busy=false;hud.focus({preventScroll:true});go(0);
  }
  trigger.addEventListener('click',start);
  return {get signal(){return session ? scene?.signal : null;}};
}
