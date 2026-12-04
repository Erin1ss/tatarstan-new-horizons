// A local, credited mini-exhibition tied to the Sloboda itinerary stop.
const exhibits = [
  { title: 'Костюм горожанки', image: 'culture-costume.jpg',
    alt: 'Казанский татарский женский костюм с калфаком, рубахой, нагрудником и камзолом',
    detail: 'Калфак, рубаха, нагрудник и камзол. Так выглядел один из вариантов городской одежды казанской татарки XIX века.',
    source: 'Tatar_costume_Kazan_townswoman_(2022-08-02)_01.jpg', author: 'Вячеслав Кириллин', cc: 'by-sa/4.0/' },
  { title: 'Казань, 1870', image: 'culture-kazan-1870.jpg',
    alt: 'Казанские татары на архивной фотографии Германа Лёкке',
    detail: 'На фотографии из издания «Казанская губерния» видны несколько вариантов одежды казанских татар XIX века.',
    source: 'Tatars_of_Kazan.jpg', author: 'Герман Лёкке', cc: 'publicdomain/mark/1.0/' },
  { title: 'Тюбетейка', image: 'culture-cap.jpg', alt: 'Вышитая татарская тюбетейка начала XX века',
    detail: 'Традиционный мужской головной убор. Этот музейный образец относится к началу XX века.',
    source: 'Тюбетейка_-_мужской_головной_убор_-_татары_-_нач_20_в.jpg', author: 'Александр Сигачёв', cc: 'publicdomain/zero/1.0/' },
  { title: 'Ичиги', image: 'culture-boots.jpg', alt: 'Татарские кожаные сапоги из музея «Казан арты»',
    detail: 'Мягкие кожаные сапоги. В татарской обуви цветные кусочки кожи сшивали в орнамент: это кожаная мозаика.',
    source: 'Tatar_leather_boots_(2024-06-07).jpg', author: 'Вячеслав Кириллин', cc: 'by-sa/4.0/' }
];
export function installCostumeStop(stage, onSelect) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'costume-map-pin';
  button.setAttribute('aria-controls', 'costume-map-card');
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = '<span>Татарский костюм</span><svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="m4 6 4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const card = document.createElement('section');
  card.id = 'costume-map-card'; card.className = 'costume-map-card'; card.hidden = true;
  card.setAttribute('aria-labelledby', 'costume-map-title');
  card.innerHTML = '<header><div><p>КАЗАНЬ · СТАРО-ТАТАРСКАЯ СЛОБОДА</p><h3 id="costume-map-title">Татарский костюм</h3></div><button class="costume-map-close" type="button" aria-label="Закрыть карточку костюма">×</button></header><div class="costume-map-body"><a class="costume-map-picture" target="_blank" rel="noopener noreferrer"><img></a><div class="costume-map-copy"><div class="costume-map-info" aria-live="polite"><strong></strong><p></p></div><small class="costume-map-credit"><a target="_blank" rel="noopener noreferrer"></a> · <a target="_blank" rel="noopener noreferrer"></a></small></div></div><div class="costume-map-tabs" role="group" aria-label="Экспонаты"></div>';
  const picture=card.querySelector('.costume-map-picture'), img=picture.querySelector('img');
  const label=card.querySelector('.costume-map-info strong'), detail=card.querySelector('.costume-map-info p');
  const [credit,license]=card.querySelectorAll('.costume-map-credit a');
  const tabGroup=card.querySelector('.costume-map-tabs');
  const close=card.querySelector('.costume-map-close');
  let selected='', current=0, focus=false;
  const tabs=exhibits.map(({title},i)=>{
    const tab=document.createElement('button');tab.type='button';tab.textContent=title;
    tab.addEventListener('click',()=>show(i));tabGroup.append(tab);return tab;
  });
  function show(i) {
    current=i;
    const item=exhibits[i];
    const original='https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(item.source);
    img.alt=item.alt;
    img.src='assets/'+item.image;
    picture.href=original;picture.setAttribute('aria-label',item.title+': открыть оригинал фотографии');
    label.textContent=item.title;detail.textContent=item.detail;
    credit.href=original;credit.textContent=item.author;
    license.href='https://creativecommons.org/'+(item.cc.startsWith('publicdomain/')?item.cc:'licenses/'+item.cc);
    license.textContent=item.cc.includes('/mark/')?'Общественное достояние':item.cc.includes('/zero/')?'CC0':'CC BY-SA 4.0';
    tabs.forEach((tab,index)=>tab.setAttribute('aria-pressed',String(index===current)));
  }
  function toggle(open) {
    if(open&&card.hidden)show(0);
    card.hidden=!open;button.setAttribute('aria-expanded',String(open));
  }
  button.addEventListener('click',()=>{
    if(!card.hidden&&!focus){toggle(false);return;}
    if(selected!=='sloboda')onSelect();
    toggle(true);
    if(!focus)close.focus({preventScroll:true});
  });
  close.addEventListener('click',()=>{toggle(false);button.focus({preventScroll:true});});
  card.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!focus){event.stopPropagation();toggle(false);button.focus({preventScroll:true});}
    if(event.target.parentElement===tabGroup&&['ArrowLeft','ArrowRight'].includes(event.key)){
      event.preventDefault();event.stopPropagation();
      show((current+exhibits.length+(event.key==='ArrowRight'?1:-1))%exhibits.length);tabs[current].focus();
    }
  });
  const exhibit = document.createElement('div');
  exhibit.className = 'costume-map-exhibit';
  exhibit.append(button,card);
  stage.append(exhibit);
  return {
    attach(overlay) {
      const header = overlay?.querySelector('.map-cinema-ui__head');
      if (!header) return;
      overlay.classList.add('map-cinema-ui--exhibit');
      header.after(exhibit);
    },
    select(id,day){selected=id;button.hidden=day!==1;toggle(id==='sloboda');},
    presentation(enabled){
      if(focus===enabled)return;
      focus=enabled;stage.classList.toggle('costume-map-stage--focus',enabled);
      close.hidden=enabled;
      toggle(enabled || selected==='sloboda');
    }
  };
}
