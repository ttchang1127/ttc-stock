(() => {
  'use strict';
  const PERIODS = [['1d', '1 日'], ['1w', '1 週'], ['1m', '1 個月'], ['3m', '3 個月'], ['6m', '6 個月']];
  const SCALE = { '1d': 4, '1w': 8, '1m': 15, '3m': 30, '6m': 50 };
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const pct = value => value == null ? '—' : `${value > 0 ? '+' : ''}${Number(value).toFixed(2)}%`;
  const pp = value => value == null ? '—' : `${value > 0 ? '+' : ''}${Number(value).toFixed(2)} pp`;
  const capText = value => value >= 1e12 ? `$${(value / 1e12).toFixed(2)} 兆` : `$${(value / 1e8).toFixed(0)} 億`;
  const $ = id => document.getElementById(id);
  let data = null;
  let period = '1m';
  let mode = 'absolute';
  let benchmark = 'SPY';
  let selected = null;
  let evidence = null;
  let evidenceError = false;
  let secReview = null;
  let secReviewError = false;
  let research = null;
  let researchError = false;

  function benchmarkReturn(key = period) {
    const row = data?.benchmarks?.items?.[benchmark];
    return row?.as_of === data?.as_of ? row.returns?.[key] ?? null : null;
  }
  function displayedReturn(stock, key = period) {
    const raw = stock.returns[key];
    if (raw == null || mode === 'relative' && benchmarkReturn(key) == null) return null;
    return mode === 'relative' ? raw - benchmarkReturn(key) : raw;
  }
  function displayedText(value) { return mode === 'relative' ? pp(value) : pct(value); }

  function color(value) {
    if (value == null) return '#343d50';
    const level = Math.max(-1, Math.min(1, value / SCALE[period]));
    if (Math.abs(level) < .055) return '#475569';
    if (level > 0) return level > .58 ? '#198873' : level > .25 ? '#287a74' : '#396e72';
    return level < -.58 ? '#ad5f70' : level < -.25 ? '#936171' : '#78616c';
  }

  function worst(row, side) {
    const area = row.reduce((total, item) => total + item.area, 0);
    const max = Math.max(...row.map(item => item.area));
    const min = Math.min(...row.map(item => item.area));
    return Math.max(side * side * max / area ** 2, area ** 2 / (side * side * min));
  }
  function squarify(items, x, y, w, h) {
    if (!items.length || w <= 0 || h <= 0) return [];
    const total = items.reduce((sum, item) => sum + item.value, 0);
    if (!total) return [];
    const queue = items.map(item => ({...item, area: item.value * w * h / total}));
    const rects = [];
    while (queue.length) {
      const side = Math.min(w, h);
      if (side < .001) break;
      const row = [queue.shift()];
      while (queue.length && worst([...row, queue[0]], side) <= worst(row, side)) row.push(queue.shift());
      const rowArea = row.reduce((sum, item) => sum + item.area, 0);
      if (w >= h) {
        const strip = rowArea / h;
        let offset = y;
        row.forEach(item => { const height = item.area / strip; rects.push({...item, x, y:offset, w:strip, h:height}); offset += height; });
        x += strip; w -= strip;
      } else {
        const strip = rowArea / w;
        let offset = x;
        row.forEach(item => { const width = item.area / strip; rects.push({...item, x:offset, y, w:width, h:strip}); offset += width; });
        y += strip; h -= strip;
      }
    }
    return rects;
  }

  function currentStocks() {
    const focus = currentFocus();
    const adjacent = $('techAdjacent').checked;
    const search = $('techSearch').value.trim().toLowerCase();
    return data.stocks.filter(stock =>
      (adjacent || !stock.is_adjacent || focus === 'family:adjacent' || focus === `group:${stock.group_id}`) &&
      (focus === 'all' || (focus.startsWith('family:') && stock.family_id === focus.slice(7)) ||
        (focus.startsWith('group:') && stock.group_id === focus.slice(6))) &&
      (!search || `${stock.ticker} ${stock.name} ${stock.group} ${stock.tags.join(' ')}`.toLowerCase().includes(search)));
  }
  function currentFocus() {
    return $('techGroup').value || $('techFocus').value;
  }
  function populateGroups(selectedGroup = '') {
    const family = $('techFocus').value;
    const familyId = family.startsWith('family:') ? family.slice(7) : null;
    const groups = familyId ? [...new Map(data.stocks.filter(stock => stock.family_id === familyId)
      .map(stock => [stock.group_id, stock.group])).entries()] : [];
    $('techGroup').innerHTML = `<option value="">${familyId ? '全部子產業' : '先選大類'}</option>` +
      groups.map(([id, name]) => `<option value="group:${escapeHtml(id)}">${escapeHtml(name)}</option>`).join('');
    $('techGroup').disabled = !familyId;
    $('techGroup').value = groups.some(([id]) => selectedGroup === `group:${id}`) ? selectedGroup : '';
  }
  function size(members) {
    return $('techEqual').checked ? members.length : members.reduce((sum, row) => sum + row.market_cap_usd, 0);
  }
  function bucket(stocks, key) {
    const grouped = new Map();
    stocks.forEach(stock => {
      const id = stock[key + '_id'];
      if (!grouped.has(id)) grouped.set(id, {id, label:stock[key], members:[]});
      grouped.get(id).members.push(stock);
    });
    return [...grouped.values()].sort((a,b) => size(b.members) - size(a.members));
  }
  function leaf(stock, rect) {
    const value = displayedReturn(stock);
    const style = `left:${rect.x}px;top:${rect.y}px;width:${rect.w}px;height:${rect.h}px;background:${color(value)}`;
    const label = rect.w > 37 && rect.h > 21 ? `<strong>${escapeHtml(stock.ticker)}</strong>` : '';
    const change = rect.w > 54 && rect.h > 48 ? `<small>${displayedText(value)}</small>` : '';
    const comparison = mode === 'relative' ?
      `本身 ${pct(stock.returns[period])}｜${benchmark} ${pct(benchmarkReturn())}｜超額 ${pp(value)}` : pct(value);
    const title = `${stock.ticker}｜${stock.group}｜市值 ${capText(stock.market_cap_usd)}｜${comparison}`;
    return `<button type="button" class="tech-tile${selected === stock.ticker ? ' selected' : ''}" data-ticker="${escapeHtml(stock.ticker)}" ` +
      `style="${style}" aria-label="${escapeHtml(title)}" title="${escapeHtml(title)}">${label}${change}</button>`;
  }
  function groupHtml(group, rect, zoomed = false) {
    if (rect.w < 2 || rect.h < 2) return '';
    const header = !zoomed && rect.w > 75 && rect.h > 48 ? 24 : 0;
    const head = header ? `<button type="button" class="tech-group-title" data-focus="group:${escapeHtml(group.id)}" title="放大 ${escapeHtml(group.label)}">${escapeHtml(group.label)} <small>${group.members.length}</small></button>` : '';
    const inner = squarify(group.members.map(stock => ({value:$('techEqual').checked ? 1 : stock.market_cap_usd, stock})),
                            3, header + 2, Math.max(0, rect.w - 6), Math.max(0, rect.h - header - 5));
    return `<div class="tech-group" style="left:${rect.x}px;top:${rect.y}px;width:${rect.w}px;height:${rect.h}px" title="${escapeHtml(group.label)}">` +
      head + inner.map(tile => leaf(tile.stock, tile)).join('') + '</div>';
  }
  function familyHtml(family, rect) {
    if (rect.w < 2 || rect.h < 2) return '';
    const header = rect.w > 90 && rect.h > 52 ? 28 : 0;
    const head = header ? `<button type="button" class="tech-family-title" data-focus="family:${escapeHtml(family.id)}" title="放大 ${escapeHtml(family.label)}">${escapeHtml(family.label)} <small>${family.members.length}</small></button>` : '';
    const groups = bucket(family.members, 'group');
    const inner = squarify(groups.map(group => ({value:size(group.members), group})), 3, header + 2,
                            Math.max(0, rect.w - 6), Math.max(0, rect.h - header - 5));
    return `<div class="tech-family" style="left:${rect.x}px;top:${rect.y}px;width:${rect.w}px;height:${rect.h}px">` +
      head + inner.map(tile => groupHtml(tile.group, tile)).join('') + '</div>';
  }
  function stat(members) {
    const priced = members.filter(row => displayedReturn(row) != null);
    const count = priced.length;
    const cap = priced.reduce((total, row) => total + row.market_cap_usd, 0);
    const ma = members.filter(row => row.above_ma50 != null);
    return {count:members.length, priced:count,
      up:count ? 100 * priced.filter(row => displayedReturn(row) > 0).length / count : null,
      equal:count ? priced.reduce((total, row) => total + displayedReturn(row), 0) / count : null,
      cap:cap ? priced.reduce((total, row) => total + displayedReturn(row) * row.market_cap_usd, 0) / cap : null,
      ma:ma.length ? 100 * ma.filter(row => row.above_ma50).length / ma.length : null};
  }
  function renderBreadth(stocks) {
    const label = PERIODS.find(([id]) => id === period)[1];
    $('techBreadthUp').textContent = mode === 'relative' ? `${label}跑贏 ${benchmark}` : `${label}上漲`;
    $('techBreadthEqual').textContent = mode === 'relative' ? '等權超額' : '等權報酬';
    $('techBreadthCap').textContent = mode === 'relative' ? '市值加權超額' : '市值加權報酬';
    $('techBreadthDesc').textContent = mode === 'relative' ?
      `依目前畫面範圍計算相對 ${benchmark} 的本期超額報酬（百分點）；站上 50 日均線仍是個股絕對價格指標。基準與個股收盤日須相同。` :
      `依目前畫面範圍與所選期間，觀察上漲家數、等權和市值加權報酬；差距有助辨認是否只有少數巨頭拉動。`;
    const focus = currentFocus();
    const rows = focus.startsWith('group:') ? bucket(stocks, 'group') :
      focus.startsWith('family:') ? bucket(stocks, 'group') : bucket(stocks, 'family');
    $('techBreadth').innerHTML = rows.map(row => {
      const s = stat(row.members);
      const next = focus === 'all' ? `family:${row.id}` : `group:${row.id}`;
      return `<tr><td><button type="button" class="tech-table-link" data-focus="${escapeHtml(next)}">${escapeHtml(row.label)}</button></td>` +
        `<td>${s.count}／${s.priced}</td><td>${s.up == null ? '—' : s.up.toFixed(0) + '%'}</td>` +
        `<td>${displayedText(s.equal)}</td><td>${displayedText(s.cap)}</td><td>${s.ma == null ? '—' : s.ma.toFixed(0) + '%'}</td></tr>`;
    }).join('') || '<tr><td colspan="6">此範圍暫無符合條件的公司。</td></tr>';
  }
  function renderDetails() {
    const stock = data.stocks.find(row => row.ticker === selected);
    if (!stock) return;
    $('techDetail').innerHTML = `<div class="tech-detail-title"><strong>${escapeHtml(stock.ticker)} ${escapeHtml(stock.name)}</strong>` +
      `<span>${capText(stock.market_cap_usd)}${stock.below_threshold ? ' · 觀察名單門檻例外' : ''}</span></div>` +
      `<p>${escapeHtml(stock.family)} ／ ${escapeHtml(stock.group)}。${escapeHtml(stock.reason)}</p>` +
      `<p>題材：${stock.tags.length ? stock.tags.map(escapeHtml).join('、') : '—'}　來源：${stock.sources.map(escapeHtml).join('、')}</p>` +
      `<div class="detail-returns">${PERIODS.map(([id, label]) => `<span>${label} <strong>${pct(stock.returns[id])}</strong>` +
        (mode === 'relative' ? `<small>較 ${benchmark}：${pp(displayedReturn(stock, id))}</small>` : '') + '</span>').join('')}</div>` +
      `<p class="panel-desc">報價日 ${escapeHtml(stock.quote_as_of || '無')}；歷史收盤價未調整股息或拆股。` +
      `<a href="https://www.nasdaq.com/market-activity/stocks/${encodeURIComponent(stock.ticker.toLowerCase())}" target="_blank" rel="noopener noreferrer">Nasdaq 公司報價 ↗</a></p>` +
      secReviewHtml(stock.ticker) + evidenceHtml(stock.ticker);
  }
  function secSourceHtml(source) {
    if (!source) return '';
    const period = source.report_period ? ` · 報告期 ${escapeHtml(source.report_period)}` : '';
    return `<a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.form)} ${escapeHtml(source.accession)} ↗</a>` +
      `<span>申報 ${escapeHtml(source.filing_date)}${period}</span>`;
  }
  function secReviewHtml(ticker) {
    if (secReviewError) return '<p class="panel-desc">SEC 證據狀態暫時無法載入；不能據此判定公司缺少申報。</p>';
    if (!secReview) return '<p class="panel-desc">正在載入 SEC 證據狀態…</p>';
    const row = secReview.companies?.[ticker];
    if (!row) return '<p class="panel-desc">此公司不在本次 SEC 快取範圍；不能據此判定缺報。</p>';
    const review = row.representative_review;
    const revenue = review?.revenue;
    return `<section class="tech-sec-review" aria-label="${escapeHtml(ticker)} SEC 證據狀態">` +
      `<h3>SEC 證據狀態</h3>` +
      `<p class="panel-desc">查核日 ${escapeHtml(secReview.reviewed_at)} · 已快取 ${row.cached_filings} 份申報；整份申報內容仍標未逐份審閱。</p>` +
      (review ? `<div class="tech-sec-item"><strong>季／中期總收入：${revenue.status === 'checked' ? '代表性主張已核對' : 'SEC 季度來源缺口'}</strong>` +
        (revenue.status === 'checked' ? `<p>${escapeHtml(revenue.claim)}</p><div class="tech-sec-source">${secSourceHtml(revenue.source)}</div>` :
          '<p>未以年報數字或其他來源代替季度收入。</p>') + '</div>' +
        `<div class="tech-sec-item"><strong>年報業務位置：代表性主張已核對</strong>` +
        `<p>僅確認年報所述業務範圍，不代表題材營收已量化。</p><div class="tech-sec-source">${secSourceHtml(review.annual_business.source)}</div></div>` :
        '<p>尚未列入本輪 113 家代表性主張檢核；快取申報不等於已完成內容審查。</p>') +
      (row.coverage_exception ? `<p class="tech-sec-exception">來源例外：${escapeHtml(row.coverage_exception)}</p>` : '') +
      '<p class="panel-desc">此處不是 AI 專屬營收、整份申報結論或投資評級；更多題材證據請看下方獨立人工卡片。</p></section>';
  }
  function renderSecSummary() {
    if (secReviewError) { $('techSecSummary').textContent = 'SEC 審查狀態暫時無法載入。'; return; }
    if (!secReview) return;
    const s = secReview.scope;
    $('techSecSummary').innerHTML = `<span>原件快取 <strong>${s.companies_cached}</strong> 家／<strong>${s.filings_cached}</strong> 份申報</span>` +
      `<span>代表性檢核 <strong>${s.representative_companies}</strong> 家／<strong>${s.representative_claims}</strong> 項主張</span>` +
      `<span>逐份內容審閱 <strong>${s.whole_filings_reviewed}</strong> 份</span>` +
      `<p>代表性檢核只核對單項總營收與年報業務描述；未檢核的項目不等於零，且不隨每日股價自動更新。查核日 ${escapeHtml(secReview.reviewed_at)}。</p>`;
  }
  function evidenceHtml(ticker) {
    if (evidenceError) return '<p class="panel-desc">題材證據卡暫時無法載入；股價地圖不受影響。</p>';
    if (!evidence) return '<p class="panel-desc">正在載入題材證據卡…</p>';
    const card = evidence.cards?.[ticker];
    if (!card) return '<p class="panel-desc">這家公司尚無人工查核的題材證據卡；不代表證據為 D 級。</p>';
    const stages = [['需求', 'demand'], ['訂單', 'order'], ['營收', 'revenue'], ['利潤', 'profit']];
    const sources = (card.sources || []).filter(source => /^https:\/\//.test(source.url));
    return `<section class="tech-evidence" aria-label="${escapeHtml(ticker)} 題材證據卡">` +
      `<h3>題材證據卡 <span class="evidence-grade">${escapeHtml(card.grade)} 級</span></h3>` +
      `<p class="panel-desc">人工研究範例 · 查核日 ${escapeHtml(card.reviewed_at || evidence.reviewed_at)} · A–D 是證據成熟度，不是買入評級；不隨每日報價自動更新。</p>` +
      `<p><strong>題材／位置：</strong>${escapeHtml(card.theme)} ／ ${escapeHtml(card.position)}</p>` +
      `<div class="evidence-path">${stages.map(([label, key]) => `<div><strong>${label}</strong><span>${escapeHtml(card.pathway?.[key] || '未量化')}</span></div>`).join('')}</div>` +
      `<p><strong>已確認範圍：</strong>${escapeHtml(card.evidence_scope)}</p>` +
      `<p><strong>研究推論：</strong>${escapeHtml(card.research_inference)}</p>` +
      `<p><strong>限制／反面資訊：</strong>${escapeHtml(card.counterevidence)}</p>` +
      `<p><strong>下次驗證：</strong>${escapeHtml(card.next_check)}</p>` +
      `<div class="evidence-sources"><strong>官方來源</strong>${sources.map(source =>
        `<a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.label)} ↗</a>` +
        `<span>發布 ${escapeHtml(source.published_at)} · ${escapeHtml(source.period)}</span>`).join('')}` +
      `<a href="${escapeHtml(evidence.kb_index_url)}#${encodeURIComponent(ticker.toLowerCase())}" target="_blank" rel="noopener noreferrer">Sec_kb 來源索引（本機原文／SHA-256）↗</a></div></section>`;
  }
  function renderResearch() {
    const target = $('techResearch');
    if (researchError) { target.textContent = '研究觀察暫時無法載入；地圖與證據卡不受影響。'; return; }
    if (!research) return;
    const context = research.group_context;
    const stale = data.as_of !== research.price_as_of;
    const officialSources = row => (row.official_sources || [])
      .filter(source => /^https:\/\//.test(source.url))
      .map(source => `<a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.label)}（${escapeHtml(source.published_at)}）↗</a>`)
      .join(' · ');
    const labels = [
      ['leader', '價格領先觀察', '價格先走強，仍須檢查題材收入、估值與追高風險。'],
      ['follow_on', '待驗證接棒觀察', '直接受益證據加下一個可驗證事件；落後不代表必然補漲。'],
      ['laggard', '單純落後', '只有產業標籤或欠缺直接證據者，不列為接棒候選。']
    ];
    target.innerHTML = `<p class="panel-desc">人工查核 ${escapeHtml(research.reviewed_at)}；固定以 ${escapeHtml(research.price_as_of)} 收盤觀察，` +
      `目前地圖報價日 ${escapeHtml(data.as_of)}。${stale ? '此名單已非最新行情，須重新覆核後才能更新分類。' : '此處不是每日自動排名。'}` +
      ` 原始價格未調整股息或拆股，未驗證預測力。</p>` +
      `<p class="research-context"><strong>${escapeHtml(context.name)}</strong>：近月 ${context.one_month_up_count}／${context.ticker_count} 家上漲；` +
      `等權 ${pct(context.one_month_equal_pct)}、市值加權 ${pct(context.one_month_cap_weighted_pct)}、VGT ${pct(context.vgt_one_month_pct)}。` +
      `${escapeHtml(context.note)}</p>` +
      `<div class="research-lists">${labels.map(([key, title, intro]) => `<section class="research-list"><h3>${title}</h3><p>${intro}</p>` +
        (research.lists[key].length ? research.lists[key].map(row => `<article class="research-row"><button type="button" data-research-ticker="${escapeHtml(row.ticker)}">${escapeHtml(row.ticker)} 查看公司與證據 ↗</button>` +
          `<p>近月 ${pct(row.one_month_return_pct)}；較 VGT ${pp(row.one_month_vs_vgt_pp)}。題材證據：${escapeHtml(row.evidence)}</p>` +
          `<p><strong>分類理由：</strong>${escapeHtml(row.decision || '—')}</p>` +
          `<p><strong>基本面：</strong>${escapeHtml(row.fundamentals)}</p><p><strong>估值：</strong>${escapeHtml(row.valuation)}</p>` +
          `<p><strong>風險：</strong>${escapeHtml(row.risk)}</p><p><strong>下次驗證：</strong>${escapeHtml(row.next_check)}</p>` +
          `<p><strong>官方來源：</strong>${officialSources(row)}</p></article>`).join('') :
          '<p class="panel-desc">目前沒有完成逐一查核的列名案例；不表示其他公司已被判定為安全或有證據。</p>') +
        '</section>').join('')}</div>` +
      `<p class="panel-desc">未分類：${research.lists.unclassified.map(row => `${escapeHtml(row.ticker)} — ${escapeHtml(row.reason)}（${officialSources(row)}）`).join('；') || '無'}。` +
      `<a href="https://github.com/ttchang1127/ttc-stock/blob/main/${escapeHtml(research.price_source)}" target="_blank" rel="noopener noreferrer">當日歷史快照 ↗</a> · ` +
      `<a href="${escapeHtml(research.benchmark_source)}" target="_blank" rel="noopener noreferrer">基準資料快照 ↗</a></p>`;
  }
  function render() {
    if (!data) return;
    $('techFocus').options[0].textContent = $('techAdjacent').checked ? '全部科技（含相鄰）' : '全部核心科技';
    $('techBenchmark').disabled = mode !== 'relative';
    const reference = benchmarkReturn();
    $('techModeNote').textContent = mode === 'relative' ?
      (reference == null ? `${benchmark} 與地圖 ${data.as_of} 的本期同日報酬不足；相對比較暫無資料，請切回絕對漲跌。` :
        `相對 ${benchmark}：${benchmark} 本期 ${pct(reference)}；地圖顏色是個股減基準的百分點差，跑贏不等於股價上漲。`) :
      '目前顯示個股絕對漲跌；顏色與下方廣度表皆依所選期間更新。';
    $('techLegendDown').textContent = mode === 'relative' ? '跑輸' : '下跌';
    $('techLegendFlat').textContent = '無資料／持平';
    $('techLegendUp').textContent = mode === 'relative' ? '跑贏' : '上漲';
    const stocks = currentStocks();
    const focus = currentFocus();
    const map = $('techMap');
    const width = Math.floor(map.clientWidth), height = map.clientHeight;
    let html = '';
    if (focus.startsWith('group:')) {
      html = squarify(stocks.map(stock => ({value:$('techEqual').checked ? 1 : stock.market_cap_usd, stock})), 1, 1, width - 2, height - 2)
        .map(tile => leaf(tile.stock, tile)).join('');
    } else if (focus.startsWith('family:')) {
      html = squarify(bucket(stocks, 'group').map(group => ({value:size(group.members), group})), 1, 1, width - 2, height - 2)
        .map(tile => groupHtml(tile.group, tile, false)).join('');
    } else {
      html = squarify(bucket(stocks, 'family').map(family => ({value:size(family.members), family})), 1, 1, width - 2, height - 2)
        .map(tile => familyHtml(tile.family, tile)).join('');
    }
    map.innerHTML = html || '<p class="tech-empty">此範圍沒有符合條件的公司。</p>';
    $('techMapNote').textContent = `${stocks.length} 家公司，${stocks.filter(s => displayedReturn(s) != null).length} 家有本期${mode === 'relative' ? '同日可比資料' : '報價'}；` +
      ($('techEqual').checked ? '每家公司等大' : '方塊面積按公司市值') + `。價格截至 ${data.as_of}。`;
    const familyLabel = $('techFocus').selectedOptions[0].textContent;
    $('techPath').textContent = $('techGroup').value ?
      `${familyLabel} ／ ${$('techGroup').selectedOptions[0].textContent}` : familyLabel;
    renderBreadth(stocks);
    renderDetails();
  }
  function focusTo(value) {
    if (value.startsWith('group:')) {
      const stock = data.stocks.find(row => row.group_id === value.slice(6));
      if (!stock) return;
      $('techFocus').value = `family:${stock.family_id}`;
      populateGroups(value);
      if (stock.is_adjacent) $('techAdjacent').checked = true;
    } else {
      $('techFocus').value = value;
      populateGroups();
      if (value === 'family:adjacent') $('techAdjacent').checked = true;
    }
    render();
  }
  function marketCloseTimeLabel(sessionDate) {
    const [year, month, day] = sessionDate.split('-').map(Number);
    const utcNoon = new Date(Date.UTC(year, month - 1, day, 12));
    const nyParts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(utcNoon).reduce((parts, part) => ({ ...parts, [part.type]: part.value }), {});
    const nyAsUtc = Date.UTC(Number(nyParts.year), Number(nyParts.month) - 1,
      Number(nyParts.day), Number(nyParts.hour), Number(nyParts.minute));
    const offsetMinutes = (nyAsUtc - utcNoon.getTime()) / 60000;
    const closeUtc = new Date(Date.UTC(year, month - 1, day, 16) - offsetMinutes * 60000);
    const closeParts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York', timeZoneName: 'short'
    }).formatToParts(closeUtc).reduce((parts, part) => ({ ...parts, [part.type]: part.value }), {});
    const taiwanParts = new Intl.DateTimeFormat('zh-TW', {
      timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit', hour: '2-digit',
      minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(closeUtc).reduce((parts, part) => ({ ...parts, [part.type]: part.value }), {});
    const sign = offsetMinutes < 0 ? '−' : '+';
    const absoluteOffset = Math.abs(offsetMinutes);
    const offset = `UTC${sign}${String(Math.floor(absoluteOffset / 60)).padStart(2, '0')}:${String(absoluteOffset % 60).padStart(2, '0')}`;
    return `美東 16:00 ${closeParts.timeZoneName}（${offset}）｜台灣 ${taiwanParts.month}/${taiwanParts.day} ${taiwanParts.hour}:${taiwanParts.minute}`;
  }
  async function init() {
    try {
      const response = await fetch('tech_stock_map.json', {cache:'no-cache'});
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      data = await response.json();
      $('techAsOf').textContent = data.as_of;
      $('techAsOfTime').textContent = marketCloseTimeLabel(data.as_of);
      $('techHighlights').innerHTML = `<span><strong>${data.coverage.visible}</strong> 家公司</span>` +
        `<span><strong>${data.coverage.priced}</strong> 家有近期股價</span>` +
        `<span>VGT 持股日 <strong>${escapeHtml(data.sources.vgt_report_date)}</strong></span>`;
      $('mapSubtitle').textContent = `分類版本 ${data.taxonomy_version}；市值門檻 ${capText(data.minimum_market_cap_usd)}；指定觀察股可低於門檻。`;
      const families = [...new Map(data.stocks.map(s => [s.family_id, s.family])).entries()];
      $('techFocus').insertAdjacentHTML('beforeend', families.map(([id, name]) =>
        `<option value="family:${escapeHtml(id)}">${escapeHtml(name)}</option>`).join(''));
      populateGroups();
      $('techEtfs').innerHTML = (data.reference_etfs.items || []).map(etf =>
        `<div class="tech-etf"><strong>${escapeHtml(etf.ticker)}</strong><span>5 日 ${pct(etf.r5_pct)}</span><span>20 日 ${pct(etf.r20_pct)}</span><span>60 日 ${pct(etf.r60_pct)}</span></div>`).join('') +
        `<p class="panel-desc">ETF 報價日 ${escapeHtml(data.reference_etfs.as_of)}；報酬來自既有 ETF 研究資料。</p>`;
      document.querySelectorAll('[data-period]').forEach(button => button.addEventListener('click', () => {
        period = button.dataset.period;
        document.querySelectorAll('[data-period]').forEach(item => item.classList.toggle('active', item === button));
        render();
      }));
      $('techReturnMode').addEventListener('change', event => { mode = event.target.value; render(); });
      $('techBenchmark').addEventListener('change', event => { benchmark = event.target.value; render(); });
      $('techFocus').addEventListener('change', () => {
        populateGroups();
        if ($('techFocus').value === 'family:adjacent') $('techAdjacent').checked = true;
        render();
      });
      $('techGroup').addEventListener('change', render);
      $('techAdjacent').addEventListener('change', () => {
        if (!$('techAdjacent').checked && $('techFocus').value === 'family:adjacent') focusTo('all');
        else render();
      });
      $('techEqual').addEventListener('change', render);
      $('techSearch').addEventListener('input', render);
      $('techResearch').addEventListener('click', event => {
        const button = event.target.closest('[data-research-ticker]');
        if (!button) return;
        const stock = data.stocks.find(row => row.ticker === button.dataset.researchTicker);
        if (!stock) return;
        selected = stock.ticker;
        $('techSearch').value = stock.ticker;
        focusTo(`group:${stock.group_id}`);
        $('techDetail').scrollIntoView({behavior:'smooth', block:'nearest'});
      });
      mapEvent();
      let timer;
      window.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(render, 130); });
      render();
      fetch('tech_stock_evidence.json', {cache:'no-cache'})
        .then(response => { if (!response.ok) throw Error(`HTTP ${response.status}`); return response.json(); })
        .then(cards => { evidence = cards; renderDetails(); renderResearch(); })
        .catch(() => { evidenceError = true; renderDetails(); renderResearch(); });
      fetch('tech_stock_research_notes.json', {cache:'no-cache'})
        .then(response => { if (!response.ok) throw Error(`HTTP ${response.status}`); return response.json(); })
        .then(notes => { research = notes; renderResearch(); })
        .catch(() => { researchError = true; renderResearch(); });
      fetch('tech_stock_sec_review.json', {cache:'no-cache'})
        .then(response => { if (!response.ok) throw Error(`HTTP ${response.status}`); return response.json(); })
        .then(review => { secReview = review; renderSecSummary(); renderDetails(); })
        .catch(() => { secReviewError = true; renderSecSummary(); renderDetails(); });
    } catch (error) {
      $('techAsOf').textContent = '資料未就緒';
      $('techHighlights').textContent = '科技股資料尚未產出，請稍後再試。';
      $('techMap').innerHTML = '<p class="tech-empty">科技股地圖暫時無法載入。</p>';
      $('techBreadth').innerHTML = '<tr><td colspan="6">資料暫時無法載入。</td></tr>';
      $('techEtfs').textContent = '資料暫時無法載入。';
    }
  }
  function mapEvent() {
    $('techMap').addEventListener('click', event => {
      const zoom = event.target.closest('[data-focus]');
      if (zoom) { focusTo(zoom.dataset.focus); return; }
      const tile = event.target.closest('[data-ticker]');
      if (tile) { selected = tile.dataset.ticker; render(); $('techDetail').scrollIntoView({behavior:'smooth', block:'nearest'}); }
    });
    $('techBreadth').addEventListener('click', event => {
      const button = event.target.closest('[data-focus]');
      if (button) focusTo(button.dataset.focus);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
