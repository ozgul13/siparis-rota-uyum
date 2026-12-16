/* SiparişRota Uyum — Genel Bakış ve Kayıt Kuyruğu görünümleri */
(function () {
  'use strict';

  const U = window.SRU_UI;
  const { esc, icon, state, D, E, P, fmtTL, fmtNum, fmtDateTime, fmtTime, thumb, productMeta, typeLabel, statusPill, shortStatusPill, riskPill, reviewChips, countsFor, scoped, pendingSorted } = U;
  window.SRU_VIEWS = window.SRU_VIEWS || {};

  function donutSVG(c) {
    const R = 58, C = 2 * Math.PI * R;
    const segs = [
      { label: 'Otomatik kesinleşti', value: c.auto, color: '#139a99', desc: 'Kural kapıları ve eşik içinde' },
      { label: 'İnsan onayıyla kesinleşti', value: c.human, color: '#0b5e74', desc: 'Yetkili onay kaydıyla' },
      { label: 'Onay bekliyor', value: c.pending, color: '#e67e22', desc: 'Stok/kapasite kilitlenmedi' },
      { label: 'Reddedildi', value: c.rejected, color: '#c74242', desc: 'Kural ihlali veya insan ret kararı' },
      { label: 'Hata · karar yok', value: c.error, color: '#7d6aa6', desc: 'Politika/veri/model eksikliği' },
      { label: 'Yeni · bekliyor', value: c.fresh, color: '#a9bac7', desc: 'Ön değerlendirme çalışmadı' }
    ];
    let offset = 0;
    const rings = segs.filter((s) => s.value > 0).map((s) => {
      const len = c.total ? (s.value / c.total) * C : 0;
      const ring = `<circle class="donut-seg" cx="82" cy="82" r="${R}" stroke="${s.color}" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"/>`;
      offset += len;
      return ring;
    }).join('');
    const legend = segs.filter((s) => s.value > 0 || ['Otomatik kesinleşti', 'Onay bekliyor', 'Reddedildi'].includes(s.label)).map((s) => {
      const pct = c.total ? Math.round((s.value / c.total) * 100) : 0;
      return `<div class="legend-row">
        <span class="legend-dot" style="background:${s.color}"></span>
        <span class="legend-text"><strong>${s.label}</strong><small>${s.desc}</small></span>
        <span class="legend-count">${s.value}<small>· %${pct}</small></span>
      </div>`;
    }).join('');
    const svg = `<svg viewBox="0 0 164 164" role="img" aria-label="Kayıt durum dağılımı: ${c.total} kayıt">
      <circle class="donut-track" cx="82" cy="82" r="${R}"/>${rings}
    </svg>`;
    return `<div class="donut-wrap">
      <div class="donut">${svg}<div class="donut-center"><strong>${c.total}</strong><span>kayıt</span></div></div>
      <div class="legend">${legend}</div>
    </div>`;
  }

  function overview() {
    const recs = scoped();
    const c = countsFor(recs);
    const pending = pendingSorted();
    const s = U.getStore();
    const firm = U.currentFirm();
    const warehouses = Object.values((s.warehouses && s.warehouses[state.firmId]) || {});
    const carriers = Object.values(s.carriers || {});
    const audit = (s.auditLog || []).filter((a) => a.firmId === state.firmId).slice(-6).reverse();
    const stats = E.localEvalStats(s, state.firmId);
    const pct = (n) => (c.total ? Math.round((n / c.total) * 100) : 0);
    const canEval = U.currentPersona().canEvaluate;

    const pendingHTML = pending.length ? `<div class="pending-list">${pending.slice(0, 4).map((rec) => `
      <button class="pending-item" type="button" data-action="open-approval" data-id="${esc(rec.id)}">
        ${thumb(rec)}
        <span class="pending-info">
          <span class="pending-line"><strong>${esc(rec.product.name)}</strong><span class="pending-amt">${fmtTL(rec.amount)}</span></span>
          <span class="pending-meta"><span class="mono">${esc(rec.id)}</span><span class="sep">·</span>${rec.type === 'order' ? 'Sipariş' : 'İade'}<span class="sep">·</span>${esc(D.REGIONS[rec.region]?.name || rec.region)}${rec.risk ? `<span class="sep">·</span>${riskPill(rec.risk.level, rec.risk.probability)}` : ''}</span>
          ${reviewChips(rec.reviewReasons, 4)}
        </span>
      </button>`).join('')}</div>` : `<div class="empty"><div class="empty-icon">${icon('shield-check')}</div><strong>Onay bekleyen kayıt yok</strong>Kural kapılarından geçen kayıtlar otomatik kesinleşti veya gerekçesiyle reddedildi.</div>`;

    const whHTML = warehouses.length ? `<div class="depot-list">${warehouses.map((w) => {
      const occ = w.capacity ? Math.round((w.used / w.capacity) * 100) : 0;
      const cls = occ >= 90 ? ' is-high' : occ >= 70 ? ' is-warn' : '';
      return `<div class="depot">
        <div class="depot-top"><div class="depot-name"><strong>${esc(w.name)}</strong><small>${esc(w.city)} · ${esc(D.REGIONS[w.region]?.name || w.region)} · ${esc(w.id)}</small></div><span class="depot-val">${w.used} / ${w.capacity} · %${occ}</span></div>
        <div class="bar${cls}"><span style="width:${Math.min(100, occ)}%"></span></div>
      </div>`;
    }).join('')}</div>` : `<div class="empty">Bu firma için tanımlı depo yok.</div>`;

    const carrierHTML = `<div class="carrier-grid">${carriers.map((cr) => `
      <div class="carrier-mini">
        <div class="carrier-mini-head"><strong>${esc(cr.short || cr.name)}</strong><span class="chip chip-line">${esc(cr.id)}</span></div>
        <p>${cr.regions.map((r) => esc(D.REGIONS[r]?.name || r)).join(', ')} · azami ${fmtNum(cr.maxKg, 0)} kg / ${fmtNum(cr.maxM3, 2)} m³ · sözleşme ${esc(cr.contract)}</p>
      </div>`).join('')}</div>`;

    const feedIcons = { teal: ['check', 'is-teal'], amber: ['clock', 'is-amber'], red: ['alert', 'is-red'] };
    const auditHTML = audit.length ? `<div class="feed">${audit.map((a) => {
      const ic = feedIcons[a.tone] || ['info', 'is-teal'];
      return `<div class="feed-item">
        <span class="feed-icon ${ic[1]}">${icon(ic[0])}</span>
        <div class="feed-body"><strong>${esc(a.title)}</strong><span>${esc(a.detail)}</span></div>
        <span class="feed-time">${fmtTime(a.timestamp)}</span>
      </div>`;
    }).join('')}</div>` : `<div class="empty"><div class="empty-icon">${icon('file')}</div><strong>Henüz denetim kaydı yok</strong>Kayıtlar değerlendirildikçe karar ve onay olayları burada listelenir.</div>`;

    const freshBanner = c.fresh > 0 ? `<div class="info-banner is-amber" style="margin-bottom:16px">${icon('info')}<div style="flex:1">
      <strong>${c.fresh} kayıt YENİ durumunda.</strong> Ön değerlendirme henüz çalışmadı; kayıtlar politika kaynağı, risk skoru ve kural kapısından geçirilmedi.
      <div style="margin-top:8px"><button class="btn btn-sm btn-primary" type="button" data-action="evaluate-all" ${state.evaluating || !canEval ? 'disabled' : ''}>${icon('play')}<span>${state.evaluating ? 'Değerlendiriliyor…' : 'Tümünü değerlendir'}</span></button></div>
    </div></div>` : '';

    return `
    <section class="hero">
      <div class="hero-copy">
        <div class="eyebrow">${esc(firm.id)} · ${esc(firm.name)} · Karar Destek</div>
        <h1>Her sipariş ve iade için denetlenebilir rota kararı.</h1>
        <p>Çok depolu operasyonda aday depoları ve taşıyıcıları politika kaynağına göre süzer, ML risk skoruyla önceliklendirir; eşik üstü veya istisnalı kayıtları yetkili insan onayına götürür. Tüm kararlar sürüm, idempotency anahtarı ve denetim iziyle kaydedilir.</p>
        <div class="hero-actions">
          <button class="btn btn-hero-primary" type="button" data-action="go-queue">${icon('inbox')}<span>Kayıt kuyruğunu aç</span></button>
          <button class="btn btn-hero-ghost" type="button" data-action="go-approvals">${icon('shield-check')}<span>Onay kuyruğu${pending.length ? ` (${pending.length})` : ''}</span></button>
        </div>
      </div>
      <div class="hero-side">
        <svg class="hero-route" viewBox="0 0 310 210" fill="none" aria-hidden="true">
          <path d="M12 170 C 70 20, 150 196, 210 58 S 274 44, 298 96" stroke="rgba(255,255,255,.28)" stroke-width="1.6" stroke-dasharray="3 7" stroke-linecap="round"/>
          <circle cx="12" cy="170" r="6" fill="#5de0d3"/>
          <circle cx="210" cy="58" r="4.5" fill="#fff"/>
          <circle cx="298" cy="96" r="6" fill="none" stroke="#fff" stroke-width="2"/>
        </svg>
        <div class="hero-flow-card">
          <div class="hero-flow-head"><span>${esc(firm.id)} kapsam özeti</span><span class="hero-live"><i></i>Canlı demo</span></div>
          <div class="hero-flow-row"><span class="hero-flow-step">01</span><span>Kapsamdaki kayıt</span><strong>${c.total}</strong></div>
          <div class="hero-flow-row"><span class="hero-flow-step">02</span><span>Kesinleşen karar</span><strong class="is-teal">${c.finalized} <small style="font-weight:650;opacity:.75">/ ${c.scheduled ?? c.total}</small></strong></div>
          <div class="hero-flow-row"><span class="hero-flow-step">03</span><span>İnsan onayı bekleyen</span><strong class="${pending.length ? 'is-amber' : ''}">${pending.length}</strong></div>
          <div class="hero-flow-row"><span class="hero-flow-step">04</span><span>Reddedilen kayıt</span><strong>${c.rejected}</strong></div>
        </div>
      </div>
    </section>

    ${freshBanner}

    <div class="kpi-grid">
      <button class="kpi" type="button" data-action="kpi" data-filter="all">
        <span class="kpi-top"><span class="kpi-label">Kapsamdaki kayıt</span><span class="kpi-icon is-navy">${icon('inbox')}</span></span>
        <span class="kpi-value">${c.total}<small>kayıt</small></span>
        <span class="kpi-foot"><span>${esc(firm.id)} · firma izolasyonu</span>${icon('arrow-right')}</span>
        <span class="kpi-bar"><span class="bar-navy" style="width:100%"></span></span>
      </button>
      <button class="kpi" type="button" data-action="kpi" data-filter="finalized">
        <span class="kpi-top"><span class="kpi-label">Kesinleşen</span><span class="kpi-icon is-teal">${icon('check')}</span></span>
        <span class="kpi-value">${c.finalized}<small>/ ${c.total} · %${pct(c.finalized)}</small></span>
        <span class="kpi-foot"><span>${c.auto} otomatik · ${c.human} insan onayıyla</span>${icon('arrow-right')}</span>
        <span class="kpi-bar"><span class="bar-teal" style="width:${pct(c.finalized)}%"></span></span>
      </button>
      <button class="kpi" type="button" data-action="kpi" data-filter="pending">
        <span class="kpi-top"><span class="kpi-label">Onay bekliyor</span><span class="kpi-icon is-amber">${icon('clock')}</span></span>
        <span class="kpi-value">${pending.length}<small>karar bekliyor</small></span>
        <span class="kpi-foot"><span>Stok ve kapasite kilitlenmedi</span>${icon('arrow-right')}</span>
        <span class="kpi-bar"><span class="bar-amber" style="width:${pct(pending.length)}%"></span></span>
      </button>
      <button class="kpi" type="button" data-action="kpi" data-filter="rejected">
        <span class="kpi-top"><span class="kpi-label">Reddedilen</span><span class="kpi-icon is-red">${icon('ban')}</span></span>
        <span class="kpi-value">${c.rejected}<small>/ ${c.total} · %${pct(c.rejected)}</small></span>
        <span class="kpi-foot"><span>Gerekçe kodu ve denetim iziyle</span>${icon('arrow-right')}</span>
        <span class="kpi-bar"><span class="bar-red" style="width:${pct(c.rejected)}%"></span></span>
      </button>
    </div>

    <div class="dash-grid">
      <div class="dash-col">
        <article class="card card-pad">
          <div class="card-head">
            <div><h2 class="card-title">${icon('grid')}Kayıt durum dağılımı</h2><p class="card-desc">Oturumdaki ${c.total} sentetik kaydın karar durumu. Yalnızca ${esc(firm.id)} kapsamı sayılır.</p></div>
            <span class="chip chip-line">${esc(firm.id)} · ${esc(firm.name)}</span>
          </div>
          ${donutSVG(c)}
          <div class="mini-metrics">
            <div class="mini-metric"><small>Otomatik kesinleşen</small><strong>${c.auto}</strong></div>
            <div class="mini-metric"><small>İnsan onayıyla kesinleşen</small><strong>${c.human}</strong></div>
            <div class="mini-metric"><small>Ort. değerlendirme · yerel</small><strong>${stats.count ? fmtNum(stats.avg, 2) + ' ms' : '—'}</strong></div>
          </div>
        </article>

        <article class="card card-pad">
          <div class="card-head">
            <div><h2 class="card-title">${icon('shield-check')}İnsan onayı bekleyenler</h2><p class="card-desc">Eşik üstü tutar, hasar/eksik parça, düşük metin güveni veya istem enjeksiyonu bayrağı taşıyan kayıtlar.</p></div>
            <button class="link-btn" type="button" data-action="go-approvals">Onay kuyruğu${icon('arrow-right')}</button>
          </div>
          ${pendingHTML}
        </article>
      </div>

      <div class="dash-col">
        <article class="card card-pad">
          <div class="card-head">
            <div><h2 class="card-title">${icon('warehouse')}Depo ve taşıyıcı kapasitesi</h2><p class="card-desc">Günlük çıkış kapasitesi kullanımı ve sözleşmeli taşıyıcı limitleri.</p></div>
          </div>
          ${whHTML}
          ${carrierHTML}
        </article>

        <article class="card card-pad">
          <div class="card-head">
            <div><h2 class="card-title">${icon('file')}Son denetim izi</h2><p class="card-desc">Karar, onay ve ret olayları; her biri bir audit kimliğiyle kaydedilir.</p></div>
          </div>
          ${auditHTML}
        </article>
      </div>
    </div>

    <div class="info-banner" style="margin-top:16px">${icon('info')}<div><strong>Sentetik demo sınırı:</strong> RAG + LLM çıkarımı, ML risk skoru ve atomik commit davranışı tarayıcı içinde deterministik olarak simüle edilir; gerçek üretim modeli, dağıtık veritabanı veya hukuki uygunluk kanıtı değildir. 14 gün ve 5.000 TL eşikleri kurgusal varsayımlardır.</div></div>
    `;
  }

  function filterRecords(recs) {
    const q = (state.queueQuery || '').trim().toLocaleLowerCase('tr-TR');
    return recs.filter((rec) => {
      if (!U.filterMatch(rec, state.queueFilter)) return false;
      if (!q) return true;
      const hay = [rec.id, rec.product.name, rec.product.brand, rec.product.category, rec.product.variant, rec.region, D.REGIONS[rec.region]?.name, rec.selected?.warehouseId, rec.selected?.carrierId, rec.returnedWarehouseId, rec.status, rec.ruleCode, rec.action].filter(Boolean).join(' ').toLocaleLowerCase('tr-TR');
      return hay.includes(q);
    });
  }

  function routeCell(rec) {
    if (rec.type === 'order') {
      if (rec.selected) return `<div class="route-cell"><strong>${esc(rec.selected.warehouseId)} × ${esc(rec.selected.carrierId)}</strong><small>${esc(rec.selected.warehouseName)} · ${esc(rec.selected.carrierName)} · ${fmtNum(rec.selected.score, 1)} puan</small></div>`;
      if (rec.status === 'ONAY_BEKLIYOR' && rec.candidates) {
        const wh = rec.candidates.warehouses.find((w) => w.eligible);
        const car = rec.candidates.carriers.find((c) => c.eligible);
        return `<div class="route-cell"><strong>${wh ? esc(wh.id) : '—'} × ${car ? esc(car.id) : '—'}</strong><small>Aday uygun · onay öncesi stok kilitlenmedi</small></div>`;
      }
      if (rec.status === 'YENI') return `<div class="route-cell"><strong>${esc(D.REGIONS[rec.region]?.name || rec.region)}</strong><small>${rec.stock ? `${esc(rec.stock.warehouseId)} · stok ${rec.stock.physical}/${rec.stock.reserved}` : 'Henüz değerlendirilmedi'}</small></div>`;
      return `<div class="route-cell"><strong>${esc(D.REGIONS[rec.region]?.name || rec.region)}</strong><small>${esc(rec.ruleCode ? E.ruleCodeLabel(rec.ruleCode) : 'Uygun aday yok')}</small></div>`;
    }
    const days = rec.deliveredDaysAgo;
    let sub;
    if (rec.status === 'KESINLESTI') sub = `${E.actionLabel(rec.action)}`;
    else if (rec.status === 'ONAY_BEKLIYOR') sub = `${days} gün · insan incelemesi`;
    else if (rec.status === 'RED') sub = `${days} gün · ${E.ruleCodeLabel(rec.ruleCode)}`;
    else sub = `${days} gün · ${esc(rec.returnedWarehouseId || '')}`;
    return `<div class="route-cell"><strong>${esc(D.REGIONS[rec.region]?.name || rec.region)} · ${days} gün</strong><small>${esc(sub)}</small></div>`;
  }

  function queue() {
    const all = scoped();
    const c = countsFor(all);
    const filtered = filterRecords(all);
    const chipDefs = [
      ['all', 'Tümü', all.length], ['order', 'Sipariş', all.filter((r) => r.type === 'order').length],
      ['return', 'İade', all.filter((r) => r.type === 'return').length], ['pending', 'Onay bekliyor', c.pending],
      ['finalized', 'Kesinleşti', c.finalized], ['rejected', 'Reddedildi', c.rejected], ['new', 'Yeni / hata', c.fresh + c.error]
    ];
    const role = U.currentPersona();
    const rows = filtered.map((rec) => `
      <tr class="is-clickable" tabindex="0" data-action="open-record" data-id="${esc(rec.id)}">
        <td><div class="rec-cell">${thumb(rec)}<div><strong>${esc(rec.product.name)}</strong><small><span class="mono">${esc(rec.id)}</span> · ${esc(rec.product.brand)} · ${rec.product.quantity} adet</small></div></div></td>
        <td class="col-type">${typeLabel(rec)}</td>
        <td>${routeCell(rec)}</td>
        <td class="col-amount"><span class="amt">${fmtTL(rec.amount)}</span></td>
        <td class="col-status">${shortStatusPill(rec)}</td>
        <td class="col-arrow"><span class="row-arrow">${icon('chevron-right')}</span></td>
      </tr>`).join('');

    return `
    <div class="page-head">
      <div>
        <div class="eyebrow">${esc(U.currentFirm().id)} · Kayıt Kuyruğu</div>
        <h1 class="page-title">Kayıt Kuyruğu</h1>
        <p class="page-sub">Oturum firmanızın kapsamındaki sipariş ve iade kayıtları. Bir satıra tıklayarak aday havuzu, kural kapıları, risk skoru, politika kaynakları ve denetim izini birlikte inceleyin.</p>
      </div>
      <div class="head-actions">
        <button class="btn btn-primary" type="button" data-action="evaluate-all" ${state.evaluating || c.fresh === 0 || !role.canEvaluate ? 'disabled' : ''}>${icon('play')}<span>${state.evaluating ? 'Değerlendiriliyor…' : `Tümünü değerlendir${c.fresh ? ` (${c.fresh})` : ''}`}</span></button>
      </div>
    </div>

    <div class="card queue-card">
      <div class="card-pad" style="padding-bottom:0">
        <div class="toolbar">
          <div class="search-box">${icon('search')}<input class="input" id="queueSearch" type="search" value="${esc(state.queueQuery)}" placeholder="Kayıt, ürün, marka ara…" aria-label="Kayıtlarda ara" autocomplete="off"></div>
          <div class="filter-chips" role="group" aria-label="Kayıt türü ve durum filtresi">
            ${chipDefs.map(([key, label, n]) => `<button class="filter-chip ${state.queueFilter === key ? 'is-active' : ''}" type="button" data-action="queue-filter" data-filter="${key}">${label}<small>${n}</small></button>`).join('')}
          </div>
          <span class="toolbar-spacer"></span>
          <span class="result-count">${filtered.length} / ${all.length} kayıt</span>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table queue-table">
          <thead><tr><th>Kayıt / Ürün</th><th>Tür</th><th>Rota · Bölge</th><th class="col-amount" style="text-align:right">Tutar</th><th>Durum</th><th><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Detay</span></th></tr></thead>
          <tbody>${rows || `<tr><td colspan="6"><div class="empty"><div class="empty-icon">${icon('search')}</div><strong>Eşleşen kayıt yok</strong>Filtreyi veya arama ifadesini değiştirmeyi deneyin.</div></td></tr>`}</tbody>
        </table>
      </div>
      <div class="card-pad" style="padding-top:10px">
        <div class="secure-note">${icon('lock')}<span><strong>Firma izolasyonu:</strong> ${esc(U.currentFirm().id)} oturumunda yalnızca bu firmaya ait ${all.length} kayıt listelenir. Başka firmanın kayıtları sorgu sonuçlarına, sayımlara veya aramaya dahil edilmez.</span></div>
      </div>
    </div>

    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;align-items:center">
      <span class="chip chip-line">Kural motoru ${esc(P.rulesVersion)}</span>
      <span class="chip chip-line">Risk modeli ${esc(P.modelVersion)}</span>
      <span class="chip chip-line">RAG ${esc(P.ragVersion)}</span>
      <span class="action-hint">Bu kayıtlar kurgusal ürün ve senaryolardan oluşur; gerçek müşteri verisi içermez.</span>
    </div>`;
  }

  Object.assign(window.SRU_VIEWS, { overview, queue });
})();
