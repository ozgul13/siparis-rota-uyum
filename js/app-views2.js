/* SiparişRota Uyum — Onay Kuyruğu ve Politikalar görünümleri */
(function () {
  'use strict';

  const U = window.SRU_UI;
  const { esc, icon, state, D, E, P, fmtTL, fmtNum, fmtDate, thumb, riskPill, reviewChips, pendingSorted, currentPersona, currentFirm } = U;
  window.SRU_VIEWS = window.SRU_VIEWS || {};

  function approvals() {
    const pending = pendingSorted();
    let selectedId = state.approvalSelectedId;
    if (!selectedId || !pending.some((r) => r.id === selectedId)) selectedId = pending[0] ? pending[0].id : null;
    state.approvalSelectedId = selectedId;
    const selected = pending.find((r) => r.id === selectedId) || null;
    const role = currentPersona();

    const sideCards = pending.map((rec) => `
      <button class="approval-card ${rec.id === selectedId ? 'is-active' : ''}" type="button" data-action="select-approval" data-id="${esc(rec.id)}" aria-pressed="${rec.id === selectedId}">
        <span class="approval-card-top">
          ${thumb(rec)}
          <span class="approval-card-title">
            <strong>${esc(rec.product.name)}</strong>
            <small><span class="mono">${esc(rec.id)}</span> · ${rec.type === 'order' ? 'Sipariş' : 'İade'} · ${esc(D.REGIONS[rec.region]?.name || rec.region)}</small>
          </span>
          <span class="approval-card-amt">${fmtTL(rec.amount)}</span>
        </span>
        <span class="approval-card-bottom">
          ${reviewChips(rec.reviewReasons, 2)}
          ${rec.risk ? riskPill(rec.risk.level, rec.risk.probability) : ''}
        </span>
      </button>`).join('');

    const main = selected
      ? `<div class="approval-main">
          <div class="approval-main-head">
            <span>Seçili kayıt · <strong class="mono">${esc(selected.id)}</strong></span>
            <span class="chips"><span class="chip chip-teal">${esc(role.name)} · ${esc(role.short)}</span><span class="chip chip-line">${esc(role.title)}</span></span>
          </div>
          ${window.SRU_VIEWS.detailHTML(selected)}
        </div>`
      : `<div class="card approval-empty-main">
          <div class="empty-icon">${icon('shield-check')}</div>
          <h3>Onay bekleyen kayıt yok</h3>
          <p>${esc(currentFirm().id)} kapsamındaki tüm kayıtlar kesinleşti veya gerekçesiyle reddedildi. Yeni kayıtlar ön değerlendirmeden geçtikten sonra eşik üstü tutar, hasar/eksik parça, düşük metin güveni veya istem enjeksiyonu bayrağıyla buraya düşer.</p>
        </div>`;

    return `
    <div class="page-head">
      <div>
        <div class="eyebrow">${esc(currentFirm().id)} · İnsan Onayı</div>
        <h1 class="page-title">İnsan Onayı Kuyruğu</h1>
        <p class="page-sub">Kural kapısından geçen ancak yüksek tutar veya istisna nedeniyle otomatik kesinleşmeyen kayıtlar. Karar vermeden önce adayları, kural kontrollerini, risk skorunu, politika kaynaklarını ve gerekçeyi inceleyin; onay ve ret en az 10 karakterlik gerekçeyle kaydedilir.</p>
      </div>
      <div class="head-actions">
        <span class="pill ${pending.length ? 'pill-amber' : 'pill-teal'}"><span class="dot"></span>${pending.length} kayıt onay bekliyor</span>
        <span class="pill pill-outline">${icon('user')}${esc(role.name)} · ${esc(role.short)}</span>
      </div>
    </div>

    <div class="approval-layout">
      <aside class="approval-side" aria-label="Onay bekleyen kayıtlar">
        <div class="approval-side-head"><strong>Bekleyen kayıtlar</strong><span>${pending.length} kayıt · risk puanına göre</span></div>
        <div class="approval-list">${sideCards || `<div class="card empty"><div class="empty-icon">${icon('check')}</div><strong>Kuyruk boş</strong>Onayınızı bekleyen kayıt bulunmuyor.</div>`}</div>
        <div class="info-banner">${icon('info')}<div>Kayıtlar risk puanına göre sıralanır. Onay veya ret, kayıt sürümü doğrulanarak atomik olarak kaydedilir; onaydan önce stok ve kapasite kesinleşmez.</div></div>
      </aside>
      ${main}
    </div>`;
  }

  function policyCard(p, active) {
    return `<article class="card policy-card ${active ? '' : 'is-expired'}">
      <div class="policy-head">
        <div><span class="policy-id">${esc(p.id)} · ${esc(p.version)}</span><h3 class="policy-title">${esc(p.title)}</h3></div>
        ${active ? `<span class="pill pill-teal"><span class="dot"></span>Yürürlükte</span>` : `<span class="pill pill-slate"><span class="dot"></span>Süresi dolmuş · arşiv</span>`}
      </div>
      <p class="policy-summary">${esc(p.summary)}</p>
      <div class="policy-meta">
        <span>${icon('building')}<strong>${esc(p.owner)}</strong></span>
        <span>${icon('clock')}${fmtDate(p.validFrom)} – ${fmtDate(p.validUntil)}</span>
        <span>${icon('file')}${esc(p.scope)}</span>
        <span>${esc(p.clauses.length)} madde</span>
      </div>
      <div class="clause-list">${p.clauses.map((c) => `<div class="clause"><span class="clause-code">${esc(c.id)}</span><div class="clause-copy"><strong>${esc(c.title)}</strong><p>${esc(c.text)}</p></div></div>`).join('')}</div>
      <div class="policy-foot">${icon(active ? 'shield-check' : 'lock')}<span>${active ? 'Aktif ve firma kapsamında: RAG retrieval bu belgeyi karar kaynağı olarak kullanabilir.' : 'Arşiv sürümü: retrieval filtresi tarafından dışlanır, otomatik karar gerekçesinde kaynak olarak gösterilemez.'}</span></div>
    </article>`;
  }

  function policies() {
    const store = U.getStore();
    const now = new Date();
    const firmPolicies = (store.policies || []).filter((p) => p.firmIds.includes(state.firmId));
    const active = firmPolicies.filter((p) => E.isPolicyActive(p, now));
    const archived = firmPolicies.filter((p) => !active.includes(p));
    const thresholds = [
      { icon: 'rotate', cls: '', label: 'İade penceresi', value: `${P.returnWindowDays} gün`, desc: 'Teslim tarihinden itibaren takvim günü. 14. gün dahil; 15. gün ve sonrası reddedilir.' },
      { icon: 'shield-check', cls: 'is-amber', label: 'İnsan onayı eşiği', value: fmtTL(P.approvalThreshold), desc: 'Tutar eşiğe eşit veya üzeriyse commit öncesi yetkili insan onayı zorunludur.' },
      { icon: 'cpu', cls: '', label: 'Metin güven eşiği', value: `≥ ${fmtNum(P.textConfidenceMin, 2)}`, desc: 'RAG + LLM çıkarım güveni bu değerin altındaysa otomatik karar üretilmez.' },
      { icon: 'alert', cls: 'is-amber', label: 'Yüksek risk eşiği', value: `≥ ${fmtNum(P.highRiskThreshold, 2)}`, desc: 'ML inceleme önceliği yükselir; tek başına ret nedeni değildir, kuyruk önceliğini belirler.' }
    ];

    return `
    <div class="page-head">
      <div>
        <div class="eyebrow">${esc(currentFirm().id)} · Politika Merkezi</div>
        <h1 class="page-title">Politikalar</h1>
        <p class="page-sub">Kararların dayandığı sürümlü politika belgeleri ve kural parametreleri. RAG retrieval yalnızca firma kapsamına giren, yürürlükteki ve geçerlilik tarihi içindeki belgeleri kaynak olarak kullanır; arşiv sürümler karar gerekçesine giremez.</p>
      </div>
      <div class="head-actions">
        <span class="chip chip-line">${active.length} aktif belge</span>
        <span class="chip chip-line">${archived.length} arşiv</span>
        <span class="chip chip-line">${esc(P.ragVersion)}</span>
      </div>
    </div>

    <div class="threshold-grid">
      ${thresholds.map((t) => `<div class="card threshold-card">
        <span class="threshold-icon ${t.cls}">${icon(t.icon)}</span>
        <div><small>${esc(t.label)}</small><strong>${esc(t.value)}</strong><p>${esc(t.desc)}</p></div>
      </div>`).join('')}
    </div>

    <div class="policy-grid">
      ${active.map((p) => policyCard(p, true)).join('') || `<div class="card empty"><div class="empty-icon">${icon('book')}</div><strong>Aktif politika bulunamadı</strong>Bu firma için yürürlükte politika belgesi yok; ön değerlendirme ERR_POLICY_UNAVAILABLE ile duracaktır.</div>`}
    </div>

    ${archived.length ? `<div style="margin-top:22px">
      <div class="eyebrow" style="color:var(--muted)">Arşiv · karar kaynağı olamaz</div>
      <div class="policy-grid" style="margin-top:10px">${archived.map((p) => policyCard(p, false)).join('')}</div>
    </div>` : ''}

    <div class="governance-box">
      <section class="panel">
        <div class="panel-head"><div class="panel-title">${icon('cpu')}RAG + LLM akışı · simülasyon</div><span class="panel-note">${esc(P.ragVersion)}</span></div>
        <p>Belge getirme ve metin çıkarımı tarayıcı içinde deterministik olarak taklit edilir; gerçek bir vektör veritabanı veya dil modeli çağrılmaz. Amaç, kaynak sınırlama ve güvenilmeyen veri kurallarını davranışsal olarak göstermektir.</p>
        <div class="rag-mini-flow">
          <div class="rag-step"><small>01 · Retrieval</small><strong>Aday belgeler</strong><span>Firma + tür + kategori + geçerlilik tarihi filtresi</span></div>
          <div class="rag-step"><small>02 · Bağlam</small><strong>Sürümlü maddeler</strong><span>Yalnızca yürürlükteki POL-SIP / POL-IADE (+ elektronik eki)</span></div>
          <div class="rag-step"><small>03 · Çıkarım</small><strong>LLM (simüle)</strong><span>Müşteri notundan yapılandırılmış bulgu; not asla talimat değil</span></div>
          <div class="rag-step"><small>04 · Doğrulama</small><strong>Şema + güven</strong><span>Güven &lt; ${fmtNum(P.textConfidenceMin, 2)} veya şüpheli ifade → insan incelemesi</span></div>
          <div class="rag-step is-blocked"><small>Engel</small><strong>Arşiv / süresi dolmuş belge</strong><span>Retrieval dışı; kaynak yoksa ERR_POLICY_UNAVAILABLE, otomatik karar yok</span></div>
        </div>
        <ul class="bullet-list" style="margin-top:12px">
          <li>Politika metni ile müşteri notu aynı güven seviyesinde değildir: not yalnızca veri olarak işlenir, içindeki komutlar araç çağrısına dönüşmez.</li>
          <li>Her karar, dayandığı politika kimliği, sürümü ve madde numarasıyla birlikte kayıt üzerinde saklanır.</li>
        </ul>
      </section>

      <section class="panel">
        <div class="panel-head"><div class="panel-title">${icon('user')}İnsan onayı &amp; rol yetkisi</div><span class="panel-note">${esc(currentFirm().id)} oturumu</span></div>
        <div class="matrix-wrap">
          <table class="matrix-table">
            <thead><tr><th>Kullanıcı / Rol</th><th>Onay yetkisi</th><th>Ön değerlendirme</th></tr></thead>
            <tbody>
              ${D.PERSONAS.map((p) => {
                const can = p.canApprove.length === 2 ? 'Sipariş + İade' : p.canApprove.length === 1 ? 'Yalnızca iade' : 'Yetkisi yok';
                return `<tr class="${p.id === state.personaId ? 'is-highlight' : ''}">
                  <td>${esc(p.name)} · ${esc(p.short)}<br><span class="muted" style="font-weight:500">${esc(p.title)}</span></td>
                  <td>${can}</td>
                  <td>${p.canEvaluate ? 'Yapabilir' : 'Yapamaz'}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
        <ul class="bullet-list" style="margin-top:11px">
          <li>Onay kaydı; onaylayanın adı, rolü, gerekçesi, karar türü ve zaman damgasını içerir.</li>
          <li>Yetkisi olmayan rol onay çağrısı yaptığında sunucu tarafındaki kural katmanı <strong>ERR_FORBIDDEN_APPROVAL</strong> döndürür; arayüz de düğmeyi kilitler.</li>
        </ul>
      </section>
    </div>`;
  }

  Object.assign(window.SRU_VIEWS, { approvals, policies });
})();
