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
const names = ['Где начинается путь', 'Остров на Волге', 'Слобода и костюм', 'Собрать поездку', 'Дорога к реке', 'Берег Казанки', 'Открыть сайт'];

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
  let session, scene, hud, pointer, shutter, plate, cultureNote, closingNote, siteQr, highlight, index, busy, pendingNext=false;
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
    siteQr?.remove(); siteQr = null;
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
      action(el); pointer.classList.remove('press');
      await animate(signal,reduced()?0:400,()=>{});
    }
    cleanHover();
  }
  function setRangeValue(range,value) {
    range.value=String(value);
    range.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function rangeThumbPoint(range,value) {
    const rect=range.getBoundingClientRect();
    const css=getComputedStyle(range);
    const thumb=getComputedStyle(range,'::-webkit-slider-thumb');
    const measuredThumb=Number.parseFloat(thumb.width);
    const thumbWidth=Number.isFinite(measuredThumb)&&measuredThumb>=8&&measuredThumb<=48?measuredThumb:16;
    const leftInset=(Number.parseFloat(css.borderLeftWidth)||0)+(Number.parseFloat(css.paddingLeft)||0);
    const rightInset=(Number.parseFloat(css.borderRightWidth)||0)+(Number.parseFloat(css.paddingRight)||0);
    const start=rect.left+leftInset+thumbWidth/2;
    const end=rect.right-rightInset-thumbWidth/2;
    const min=Number(range.min)||0, max=Number(range.max)||100;
    const fraction=max>min?(Number(value)-min)/(max-min):0;
    return {x:start+(end-start)*Math.max(0,Math.min(1,fraction)),y:rect.top+rect.height/2};
  }
  async function dragRange(range,value,signal) {
    if(typeof range==='string')range=$(range);
    if(!range||range.type!=='range')throw Error('Missing demonstration range');
    let rect=range.getBoundingClientRect();
    if(rect.top<$('.masthead').offsetHeight+12||rect.bottom>innerHeight-65||rect.left<8||rect.right>innerWidth-8){
      hideCursor();
      await frameElement(range,signal);
    }
    const min=Number(range.min)||0, max=Number(range.max)||100;
    const step=Math.max(Number(range.step)||1,.001);
    const target=Math.max(min,Math.min(max,Number(value)));
    let current=Number(range.value);
    const first=rangeThumbPoint(range,current);
    const from={...pos}, to={x:first.x-3,y:first.y-2};
    pointer.classList.add('visible');
    pointer.style.transform='translate3d('+from.x+'px,'+from.y+'px,0)';
    await animate(signal,reduced()?0:720,t=>{
      pos.x=from.x+(to.x-from.x)*t;pos.y=from.y+(to.y-from.y)*t;
      pointer.style.transform='translate3d('+pos.x+'px,'+pos.y+'px,0)';
    });
    await animate(signal,reduced()?0:260,()=>{});
    pointer.classList.add('press');
    await animate(signal,reduced()?0:140,()=>{});
    const fromValue=current, toValue=min+Math.round((target-min)/step)*step;
    const fromPoint=rangeThumbPoint(range,fromValue), toPoint=rangeThumbPoint(range,toValue);
    const start={x:fromPoint.x-3,y:fromPoint.y-2};
    const end={x:toPoint.x-3,y:toPoint.y-2};
    const steps=Math.max(1,Math.round(Math.abs(toValue-fromValue)/step));
    const direction=Math.sign(toValue-fromValue);
    let lastInput=fromValue;
    const originalStep=range.step;
    const restoreStep=()=>{range.step=originalStep;};
    range.step='any';
    signal.addEventListener('abort',restoreStep,{once:true});
    try {
      await animate(signal,reduced()?0:Math.min(1250,Math.max(460,steps*180)),t=>{
        pos.x=start.x+(end.x-start.x)*t;pos.y=start.y+(end.y-start.y)*t;
        pointer.style.transform='translate3d('+pos.x+'px,'+pos.y+'px,0)';
        const raw=fromValue+(toValue-fromValue)*t;
        range.value=String(raw);
        while(direction<0?raw<=lastInput-step:direction>0?raw>=lastInput+step:false){
          lastInput+=direction*step;
          setRangeValue(range,lastInput);
        }
      });
    } finally {
      restoreStep();
      signal.removeEventListener('abort',restoreStep);
    }
    if(lastInput!==toValue)setRangeValue(range,toValue);
    range.dispatchEvent(new Event('change',{bubbles:true}));
    current=toValue;
    pointer.classList.remove('press');
    await animate(signal,reduced()?0:260,()=>{});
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
  function showSiteQr() {
    siteQr?.remove();
    siteQr=document.createElement('aside');
    siteQr.className='demo-site-qr';
    siteQr.setAttribute('aria-label','Открыть сайт Татарстан — новые горизонты');
    const heading=document.createElement('strong');
    heading.textContent='Открыть сайт';
    const link=document.createElement('a');
    link.href='https://erin1ss.github.io/tatarstan-new-horizons/?design=modern';
    link.target='_blank';
    link.rel='noopener';
    const image=document.createElement('img');
    image.src='assets/presentation-site-qr.svg';
    image.width=320;
    image.height=320;
    image.alt='QR-код: открыть сайт «Татарстан — новые горизонты»';
    link.append(image);
    siteQr.append(heading,link);
    document.body.append(siteQr);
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
      setRangeValue($('#trip-days'),2);
      const selection=form.querySelector('[name=mustVisit]').closest('fieldset');
      await frameElement(selection,signal);
      await animate(signal,reduced()?0:650,()=>{});
      for(const id of ['kremlin','sviyazhsk']) await click('[name=mustVisit][value="'+id+'"]',signal);
      await aim('[name=mustVisit][value=embankment]',signal);
      await dragRange('#trip-days',1,signal);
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
    } else if(i===6) {
      mapStage(true);
      showSiteQr();
    }
  }
  function updateHud() {
    hud.querySelector('output').textContent=String(index+1).padStart(2,'0')+' / 07';
    hud.querySelector('output').setAttribute('aria-label',names[index]);
    hud.dataset.busy=String(busy);
    hud.querySelector('[data-do=prev]').disabled=busy||index===0;
    hud.querySelector('[data-do=next]').disabled=busy;
  }
  async function go(to, restart=false) {
    if(!session || (busy&&!restart) || to<0) return;
    if(to>=7){exit();return;}
    const preservePlanMap=to>=5 && $('#plan-map-stage').classList.contains('demo-map-stage');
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
        const controls=[...hud.querySelectorAll('button:enabled'),...(siteQr?[siteQr.querySelector('a')]:[])].filter(Boolean);
        const at=controls.indexOf(document.activeElement);
        e.preventDefault();controls[(at+(e.shiftKey?-1:1)+controls.length)%controls.length].focus();return;
      }
      if(e.key===' ' && e.target.closest('.demo-hud button'))return;
      if(e.key===' ' && siteQr?.contains(e.target))return;
      const cmd=({' ':'next',ArrowRight:'next',PageDown:'next',ArrowLeft:'prev',PageUp:'prev',Escape:'exit'})[e.key];
      if(cmd){e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)command(cmd);}
    },{capture:true,signal});
    window.addEventListener('pagehide',exit,{once:true,signal});
    for (const asset of ['presentation-gymnasium.webp','presentation-gymnasium-route.svg','presentation-site-qr.svg']) { const img=new Image(); img.src=new URL(asset,import.meta.url); }
    checkpoints=[capture()];busy=false;hud.focus({preventScroll:true});go(0);
  }
  trigger.addEventListener('click',start);
  return {get signal(){return session ? scene?.signal : null;}};
}
