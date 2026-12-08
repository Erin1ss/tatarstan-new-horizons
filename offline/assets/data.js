(function (root, factory) {
  const data = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  else root.TNH_DATA = data;
})(globalThis, function () {
  const places = {
    kremlin: { id: 'kremlin', name: 'Казанский кремль', shortName: 'Кремль', city: 'Казань', category: 'История', interests: ['history', 'unesco', 'culture', 'architecture'], lat: 55.798, lon: 49.106, image: 'assets/kazan-kremlin.jpg', alt: 'Казанский кремль со стороны Казанки', tag: 'Казанский кремль · объект Всемирного наследия', number: '01', visit: 150, cost: null, source: 'https://whc.unesco.org/en/list/980/', description: 'Белокаменные стены, башни и минареты стоят рядом над Казанкой. Это исторический центр города, где читаются разные эпохи Татарстана.' },
    sloboda: { id: 'sloboda', name: 'Старо-Татарская слобода', shortName: 'Старо-Татарская слобода', city: 'Казань', category: 'Культура', interests: ['history', 'culture', 'architecture'], lat: 55.775, lon: 49.119, image: 'assets/tatar-settlement.jpg', alt: 'Улица Старо-Татарской слободы', tag: 'Казань · исторический район', number: '02', visit: 90, cost: null, source: 'https://go.kzn.ru/places/staro-tatarskaia-sloboda', description: 'Мечеть Аль-Марджани и купеческие дома у озера Кабан рассказывают, как татарская община обустраивала свой квартал.', culture: { label: 'Татарская община · XIX век', text: 'Увидеть эту культуру можно не только в архитектуре: в собрании Нацмузея РТ сохранились калфаки, тюбетейки и мозаичная кожаная обувь.', link: 'https://tatmuseum.ru/kollektsii/', linkLabel: 'Народный костюм в коллекции музея' } },
    embankment: { id: 'embankment', name: 'Берег Казанки', shortName: 'Берег Казанки', city: 'Казань', category: 'Природа', interests: ['nature', 'culture', 'river'], lat: 55.806, lon: 49.116, image: 'assets/volga.jpg', alt: 'Река у Казани', tag: 'Казань · речной ландшафт', number: '03', visit: 45, cost: null, source: 'https://institute.tatar/kazanka', description: 'С воды и с берега открываются разные виды на город. Прогулочные пространства помогают увидеть, как речной ландшафт становится частью повседневной жизни Казани.', culture: { label: 'Казанцы · сегодня', text: 'Современные казанцы не просто смотрят на старый город с другого берега: они гуляют у воды, занимаются спортом и собираются на события. Так набережная становится частью городской культуры.', link: 'https://www.culture.ru/institutes/92882/naberezhnaya-reki-kazanki', linkLabel: 'Как используется набережная' } },
    sviyazhsk: { id: 'sviyazhsk', name: 'Остров-град Свияжск', shortName: 'Свияжск', city: 'Свияжск', category: 'История', interests: ['history', 'unesco', 'culture', 'nature', 'architecture', 'river'], lat: 55.770, lon: 48.653, image: 'assets/sviyazhsk.jpg', alt: 'Остров-град Свияжск на берегу Волги', tag: 'В списке ЮНЕСКО · Успенский ансамбль', number: '04', visit: 90, cost: null, source: 'https://whc.unesco.org/en/list/1525/', description: 'Город-остров стоит у слияния Волги, Свияги и Щуки. Его планировка хранит следы пограничной крепости XVI века.' },
    monastery: { id: 'monastery', name: 'Успенский монастырь', shortName: 'Успенский монастырь', city: 'Свияжск', category: 'Архитектура', interests: ['history', 'unesco', 'culture', 'architecture'], lat: 55.7705, lon: 48.6526, image: 'assets/sviyazhsk.jpg', alt: 'Монастырский ансамбль Свияжска', tag: 'Объект Всемирного наследия', number: '05', visit: 60, cost: null, source: 'https://whc.unesco.org/en/list/1525/', description: 'Успенский собор и монастырь, а не весь остров, входят в список Всемирного наследия ЮНЕСКО. Внутренние пространства могут иметь отдельный режим посещения.', culture: { label: 'Свияжск · XVI век', text: 'Православный монастырь возник вскоре после взятия Казани, на землях бывшего Казанского ханства. Фрески собора помогают увидеть, как в одном месте сошлись разные эпохи и религиозные традиции региона.' } },
    bolgar: { id: 'bolgar', name: 'Болгарский историко-археологический комплекс', shortName: 'Болгар', city: 'Болгар', category: 'Археология', interests: ['history', 'unesco', 'culture', 'architecture', 'archaeology', 'river'], lat: 54.9789, lon: 49.0564, image: 'assets/bolgar.jpg', alt: 'Белая мечеть в Болгаре', tag: 'ЮНЕСКО · отдельная поездка', number: '06', visit: 180, cost: null, source: 'https://whc.unesco.org/en/list/981/', description: 'Средневековый город на берегу Волги рассказывает о культуре волжских булгар, Золотой Орде и принятии ислама в 922 году.' },
    raifa: { id: 'raifa', name: 'Раифский Богородицкий монастырь', shortName: 'Раифа', city: 'Зеленодольский район', category: 'Архитектура и природа', interests: ['history', 'culture', 'nature', 'architecture', 'river'], lat: 55.903, lon: 48.729, image: 'assets/forest.jpg', alt: 'Раифский Богородицкий монастырь', tag: 'Западнее Казани', number: '07', visit: 120, cost: null, source: 'https://raifa.ru/', description: 'Монастырский ансамбль расположен у лесного озера. Перед посещением сверьте правила территории и расписание.' }
  };

  const itinerary = {
    1: {
      label: 'День 1 · Казань', distance: 'пешком · около 7,6 км',
      stops: [
        { time: '09:30', end: '12:00', placeId: 'kremlin', kind: 'place', note: 'Начните с исторического центра и вида на Казанку.' },
        { time: '12:00', end: '12:40', placeId: 'transfer-kazan', kind: 'pause', note: 'Обед и переезд в южную часть центра.' },
        { time: '12:40', end: '15:00', placeId: 'sloboda', kind: 'place', note: 'Пройдите кварталом и берегом озера Кабан.' },
        { time: '16:00', end: '17:00', placeId: 'embankment', kind: 'place', note: 'Завершите день у воды.' }
      ]
    },
    2: {
      label: 'День 2 · Свияжск', distance: 'дорога · около 130 км туда и обратно',
      stops: [
        { time: '09:00', end: '10:15', placeId: 'transfer-sviyazhsk', kind: 'transfer', note: 'Около 65 км в одну сторону; время зависит от транспорта и условий.' },
        { time: '10:15', end: '11:30', placeId: 'sviyazhsk', kind: 'place', note: 'Войдите в островной город со стороны старой площади.' },
        { time: '11:30', end: '13:00', placeId: 'monastery', kind: 'place', note: 'Осмотрите ансамбль и уточните правила посещения интерьеров.' },
        { time: '13:00', end: '15:00', placeId: 'free-time-sviyazhsk', kind: 'pause', title: 'Обед, музеи и прогулка', note: 'Оставьте время на обед, музеи и прогулку у воды.' },
        { time: '15:00', end: '16:15', placeId: 'transfer-return', kind: 'transfer', note: 'Возвращение в Казань. Сверьте расписание транспорта.' }
      ]
    }
  };

  return {
    places,
    itinerary,
    route: { title: 'Две стороны одной Волги', days: 2, distanceToSviyazhskKm: 63, routeIds: ['kremlin', 'sloboda', 'embankment', 'sviyazhsk', 'monastery'], checkedOn: '01.12.2026' },
    sources: [
      { title: 'Казанский кремль · UNESCO', url: 'https://whc.unesco.org/en/list/980/' },
      { title: 'Успенский собор и монастырь в Свияжске · ЮНЕСКО', url: 'https://whc.unesco.org/en/list/1525/' },
      { title: 'Болгар · UNESCO', url: 'https://whc.unesco.org/en/list/981/' },
      { title: 'Музей-заповедник «Остров-град Свияжск»', url: 'https://ostrovgrad.ru/' },
      { title: 'Официальный туристический портал Казани', url: 'https://kazan.travel/' }
    ]
  };
});
