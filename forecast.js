(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const catalog = new URL('forecasts/gold/index.json', document.baseURI);
  const assetUrl = (date, file) => new URL(`${date}/${file}`, catalog);
  const price = new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dateLabel = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'full', timeZone: 'Asia/Tokyo' });
  const timeOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Tokyo' };
  const shortClock = new Intl.DateTimeFormat('ja-JP', timeOptions);
  const clock = new Intl.DateTimeFormat('ja-JP', { ...timeOptions, second: '2-digit' });
  const timeLabel = value => clock.format(new Date(value));

  function element(tag, value, className) {
    const node = document.createElement(tag);
    if (value != null) node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  async function fetchJson(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('予想の取得に失敗しました。');
    return response.json();
  }

  function addDetails(list, items) {
    for (const item of items) {
      const detail = element('dd', item.text);
      if (item.sources?.length) {
        const sources = element('span', null, 'source-links');
        for (const source of item.sources) {
          const url = new URL(source.url);
          if (url.protocol !== 'https:') continue;
          const link = element('a', source.label);
          link.href = url.href;
          link.target = '_blank';
          link.rel = 'noopener';
          sources.append(link);
        }
        detail.append(sources);
      }
      list.append(element('dt', item.label), detail);
    }
  }

  function render(data) {
    const date = dateLabel.format(new Date(data.window.start));
    const start = shortClock.format(new Date(data.window.start));
    const end = shortClock.format(new Date(data.window.end));
    $('forecastSession').textContent = `${date} ・ ${start}–${end} JST`;
    $('forecastThesis').textContent = data.title;
    $('forecastSummary').textContent = data.summary;
    for (const [label, value] of [
      ['XMTrading GOLD', `Bid ${price.format(data.quote.bid)} / Ask ${price.format(data.quote.ask)}`],
      ['気配時刻', `${timeLabel(data.quote.at)} JST`],
      ['予想固定（ローカル）', `${timeLabel(data.publishedAt)} JST`],
    ]) {
      const cell = element('div');
      cell.append(element('dt', label), element('dd', value));
      $('forecastMeta').append(cell);
    }

    if (data.publicationNote) {
      $('forecastPublication').textContent = data.publicationNote;
      $('forecastPublication').hidden = false;
    }

    const imageUrl = assetUrl(data.date, 'chart.png');
    const image = $('forecastImage');
    image.width = data.chart.width;
    image.height = data.chart.height;
    image.alt = data.chart.alt;
    image.src = imageUrl;
    $('forecastImageLink').href = imageUrl;
    $('forecastDownload').href = imageUrl;
    $('forecastDownload').download = `GOLD-${data.date}-asia.png`;
    $('forecastCaption').textContent = data.chart.caption;
    $('forecastRecord').href = assetUrl(data.date, 'forecast.json');
    $('forecastRecord').download = `GOLD-${data.date}-asia.json`;

    for (const scenario of data.scenarios) {
      const card = element('article', null, `scenario-card scenario-${scenario.id}`);
      card.append(element('h3', `${scenario.id}  ${scenario.label}`));
      const details = element('dl');
      addDetails(details, scenario.details);
      card.append(details);
      $('forecastScenarios').append(card);
    }
    addDetails($('forecastLevels'), data.zones);
    addDetails($('forecastTechnicals'), data.technicals);
    addDetails($('forecastMacro'), data.macro);
    $('forecastReviewDate').textContent = `検証日 ${dateLabel.format(new Date(data.window.reviewDate))} ・ XMTrading GOLD Bid`;
    for (const rule of data.review.rules) $('forecastRules').append(element('li', rule));
    document.title = `${data.date} GOLD アジア時間の予想 | Multi-Analyzer`;
    $('forecastContent').hidden = false;
    $('forecastStatus').hidden = true;
  }

  async function init() {
    const { dates } = await fetchJson(catalog);
    const requested = new URLSearchParams(location.search).get('date');
    const selected = requested ?? dates[0];
    if (!selected || !dates.includes(selected) || !/^\d{4}-\d{2}-\d{2}$/.test(selected)) {
      $('forecastStatus').textContent = selected ? `${selected} の予想はありません。` : '掲載済みの予想はありません。';
      return;
    }
    const select = $('forecastDate');
    for (const date of dates) select.add(new Option(date, date, false, date === selected));
    $('forecastArchive').hidden = dates.length < 2;
    select.addEventListener('change', () => {
      const url = new URL(location.href);
      url.searchParams.set('date', select.value);
      location.assign(url);
    });
    const data = await fetchJson(assetUrl(selected, 'forecast.json'));
    if (data.version !== 1 || data.date !== selected) throw new Error('予想データの日付または形式が一致しません。');
    render(data);
  }

  init().catch(error => {
    $('forecastStatus').textContent = error.message;
  });
})();
