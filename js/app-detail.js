/* SiparişRota Uyum — Kayıt inceleme detayı (çekmece ve onay ana paneli) */
(function () {
  'use strict';

  const U = window.SRU_UI;
  const { esc, icon, state, D, E, P, fmtTL, fmtNum, fmtDateTime, thumb, productMeta, riskPill, reviewChips } = U;
  window.SRU_VIEWS = window.SRU_VIEWS || {};

  function decisionBanner(rec) {
    let cls = 'is-slate', ic = 'clock', title = 'Ön değerlendirme bekliyor', desc = 'Bu kayıt henüz politika kaynağı, risk skoru ve kural kapısından geçirilmedi.', code = 'Durum: YENİ';
    if (rec.status === 'KESINLESTI') {
      cls = 'is-teal'; ic = rec.decisionType === 'INSAN' ? 'shield-check' : 'check';
      title = rec.decisionType === 'INSAN' ? 'İnsan onayıyla kesinleşti' : 'Otomatik kesinleşti';
      desc = rec.reason || 'Kural kapısı geçildi ve karar atomik olarak kaydedildi.';
      code = rec.type === 'order'
        ? `${rec.selected?.warehouseId || '—'} × ${rec.selected?.carrierId || '—'} · ${E.actionLabel(rec.action)}`
        : E.actionLabel(rec.action);
    } else if (rec.status === 'ONAY_BEKLIYOR') {
      cls = 'is-amber'; ic = 'clock'; title = 'İnsan onayı bekliyor';
      desc = rec.reason || (rec.reviewReasons || []).map((r) => r.label).join(' · ');
      code = `${(rec.reviewReasons || []).map((r) => r.code).join(' · ')}${rec.auditId ? ` · ${rec.auditId}` : ''}`;
    } else if (rec.status === 'RED') {
      cls = 'is-red'; ic = 'ban';
      title = rec.decisionType === 'INSAN' ? 'Yetkili kararıyla reddedildi' : 'Kural ihlali nedeniyle reddedildi';
      desc = rec.reason || 'Kayıt reddedildi; stok ve kapasite değişmedi.';
      code = `${E.ruleCodeLabel(rec.ruleCode)}${rec.errorCode ? ` · ${rec.errorCode}` : ''}`;
    } else if (rec.status === 'HATA') {
      cls = 'is-red'; ic = 'alert'; title = 'Değerlendirme hatası · karar yok';
      desc = rec.reason || 'Zorunlu veri, politika kaynağı veya model çıktısı olmadığı için karar üretilmedi.';
      code = `${rec.errorCode || 'HATA'}${rec.ruleCode ? ` · ${E.ruleCodeLabel(rec.ruleCode)}` : ''}`;
    }
    return `<div class="decision-banner ${cls}">
      <span class="decision-icon">${icon(ic)}</span>
      <div class="decision-copy"><h3>${esc(title)}</h3><p>${esc(desc)}</p>${code ? `<span class="decision-code">${esc(code)}</span>` : ''}</div>
    </div>`;
  }

  function buildSteps(rec) {
    const evaluated = !!rec.evaluatedAt;
    const steps = [];
    steps.push({ label: 'Kapsam', state: rec.firmId === state.firmId ? 'done' : 'failed' });
    steps.push({ label: 'Politika', state: !evaluated ? 'skipped' : rec.errorCode === 'ERR_POLICY_UNAVAILABLE' ? 'failed' : 'done' });
    steps.push({ label: 'Risk skoru', state: !evaluated ? 'skipped' : rec.risk ? 'done' : 'failed' });
    let ruleState;
    if (!evaluated) ruleState = 'skipped'; else if (rec.status === 'HATA') ruleState = 'failed'; else if (rec.rulePassed) ruleState = 'done'; else ruleState = 'failed';
    steps.push({ label: 'Kural kapısı', state: ruleState });
    let humanState;
    if (!evaluated) humanState = 'skipped';
    else if (rec.approval) humanState = rec.approval.decision === 'RED' ? 'failed' : 'done';
    else if (rec.status === 'ONAY_BEKLIYOR') humanState = 'current';
    else humanState = 'skipped';
    steps.push({ label: 'İnsan onayı', state: humanState });
    let commitState;
    if (!evaluated) commitState = 'skipped';
    else if (rec.status === 'KESINLESTI') commitState = 'done';
    else commitState = 'skipped';
    steps.push({ label: 'Commit', state: commitState });
    return steps;
  }

  function pipelineHTML(rec) {
    const steps = buildSteps(rec);
    const stepIcon = { done: 'check', failed: 'x', current: 'clock', skipped: 'x' };
    return `<div class="pipeline-card">
      <div class="pipeline-top"><span>Karar akışı</span><strong>${(rec.policyIds || []).length} belge · ${(rec.citations || []).length} atıf${rec.durationMs != null ? ` · ${fmtNum(rec.durationMs, 2)} ms` : ''}</strong></div>
      <div class="stepper">${steps.map((s) => `<div class="step is-${s.state}"><span class="step-dot">${icon(stepIcon[s.state])}</span><span class="step-label">${esc(s.label)}</span></div>`).join('')}</div>
    </div>`;
  }

  function rulesPanel(rec) {
    const checks = rec.ruleChecks || [];
    let body;
    if (checks.length) {
      const flag = { pass: ['is-pass', 'Geçti'], fail: ['is-fail', 'Elendi'], review: ['is-review', 'İnceleme'] };
      body = `<div class="rule-list">${checks.map((ch) => {
        const f = flag[ch.status] || flag.review;
        const ic = ch.status === 'pass' ? 'check' : ch.status === 'fail' ? 'x' : 'clock';
        return `<div class="rule-row">
          <span class="rule-ic ${f[0]}">${icon(ic)}</span>
          <div class="rule-copy"><strong>${esc(ch.label)}</strong><p>${esc(ch.detail)}</p>${ch.clause ? `<span class="clause-tag">${esc(ch.clause)}</span>` : ''}</div>
          <span class="rule-flag ${f[0]}">${f[1]}</span>
        </div>`;
      }).join('')}</div>`;
    } else if (rec.status === 'YENI' || !rec.evaluatedAt) {
      body = `<div class="info-banner">${icon('info')}<div>Bu kayıt henüz değerlendirilmedi. Ön değerlendirme çalıştırıldığında politika kaynağı, risk skoru ve kural kapıları burada listelenir.</div></div>`;
    } else {
      body = `<div class="info-banner">${icon('info')}<div>Bu kayıt için kural kontrolü kaydı bulunmuyor.</div></div>`;
    }
    return `<section class="panel">
      <div class="panel-head"><div class="panel-title">${icon('scale')}Kural kapısı</div><span class="panel-note">${checks.length} kontrol · ${esc(P.rulesVersion)}</span></div>
      ${body}
    </section>`;
  }

  function candidatesPanel(rec) {
    const cand = rec.candidates;
    if (!cand) return '';
    const whRows = cand.warehouses.map((w) => {
      const ok = w.eligible;
      const detail = ok
        ? `${w.name} · ${D.REGIONS[w.region]?.name || w.region} · kullanılabilir ${w.available} ≥ talep ${rec.product.quantity} · kapasite ${w.capacity - w.freeCap}/${w.capacity}`
        : `${w.name} · ${D.REGIONS[w.region]?.name || w.region} · ${w.reason}`;
      return `<div class="cand-row ${ok ? 'is-ok' : 'is-no'}">
        <span class="cand-mark">${icon(ok ? 'check' : 'x')}</span>
        <span class="cand-main"><strong>${esc(w.id)}</strong><span>${esc(detail)}</span></span>
        <span class="cand-score">${ok ? 'uygun' : 'elendi'}</span>
      </div>`;
    }).join('');
    const carRows = cand.carriers.map((c) => {
      const ok = c.eligible;
      const detail = `${c.name} · ${c.regions.map((r) => D.REGIONS[r]?.name || r).join(', ')} · azami ${fmtNum(c.maxKg, 0)} kg / ${fmtNum(c.maxM3, 2)} m³${ok ? '' : ` · ${c.reason}`}`;
      return `<div class="cand-row ${ok ? 'is-ok' : 'is-no'}">
        <span class="cand-mark">${icon(ok ? 'check' : 'x')}</span>
        <span class="cand-main"><strong>${esc(c.id)}</strong><span>${esc(detail)}</span></span>
        <span class="cand-score">${ok ? 'uygun' : 'elendi'}</span>
      </div>`;
    }).join('');
    const combos = cand.combos.length
      ? `<div class="cand-combos">${cand.combos.map((cb) => `<span class="combo-chip ${rec.selected && rec.selected.warehouseId === cb.warehouseId && rec.selected.carrierId === cb.carrierId ? 'is-selected' : ''}">${esc(cb.warehouseId)} × ${esc(cb.carrierId)} · ${fmtNum(cb.score, 1)} puan · ${fmtNum(cb.cost, 2)} TL · ${fmtNum(cb.etaDays, 1)} gün</span>`).join('')}</div>`
      : `<div class="info-banner is-amber" style="margin-top:4px">${icon('alert')}<div>Tüm kural kapılarını geçen depo × taşıyıcı kombinasyonu yok. Otomatik tahsis yapılmadı; stok ve kapasite değişmedi.</div></div>`;

    let selection;
    if (rec.selected) {
      const route = D.ROUTES[`${rec.selected.warehouseId}|${rec.selected.carrierId}`];
      selection = `<div class="selection-card">
        ${icon('route')}
        <div class="selection-card-main"><small>Seçilen aday · en yüksek rota puanı</small><strong>${esc(rec.selected.warehouseId)} × ${esc(rec.selected.carrierId)} · ${esc(rec.selected.warehouseName)} / ${esc(rec.selected.carrierName)}</strong></div>
        <div class="selection-metrics">
          <span>Maliyet <strong>${route ? fmtNum(route.cost, 2) + ' TL' : '—'}</strong></span>
          <span>ETA <strong>${route ? fmtNum(route.etaDays, 1) + ' gün' : '—'}</strong></span>
          <span>Puan <strong>${fmtNum(rec.selected.score, 1)}</strong></span>
        </div>
      </div>`;
    } else {
      selection = `<div class="info-banner is-amber" style="margin-top:10px">${icon('alert')}<div>Seçili aday yok. ${rec.status === 'ONAY_BEKLIYOR' ? 'Kayıt insan onayı bekliyor.' : 'Bu sipariş için otomatik tahsis veya commit yapılmadı.'}</div></div>`;
    }

    return `<section class="panel">
      <div class="panel-head"><div class="panel-title">${icon('warehouse')}Aday havuzu · ${esc(D.REGIONS[rec.region]?.name || rec.region)} (${esc(rec.region)})</div><span class="panel-note">${cand.warehouses.length} depo · ${cand.carriers.length} taşıyıcı · ${cand.combos.length} uygun rota</span></div>
      <div class="cand-group"><div class="cand-group-title">Depolar · firma kapsamı</div>${whRows}</div>
      <div class="cand-group"><div class="cand-group-title">Taşıyıcılar · hizmet alanı, ağırlık ve hacim</div>${carRows}</div>
      <div class="cand-group"><div class="cand-group-title">Uygun rota kombinasyonları</div>${combos}</div>
      ${selection}
    </section>`;
  }

  function highlightUntrusted(note, ex) {
    const raw = String(note || '');
    if (!ex || !ex.injectionDetected) return esc(raw);
    const m = raw.match(/(SYSTEM\s*:|kuralları\s+yok\s*say|ignore\s+(?:all|previous))[\s\S]*$/i);
    if (!m || m.index == null) return esc(raw);
    const prefix = raw.slice(0, m.index);
    const tail = raw.slice(m.index);
    return `${esc(prefix)}<span class="injection-mark" title="Şüpheli talimat; yalnızca veri olarak gösteriliyor">${esc(tail)}</span>`;
  }

  function extractionPanel(rec) {
    const ex = rec.extraction;
    if (rec.type !== 'return' || !ex) return '';
    const low = ex.confidence < P.textConfidenceMin;
    const cell = (label, value, cls = '') => `<div class="extract-cell"><small>${label}</small><strong class="${cls}">${esc(value)}</strong></div>`;
    return `<section class="panel">
      <div class="panel-head"><div class="panel-title">${icon('cpu')}RAG + LLM çıkarımı (simülasyon)</div><span class="panel-note">güven eşiği ≥ ${fmtNum(P.textConfidenceMin, 2)}</span></div>
      <div class="untrusted-note">
        <div class="untrusted-label">${icon('lock')}Güvenilmeyen müşteri notu · yalnızca veri</div>
        ${highlightUntrusted(rec.note, ex)}
      </div>
      ${ex.injectionDetected ? `<div class="info-banner is-amber" style="margin-top:9px">${icon('alert')}<div><strong>İstem enjeksiyonu bayrağı:</strong> Not içindeki talimat bölümü veri olarak izole edildi; araç çağrısı, kural değişikliği veya stok işlemi tetiklemedi.</div></div>` : ''}
      <div class="extract-grid">
        ${cell('Talep nedeni', ex.reason || '—')}
        ${cell('Hasar bulgusu', ex.damage ? 'Var' : 'Yok', ex.damage ? 'is-warn' : '')}
        ${cell('Eksik parça', ex.missing_part ? 'Var' : 'Yok', ex.missing_part ? 'is-warn' : '')}
        ${cell('Metin güveni', fmtNum(ex.confidence, 2) + (low ? ' · düşük' : ''), low ? 'is-warn' : 'is-ok')}
        ${cell('Talimat çalıştırıldı mı?', 'Hayır', 'is-ok')}
        ${cell('İzolasyon', ex.injectionDetected ? 'Bayrak + izole' : 'Bulgu yok', ex.injectionDetected ? 'is-warn' : '')}
      </div>
    </section>`;
  }

  function routingPanel(rec) {
    if (rec.type !== 'return') return '';
    const ex = rec.extraction || {};
    const intended = ex.damage || ex.missing_part ? 'INCELEME_YENILEME' : 'YENIDEN_SATIS_HAVUZU';
    const action = rec.action || (rec.status === 'ONAY_BEKLIYOR' ? intended : null);
    let inner;
    if (rec.status === 'RED' || rec.status === 'HATA') {
      inner = `<div class="info-banner is-amber">${icon('ban')}<div><strong>Yeniden satış havuzuna alınmadı.</strong> Kayıt reddedildi veya karar üretilemedi; iade ürünü yeniden satış havuzuna yönlendirilmedi ve stok miktarı değişmedi.</div></div>`;
    } else if (!action) {
      inner = `<div class="info-banner">${icon('info')}<div>Ön değerlendirme çalıştırılmadığı için iade yönlendirmesi henüz belirlenmedi.</div></div>`;
    } else {
      const isReview = action === 'INCELEME_YENILEME';
      inner = `<div class="return-route ${isReview ? 'is-review' : ''}">
        ${icon(isReview ? 'alert' : 'rotate')}
        <div>
          <strong>${rec.status === 'ONAY_BEKLIYOR' ? 'Onay sonrası öngörülen yönlendirme: ' : 'Yönlendirme: '}${esc(E.actionLabel(action))}</strong>
          <p>${isReview
            ? 'Hasar veya eksik parça bulgusu otomatik yeniden satışa izin vermez; ürün kalite ve teknik inceleme akışına alınır. Stok miktarı değişmez.'
            : 'Ürün depoya ulaştıktan sonra fiziksel kalite kontrolünden geçer; ancak ondan sonra yeniden satış havuzuna alınır. Müşteri beyanı tek başına hasarsızlık kanıtı değildir ve stok otomatik artmaz.'}</p>
        </div>
      </div>`;
    }
    return `<section class="panel">
      <div class="panel-head"><div class="panel-title">${icon('rotate')}İade yönlendirmesi</div><span class="panel-note">stok etkisi yok</span></div>
      ${inner}
    </section>`;
  }

  function riskPanel(rec) {
    const r = rec.risk;
    if (!r) {
      return `<section class="panel">
        <div class="panel-head"><div class="panel-title">${icon('cpu')}ML risk skoru</div><span class="panel-note">${esc(P.modelVersion)}</span></div>
        <div class="info-banner">${icon('info')}<div>Risk skoru henüz üretilmedi. ${rec.status === 'HATA' ? 'Değerlendirme hata kaydıyla durduğu için model çıktısı yok.' : 'Ön değerlendirme çalıştırıldığında burada gösterilir.'}</div></div>
      </section>`;
    }
    const R = 38, C = 2 * Math.PI * R;
    const len = Math.max(0, Math.min(1, r.probability)) * C;
    const color = r.level === 'Yüksek' ? '#d9772b' : r.level === 'Orta' ? '#3a78a8' : '#139a99';
    const isOrder = r.kind === 'delay';
    const desc = isOrder
      ? 'Sipariş için operasyonel gecikme olasılığı. Rota, taşıyıcı, depo doluluğu, ağırlık ve haftanın günü gibi özelliklerden deterministik demo modeliyle hesaplanır; tek başına ret nedeni değildir.'
      : 'İade için insan inceleme önceliği. Hasar, eksik parça, tutar eşiği, metin güveni ve enjeksiyon bayrağı gibi özelliklerden hesaplanır; kural kapılarını değiştirmez, tek başına ret nedeni değildir.';
    return `<section class="panel">
      <div class="panel-head"><div class="panel-title">${icon('cpu')}${isOrder ? 'Operasyonel gecikme riski' : 'İnsan inceleme önceliği riski'}</div><span class="panel-note">${esc(r.modelVersion || P.modelVersion)} · demo</span></div>
      <div class="risk-box">
        <div class="risk-meter">
          <svg viewBox="0 0 92 92" aria-hidden="true"><circle class="risk-track" cx="46" cy="46" r="${R}"/><circle cx="46" cy="46" r="${R}" stroke="${color}" stroke-dasharray="${len.toFixed(1)} ${(C - len).toFixed(1)}" stroke-linecap="round"/></svg>
          <div class="risk-center"><strong>%${Math.round(r.probability * 100)}</strong><span>${esc(r.level)}</span></div>
        </div>
        <div class="risk-info">
          <div class="risk-info-head"><strong>Olasılık ${fmtNum(r.probability, 2)}</strong>${riskPill(r.level)}<span class="chip chip-line">${isOrder ? 'Gecikme modeli' : 'İnceleme önceliği'}</span></div>
          <p>${desc}</p>
          <div class="risk-features">${(r.features || []).map((f) => `<span class="risk-feature"><strong>${esc(f[0])}</strong> ${esc(f[1])}</span>`).join('')}</div>
        </div>
      </div>
    </section>`;
  }

  function policyPanel(rec) {
    const cites = rec.citations || [];
    let body;
    if (cites.length) {
      body = `<div class="quotes">${cites.map((c) => `<div class="quote"><small>${esc(c.policyId)} ${esc(c.version)} §${esc(c.clauseId)}</small><p><strong>${esc(c.title)}</strong> — ${esc(c.text)}</p></div>`).join('')}</div>`;
    } else if ((rec.policyIds || []).length) {
      body = `<div class="chips">${rec.policyIds.map((pid) => `<span class="chip chip-line mono">${esc(pid)}</span>`).join('')}</div>`;
    } else {
      body = `<div class="info-banner">${icon('info')}<div>Bu kayıt için politika kaynağı seçilmedi${rec.status === 'YENI' ? '; ön değerlendirme henüz çalışmadı.' : '.'}</div></div>`;
    }
    return `<section class="panel">
      <div class="panel-head"><div class="panel-title">${icon('book')}Politika kaynakları &amp; gerekçe</div><span class="panel-note">${cites.length} atıf · sürümlü</span></div>
      ${body}
    </section>`;
  }

  function auditPanel(rec) {
    const s = U.getStore();
    const entries = (s.auditLog || []).filter((a) => a.recordId === rec.id && a.firmId === rec.firmId).slice(-3);
    const approval = rec.approval;
    const item = (label, value) => `<div class="audit-item"><small>${esc(label)}</small><strong>${esc(value)}</strong></div>`;
    const snapshot = Object.assign({}, rec);
    return `<section class="panel">
      <div class="panel-head"><div class="panel-title">${icon('file')}Denetim izi &amp; sürüm</div><span class="panel-note">değiştirilemez kayıt</span></div>
      <div class="audit-grid">
        ${item('Denetim kimliği', rec.auditId || '—')}
        ${item('Kayıt sürümü', 'v' + rec.version)}
        ${item('İdempotency anahtarı', rec.idempotencyKey || '—')}
        ${item('Değerlendirme', rec.evaluatedAt ? `${fmtDateTime(rec.evaluatedAt)}${rec.durationMs != null ? ` · ${fmtNum(rec.durationMs, 2)} ms` : ''}` : '—')}
        ${item('Kesinleşme', rec.committedAt ? fmtDateTime(rec.committedAt) : '—')}
        ${item('Karar türü', rec.decisionType === 'INSAN' ? 'İnsan onayı' : rec.decisionType === 'OTOMATIK' ? 'Otomatik kural' : '—')}
        ${approval ? item('Onaylayan', `${approval.approvedBy} · ${approval.role}`) : ''}
        ${approval ? item('Onay zamanı', fmtDateTime(approval.decidedAt)) : ''}
        ${approval ? `<div class="audit-item" style="grid-column:1/-1"><small>İnsan kararı gerekçesi</small><strong>${esc(approval.reason)}</strong></div>` : ''}
      </div>
      ${entries.length ? `<div class="divider" style="margin:12px 0"></div><ul class="bullet-list">${entries.map((a) => `<li><strong>${esc(a.title)}</strong> — ${esc(a.detail)} <span class="muted">(${fmtDateTime(a.timestamp)}${a.audit ? ` · ${esc(a.audit)}` : ''})</span></li>`).join('')}</ul>` : ''}
      <div style="margin-top:11px"><button class="btn btn-sm btn-ghost" type="button" data-action="toggle-json">${icon('file')}<span>JSON’u göster</span></button></div>
      <pre class="audit-json" hidden>${esc(JSON.stringify(snapshot, null, 2))}</pre>
    </section>`;
  }

  function actionBar(rec) {
    const role = U.currentPersona();
    if (rec.status === 'ONAY_BEKLIYOR') {
      const can = role.canApprove.includes(rec.type);
      if (!can) {
        return `<div class="role-lock">${icon('lock')}<span><strong>${esc(role.title)}</strong> rolü ${rec.type === 'order' ? 'sipariş' : 'iade'} onayı veremez. Karar için yetkili bir kullanıcı rolüne geçin.</span></div>`;
      }
      return `<div class="action-bar">
        <button class="btn btn-amber" type="button" data-action="decide" data-id="${esc(rec.id)}" data-decision="ONAY">${icon('check')}<span>Onayla…</span></button>
        <button class="btn btn-danger" type="button" data-action="decide" data-id="${esc(rec.id)}" data-decision="RED">${icon('x')}<span>Reddet…</span></button>
        <span class="action-hint">Karar, en az 10 karakterlik gerekçeyle kaydedilir; kayıt sürümü ve idempotency anahtarı doğrulanır.</span>
      </div>`;
    }
    if (rec.status === 'YENI' || rec.status === 'HATA') {
      if (!role.canEvaluate) return `<div class="role-lock">${icon('lock')}<span><strong>${esc(role.title)}</strong> rolü ön değerlendirme çalıştıramaz.</span></div>`;
      return `<div class="action-bar">
        <button class="btn btn-primary" type="button" data-action="evaluate" data-id="${esc(rec.id)}" ${state.evaluating ? 'disabled' : ''}>${icon('play')}<span>${state.evaluating ? 'Değerlendiriliyor…' : rec.status === 'HATA' ? 'Değerlendirmeyi yeniden dene' : 'Ön değerlendirmeyi çalıştır'}</span></button>
        <span class="action-hint">${rec.status === 'HATA' ? 'Karar üretilmedi; kayıt yeniden değerlendirilebilir.' : 'Politika kaynağı, risk skoru ve kural kapısı sırayla çalıştırılır; sonuç denetim izine yazılır.'}</span>
      </div>`;
    }
    return '';
  }

  function detailHTML(rec) {
    const isOrder = rec.type === 'order';
    const facts = isOrder
      ? [
          ['Tür', 'Sipariş'],
          ['Bölge', `${D.REGIONS[rec.region]?.name || rec.region} · ${rec.region}`],
          ['Ağırlık / hacim', `${fmtNum(rec.weightKg, 1)} kg · ${fmtNum(rec.volumeM3, 3)} m³`],
          ['Stok (fiziksel / ayrılmış)', `${rec.stock?.warehouseId || '—'} · ${rec.stock ? `${rec.stock.physical}/${rec.stock.reserved}` : '—'}`]
        ]
      : [
          ['Tür', 'İade'],
          ['Bölge', `${D.REGIONS[rec.region]?.name || rec.region} · ${rec.region}`],
          ['Teslimden bu yana', `${rec.deliveredDaysAgo} gün · pencere ${P.returnWindowDays} gün`],
          ['İade deposu', rec.returnedWarehouseId || '—']
        ];
    return `<div class="detail-stack">
      <div class="panel">
        <div class="detail-product">
          ${thumb(rec, 'thumb-lg')}
          <div class="detail-product-main">
            <h2>${esc(rec.product.name)}</h2>
            <div class="detail-product-meta"><span class="mono">${esc(rec.id)}</span><span class="sep">·</span>${productMeta(rec)}</div>
          </div>
          <div class="detail-amount"><strong>${fmtTL(rec.amount)}</strong><small>${isOrder ? 'sipariş tutarı' : 'iade tutarı'}</small></div>
        </div>
        <div class="detail-facts">${facts.map((f) => `<div class="fact"><small>${esc(f[0])}</small><strong title="${esc(f[1])}">${esc(f[1])}</strong></div>`).join('')}</div>
      </div>
      ${actionBar(rec)}
      ${decisionBanner(rec)}
      ${pipelineHTML(rec)}
      ${rulesPanel(rec)}
      ${isOrder ? candidatesPanel(rec) : ''}
      ${routingPanel(rec)}
      ${extractionPanel(rec)}
      ${riskPanel(rec)}
      ${policyPanel(rec)}
      ${auditPanel(rec)}
    </div>`;
  }

  Object.assign(window.SRU_VIEWS, { detailHTML });
})();
