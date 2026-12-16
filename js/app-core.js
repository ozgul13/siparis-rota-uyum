/* SiparişRota Uyum — Uygulama çekirdeği: durum, yönlendirme, çekmece, modal, eylemler */
(function () {
  'use strict';

  const D = window.SRU_DATA;
  const E = window.SRU_ENGINE;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const STORE_KEY = 'sru_demo_store_v2';
  const PREFS_KEY = 'sru_demo_prefs_v1';
  const P = D.RULE_PARAMS;

  const VIEW_META = {
    overview: { crumb: 'Genel Bakış', title: 'Operasyon Merkezi' },
    queue: { crumb: 'Kayıt Kuyruğu', title: 'Kayıt Kuyruğu' },
    approvals: { crumb: 'Onay Kuyruğu', title: 'İnsan Onayı Kuyruğu' },
    policies: { crumb: 'Politikalar', title: 'Politika Merkezi' },
    tests: { crumb: 'Test Merkezi', title: 'Test Merkezi' },
    architecture: { crumb: 'Mimari & Kurallar', title: 'Mimari & Kurallar' }
  };

  const state = {
    firmId: 'F-01', personaId: 'yonetici', view: 'overview',
    queueFilter: 'all', queueQuery: '',
    approvalSelectedId: null, drawerRecordId: null,
    modal: null, modalSubmitting: false,
    testResults: null, testsRunAt: null, testOpen: 'T01', testRunning: false,
    archTab: 'diagram', archNode: 'orchestrator', evaluating: false, sidebarOpen: false
  };

  let store = null;
  let searchTimer = null;

  /* ---------- Yardımcılar ---------- */
  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function icon(name, cls = '') {
    return `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  }
  function fmtTL(n) { return E.fmtTL(n); }
  function fmtNum(n, digits = 2) { return E.fmtNum(n, digits); }
  function fmtDate(iso) { return E.fmtDate(iso); }
  function fmtDateTime(iso) { return E.fmtDateTime(iso); }
  function fmtTime(iso) { return E.fmtTime(iso); }
  function currentPersona() { return D.PERSONAS.find((p) => p.id === state.personaId) || D.PERSONAS[0]; }
  function currentFirm() { return D.FIRMS[state.firmId] || D.FIRMS['F-01']; }
  function currentRecord(id) {
    const rec = store && store.records[id];
    return rec && rec.firmId === state.firmId ? rec : null;
  }
  function scoped() { return E.getScopedRecords(store, state.firmId); }
  function pendingSorted() {
    return scoped().filter((r) => r.status === 'ONAY_BEKLIYOR')
      .sort((a, b) => (b.risk?.probability || 0) - (a.risk?.probability || 0) || a.id.localeCompare(b.id));
  }
  function countsFor(records) {
    const c = { total: records.length, auto: 0, human: 0, pending: 0, rejected: 0, error: 0, fresh: 0, finalized: 0 };
    records.forEach((r) => {
      if (r.status === 'KESINLESTI') { c.finalized++; if (r.decisionType === 'INSAN') c.human++; else c.auto++; }
      else if (r.status === 'ONAY_BEKLIYOR') c.pending++;
      else if (r.status === 'RED') c.rejected++;
      else if (r.status === 'HATA') c.error++;
      else c.fresh++;
    });
    return c;
  }
  function categoryClass(cat) { return cat === 'Elektronik' ? 'cat-elektronik' : cat === 'Giyim' ? 'cat-giyim' : 'cat-ev'; }
  function thumb(rec, extra = '') {
    return `<span class="thumb ${categoryClass(rec.product.category)} ${extra}" aria-hidden="true">${icon(rec.product.icon)}</span>`;
  }
  function productMeta(rec) {
    const bits = [esc(rec.product.brand), esc(rec.product.category), esc(rec.product.variant), `${rec.product.quantity} adet`];
    return bits.join('<span class="sep">·</span>');
  }
  function statusPill(rec) {
    if (rec.status === 'KESINLESTI') return `<span class="pill pill-teal"><span class="dot"></span>${rec.decisionType === 'INSAN' ? 'İnsan onayıyla kesinleşti' : 'Otomatik kesinleşti'}</span>`;
    if (rec.status === 'ONAY_BEKLIYOR') return `<span class="pill pill-amber"><span class="dot"></span>Onay bekliyor</span>`;
    if (rec.status === 'RED') return `<span class="pill pill-red"><span class="dot"></span>Reddedildi</span>`;
    if (rec.status === 'HATA') return `<span class="pill pill-red"><span class="dot"></span>Hata · karar yok</span>`;
    return `<span class="pill pill-slate"><span class="dot"></span>Yeni · bekliyor</span>`;
  }
  function shortStatusPill(rec) {
    if (rec.status === 'KESINLESTI') return `<span class="pill pill-teal"><span class="dot"></span>Kesinleşti</span>`;
    if (rec.status === 'ONAY_BEKLIYOR') return `<span class="pill pill-amber"><span class="dot"></span>Onay bekliyor</span>`;
    if (rec.status === 'RED') return `<span class="pill pill-red"><span class="dot"></span>Reddedildi</span>`;
    if (rec.status === 'HATA') return `<span class="pill pill-red"><span class="dot"></span>Hata</span>`;
    return `<span class="pill pill-slate"><span class="dot"></span>Yeni</span>`;
  }
  function typeLabel(rec, withIcon = true) {
    const isOrder = rec.type === 'order';
    return `<span class="type-tag ${isOrder ? 'type-order' : 'type-return'}">${withIcon ? icon(isOrder ? 'truck' : 'rotate') : ''}${isOrder ? 'Sipariş' : 'İade'}</span>`;
  }
  function riskPill(level, probability) {
    const cls = level === 'Yüksek' ? 'pill-amber' : level === 'Orta' ? 'pill-blue' : 'pill-slate';
    return `<span class="pill ${cls}">${probability != null ? `${Math.round(probability * 100)}% · ` : ''}${esc(level || '—')}</span>`;
  }
  function reviewChips(reasons, max = 9) {
    return `<span class="chips">${(reasons || []).slice(0, max).map((r) => `<span class="chip chip-amber">${esc(r.label)}</span>`).join('')}</span>`;
  }
  function filterMatch(rec, filter) {
    if (filter === 'order') return rec.type === 'order';
    if (filter === 'return') return rec.type === 'return';
    if (filter === 'pending') return rec.status === 'ONAY_BEKLIYOR';
    if (filter === 'finalized') return rec.status === 'KESINLESTI';
    if (filter === 'rejected') return rec.status === 'RED';
    if (filter === 'new') return rec.status === 'YENI' || rec.status === 'HATA';
    return true;
  }

  /* ---------- Kalıcılık ---------- */
  function saveStore() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (err) { /* depolama kapalıysa oturum bellekte sürer */ }
  }
  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify({ firmId: state.firmId, personaId: state.personaId })); } catch (err) { /* yoksay */ }
  }
  async function loadBoot() {
    let restored = null;
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.schema === 'sru-demo-store-v2' && parsed.records && parsed.auditLog && parsed.warehouses) restored = parsed;
      }
    } catch (err) { restored = null; }
    store = restored || await E.seedStore(new Date());
    if (!restored) saveStore();
    try {
      const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
      if (prefs && D.FIRMS[prefs.firmId]) state.firmId = prefs.firmId;
      if (prefs && D.PERSONAS.some((p) => p.id === prefs.personaId)) state.personaId = prefs.personaId;
    } catch (err) { /* varsayılanlar */ }
  }

  /* ---------- Bildirim ---------- */
  function toast(title, text = '', type = 'ok') {
    const root = $('#toastRoot');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast${type === 'error' ? ' is-error' : ''}`;
    el.setAttribute('role', 'status');
    el.innerHTML = `<span class="toast-icon">${icon(type === 'error' ? 'alert' : 'check')}</span><div><strong>${esc(title)}</strong>${text ? `<span>${esc(text)}</span>` : ''}</div>`;
    root.appendChild(el);
    setTimeout(() => { el.classList.add('is-out'); setTimeout(() => el.remove(), 240); }, 4800);
  }

  /* ---------- Gövde kaydırma ---------- */
  function lockBody() { document.body.classList.add('no-scroll'); }
  function unlockBodyIfNeeded() {
    if (!state.modal && !state.drawerRecordId) document.body.classList.remove('no-scroll');
  }

  /* ---------- Popover menüler ---------- */
  function closePopovers() {
    $$('.popover').forEach((p) => { p.hidden = true; });
    $$('[aria-haspopup="menu"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }
  function openFirmMenu() {
    const menu = $('#firmMenu');
    menu.innerHTML = `<div class="popover-head">Firma oturumu · tenant</div>` + Object.values(D.FIRMS).map((f) => `
      <button class="menu-item ${state.firmId === f.id ? 'is-active' : ''}" type="button" role="menuitem" data-action="set-firm" data-id="${f.id}">
        <span class="firm-dot" style="background:${f.color}">${f.id.slice(-2)}</span>
        <span><strong>${esc(f.name)}</strong><small>${f.id} · ${esc(f.legal)} · Sentetik firma</small></span>
        ${state.firmId === f.id ? icon('check', 'menu-check') : ''}
      </button>`).join('') + `<div class="popover-note">Her kayıt yalnızca kendi firmasının oturumunda görünür. F-02 kapsamındaki kayıtlar F-01 oturumunda listelenmez ve okunamaz.</div>`;
    menu.hidden = false;
    $('#firmBtn').setAttribute('aria-expanded', 'true');
  }
  function openRoleMenu() {
    const menu = $('#roleMenu');
    menu.innerHTML = `<div class="popover-head">Kullanıcı rolü · yetki</div>` + D.PERSONAS.map((p) => `
      <button class="menu-item ${state.personaId === p.id ? 'is-active' : ''}" type="button" role="menuitem" data-action="set-role" data-id="${p.id}">
        <span class="menu-avatar ${p.id === 'operasyon' ? 'av-2' : p.id === 'iade' ? 'av-3' : ''}">${esc(p.initials)}</span>
        <span><strong>${esc(p.name)} · ${esc(p.short)}</strong><small>${esc(p.title)} — ${esc(p.description)}</small></span>
        ${state.personaId === p.id ? icon('check', 'menu-check') : ''}
      </button>`).join('') + `<div class="popover-note">Onay yetkisi rol ve kayıt türüne göre denetlenir: yönetici sipariş + iade, iade uzmanı yalnızca iade kararlarını onaylayabilir; operasyon uzmanı değerlendirme yapar, insan onayı veremez.</div>`;
    menu.hidden = false;
    $('#roleBtn').setAttribute('aria-expanded', 'true');
  }
  function toggleFirmMenu() { const wasOpen = !$('#firmMenu').hidden; closePopovers(); if (!wasOpen) openFirmMenu(); }
  function toggleRoleMenu() { const wasOpen = !$('#roleMenu').hidden; closePopovers(); if (!wasOpen) openRoleMenu(); }

  /* ---------- Kabuk güncelleme ve render ---------- */
  function updateChrome() {
    const firm = currentFirm(), persona = currentPersona();
    const recs = scoped(), c = countsFor(recs);
    $('#firmBtnLabel').textContent = `${firm.id} · ${firm.name}`;
    $('#roleBtnName').textContent = persona.name;
    $('#roleBtnTitle').textContent = persona.title;
    $('#roleAvatar').textContent = persona.initials;
    $('#pageEyebrow').textContent = `${firm.id} · ${firm.name.toLocaleUpperCase('tr-TR')}`;
    $('#pageCrumb').textContent = VIEW_META[state.view].crumb;
    $('#navQueueCount').textContent = String(c.total);
    const np = $('#navPendingCount');
    np.textContent = String(c.pending);
    np.hidden = c.pending === 0;
    const dot = $('#navTestDot');
    const allPassed = Array.isArray(state.testResults) && state.testResults.length > 0 && state.testResults.every((t) => t.passed);
    dot.classList.toggle('is-done', allPassed);
    dot.title = !state.testResults ? 'Testler henüz çalıştırılmadı' : `${state.testResults.filter((t) => t.passed).length}/${state.testResults.length} test başarılı`;
    $$('#nav .nav-item').forEach((b) => b.classList.toggle('is-active', b.dataset.view === state.view));
    document.title = `${VIEW_META[state.view].title} · SiparişRota Uyum`;
  }
  function renderApp() {
    updateChrome();
    const view = window.SRU_VIEWS && window.SRU_VIEWS[state.view];
    const root = $('#view');
    if (!view) { root.innerHTML = '<div class="empty">Görünüm yüklenemedi.</div>'; return; }
    root.innerHTML = view();
  }
  function navigate(view, opts = {}) {
    if (!VIEW_META[view]) view = 'overview';
    closePopovers();
    if (state.drawerRecordId) closeDrawer();
    if (state.view !== view) window.scrollTo(0, 0);
    state.view = view;
    if (opts.filter) state.queueFilter = opts.filter;
    if (opts.recordId) state.approvalSelectedId = opts.recordId;
    if (opts.archTab) state.archTab = opts.archTab;
    if (opts.archNode) state.archNode = opts.archNode;
    closeSidebar();
    renderApp();
    try { history.replaceState(null, '', `#${view}`); } catch (err) { /* file protokolünde yoksay */ }
  }
  function openSidebar() { state.sidebarOpen = true; $('#sidebar').classList.add('is-open'); $('#sidebarScrim').classList.add('is-open'); lockBody(); }
  function closeSidebar() { if (!state.sidebarOpen) return; state.sidebarOpen = false; $('#sidebar').classList.remove('is-open'); $('#sidebarScrim').classList.remove('is-open'); unlockBodyIfNeeded(); }

  function setFirm(id) {
    if (!D.FIRMS[id]) return;
    const changed = id !== state.firmId;
    state.firmId = id; state.queueFilter = 'all'; state.queueQuery = '';
    state.approvalSelectedId = null; closeDrawer(); closePopovers(); savePrefs();
    navigate('overview');
    if (changed) {
      const f = D.FIRMS[id];
      toast(`${f.id} · ${f.name} oturumu`, id === 'F-02' ? 'Yalnızca F-02 kapsamındaki 1 sentetik kayıt görünür. F-01 verileri tenant filtresiyle gizlenir.' : 'F-01 kapsamındaki 11 sentetik kayıt görünür. F-02 kapsamı okunamaz ve listelenmez.');
    }
  }
  function setRole(id) {
    const p = D.PERSONAS.find((x) => x.id === id);
    if (!p) return;
    state.personaId = id; savePrefs(); closePopovers(); renderApp();
    const powers = p.canApprove.length === 2 ? 'Sipariş ve iade onaylarına yetkili.' : p.canApprove.length === 1 ? 'Yalnızca iade kararlarını onaylayabilir; sipariş onayları kilitli kalır.' : 'Değerlendirme yapabilir; insan onayı veremez.';
    toast(`${p.name} · ${p.short}`, powers);
  }

  /* ---------- Çekmece ---------- */
  function openDrawer(id) {
    const rec = currentRecord(id);
    if (!rec) { toast('Kayıt açılamadı', 'Bu kayıt oturum firmanızın kapsamında değil.', 'error'); return; }
    closePopovers();
    state.drawerRecordId = id;
    renderDrawer();
    lockBody();
  }
  function renderDrawer() {
    const rec = currentRecord(state.drawerRecordId);
    if (!rec) { closeDrawer(); return; }
    const root = $('#drawerRoot');
    root.innerHTML = `<div class="drawer-layer" data-layer="drawer">
      <aside class="drawer" role="dialog" aria-modal="true" aria-label="${esc(rec.id)} inceleme detayı" tabindex="-1">
        <div class="drawer-head">
          <div class="drawer-head-title"><strong>${esc(rec.id)}</strong>${typeLabel(rec, false)}${statusPill(rec)}</div>
          <button class="icon-btn" type="button" data-action="close-drawer" aria-label="İnceleme panelini kapat">${icon('x')}</button>
        </div>
        <div class="drawer-body">${window.SRU_VIEWS.detailHTML(rec)}</div>
      </aside>
    </div>`;
    const drawer = root.querySelector('.drawer');
    if (drawer) setTimeout(() => drawer.focus({ preventScroll: true }), 30);
  }
  function closeDrawer() {
    state.drawerRecordId = null;
    $('#drawerRoot').innerHTML = '';
    unlockBodyIfNeeded();
  }
  function refreshRecords() {
    saveStore();
    renderApp();
    if (state.drawerRecordId) {
      if (currentRecord(state.drawerRecordId)) renderDrawer(); else closeDrawer();
    }
  }

  /* ---------- Modal altyapısı ---------- */
  function closeModal() {
    state.modal = null; state.modalSubmitting = false;
    $('#modalRoot').innerHTML = '';
    unlockBodyIfNeeded();
  }
  function renderDecisionModal() {
    const m = state.modal; if (!m) return;
    const rec = currentRecord(m.recordId); if (!rec) { closeModal(); return; }
    const isApprove = m.decision === 'ONAY';
    const isOrder = rec.type === 'order';
    const role = currentPersona();
    const quick = isApprove
      ? (isOrder
        ? ['Kural kapısı ve politika kaynağı kontrol edildi; sipariş tahsisi onaylandı.', 'Tutar eşiği ve aday uygunluğu yetki kapsamımda doğrulandı.']
        : ['Kural kapısı ve politika kaynağı kontrol edildi; iade kalite sürecine yönlendirildi.', 'Hasar/eksik parça bulgusu kalite incelemesi kaydıyla onaylandı.'])
      : (isOrder
        ? ['Kural kapısı veya kaynak yetersizliği nedeniyle sipariş tahsisi uygun değil.', 'İnsan incelemesi sonucu bu sipariş için tahsis riskli görüldü.']
        : ['Politika kapsamı ve kanıtlar iade için yeterli değil.', 'Hasar/eksik parça veya belirsizlik nedeniyle iade reddedildi.']);
    const hint = !isApprove
      ? 'Bu işlem kaydı reddeder; stok ve kapasite değişmez. Gerekçe audit kaydına yazılır.'
      : isOrder
        ? 'Onay commit anında stok ve kapasiteyi yeniden doğrular. Koşul bozulmuşsa işlem geri alınır; stok düşmez.'
        : 'Onayla stok artmaz veya azalmaz. Ürün fiziksel kalite kontrolüne / inceleme akışına yönlendirilir.';
    $('#modalRoot').innerHTML = `<div class="modal-layer" data-layer="modal">
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="decisionModalTitle">
        <div class="modal-head">
          <span class="modal-icon ${isApprove ? '' : 'is-red'}">${icon(isApprove ? 'shield-check' : 'ban')}</span>
          <div><h3 id="decisionModalTitle">${isApprove ? 'İnsan onayını kaydet' : 'Kaydı reddet'}</h3><p>${isApprove ? 'Yüksek tutar veya istisna içeren kayıt yalnızca yetkili kararıyla kesinleşir.' : 'Ret kararı gerekçesiyle birlikte denetim izine işlenir.'}</p></div>
          <button class="modal-close" type="button" data-action="close-modal" aria-label="Pencereyi kapat">${icon('x')}</button>
        </div>
        <form id="decisionForm" novalidate>
          <div class="modal-body">
            <div class="modal-context">${thumb(rec)}<div><strong>${esc(rec.id)} · ${esc(rec.product.name)}</strong><small>${isOrder ? 'Sipariş' : 'İade'} · ${isOrder ? fmtTL(rec.amount) : fmtTL(rec.amount) + ' iade tutarı'} · ${esc(role.name)} (${esc(role.short)})</small></div><span class="modal-context-amt">${fmtTL(rec.amount)}</span></div>
            <div class="info-banner ${isApprove ? '' : 'is-amber'}">${icon('info')}<div>${esc(hint)}</div></div>
            <div class="field">
              <div class="field-row"><label for="decisionReason">Karar gerekçesi <span class="req">*</span></label><span class="field-count" id="reasonCount">0 / 10</span></div>
              <textarea id="decisionReason" class="textarea" maxlength="400" placeholder="Kararın dayanağını kısaca yazın (en az 10 karakter)…"></textarea>
              <div class="quick-reasons">${quick.map((q) => `<button class="quick-reason" type="button" data-quick-reason="${esc(q)}">${esc(q)}</button>`).join('')}</div>
              <p class="field-hint">Gerekçe, onaylayanın adı ve rolü kayıt sürümüyle birlikte audit_id altında saklanır.</p>
            </div>
            <div class="form-error" id="decisionError" hidden>${icon('alert')}<span></span></div>
          </div>
          <div class="modal-foot">
            <button class="btn btn-ghost" type="button" data-action="close-modal">Vazgeç</button>
            <button class="btn ${isApprove ? 'btn-amber' : 'btn-danger'}" id="decisionSubmit" type="submit">${icon(isApprove ? 'check' : 'x')}<span>${isApprove ? 'Onayla ve kesinleştir' : 'Reddet ve kesinleştir'}</span></button>
          </div>
        </form>
      </div>
    </div>`;
    lockBody();
    setTimeout(() => { const ta = $('#decisionReason'); if (ta) ta.focus(); }, 40);
  }
  function openDecisionModal(id, decision) {
    const rec = currentRecord(id);
    if (!rec) return;
    const p = currentPersona();
    if (rec.status !== 'ONAY_BEKLIYOR') { toast('İşlem gerekli değil', 'Kayıt artık onay beklemiyor.', 'error'); return; }
    if (!p.canApprove.includes(rec.type)) {
      toast('Yetki gerekli', `${p.title} rolü ${rec.type === 'order' ? 'sipariş' : 'iade'} onayı veremez. Uygun bir kullanıcı rolüne geçin.`, 'error');
      return;
    }
    if (decision !== 'ONAY' && decision !== 'RED') return;
    closePopovers();
    state.modal = {
      type: 'decision', recordId: id, decision,
      idempotencyKey: `human-${state.firmId}-${id}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
    };
    state.modalSubmitting = false;
    renderDecisionModal();
  }
  function updateReasonCounter() {
    const ta = $('#decisionReason'); const c = $('#reasonCount'); if (!ta || !c) return;
    const len = ta.value.trim().length;
    c.textContent = `${len} / 10`;
    c.classList.toggle('is-ok', len >= 10);
  }
  function showDecisionError(msg) {
    const box = $('#decisionError'); if (!box) return;
    box.hidden = false; const span = box.querySelector('span'); if (span) span.textContent = msg;
  }
  async function submitDecision(e) {
    if (e) e.preventDefault();
    if (!state.modal || state.modal.type !== 'decision' || state.modalSubmitting) return;
    const ta = $('#decisionReason');
    const reason = ta ? ta.value.trim() : '';
    if (reason.length < 10) { showDecisionError('Karar gerekçesi en az 10 karakter olmalıdır. Lütfen dayanağı açıklayın.'); if (ta) ta.focus(); return; }
    const { recordId, decision, idempotencyKey } = state.modal;
    const rec = currentRecord(recordId);
    if (!rec) { showDecisionError('Kayıt artık erişilebilir değil.'); return; }
    state.modalSubmitting = true;
    const submit = $('#decisionSubmit');
    if (submit) { submit.disabled = true; const sp = submit.querySelector('span'); if (sp) sp.textContent = 'Kaydediliyor…'; }
    const p = currentPersona();
    const res = E.decideHuman(store, {
      firmId: state.firmId, recordId, decision, personaId: state.personaId, reason,
      idempotencyKey, expectedVersion: rec.version, now: new Date()
    });
    if (!res.ok) {
      state.modalSubmitting = false;
      if (submit) { submit.disabled = false; const sp = submit.querySelector('span'); if (sp) sp.textContent = decision === 'ONAY' ? 'Onayla ve kesinleştir' : 'Reddet ve kesinleştir'; }
      showDecisionError(res.message || `İşlem tamamlanamadı (${res.errorCode || 'hata'}).`);
      return;
    }
    const updated = store.records[recordId];
    closeModal();
    state.approvalSelectedId = null;
    refreshRecords();
    if (decision === 'ONAY') {
      const detail = updated.type === 'order'
        ? `${updated.selected.warehouseId} × ${updated.selected.carrierId} · stok ${res.remainingStock.physical + updated.product.quantity} → ${res.remainingStock.physical} · denetim ${res.auditId}`
        : `${E.actionLabel(res.action)} · denetim ${res.auditId}`;
      toast(`${rec.id} insan onayıyla kesinleşti`, `${p.name} (${p.short}) · ${detail}`);
    } else {
      toast(`${rec.id} yetkili kararıyla reddedildi`, `${p.name} (${p.short}) · Gerekçe audit kaydına yazıldı${res.auditId ? ' · ' + res.auditId : ''}`);
    }
  }

  /* ---------- Sıfırlama ---------- */
  function openResetModal() {
    closePopovers();
    state.modal = { type: 'reset' }; state.modalSubmitting = false;
    $('#modalRoot').innerHTML = `<div class="modal-layer" data-layer="modal">
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="resetModalTitle">
        <div class="modal-head">
          <span class="modal-icon is-red">${icon('rotate')}</span>
          <div><h3 id="resetModalTitle">Demoyu sıfırla</h3><p>Tüm kararlar, insan onayları, stok değişimleri, denetim izi ve test sonuçları temizlenir. Bu işlem geri alınamaz.</p></div>
          <button class="modal-close" type="button" data-action="close-modal" aria-label="Pencereyi kapat">${icon('x')}</button>
        </div>
        <div class="modal-body">
          <label class="reset-option" for="resetBlank">
            <input type="checkbox" id="resetBlank">
            <span><strong>Kayıtları YENİ durumunda başlat</strong><small>İşaretlerseniz ön değerlendirme otomatik çalışmaz; 12 kaydın tamamı (firma kapsamına göre 11 veya 1) YENİ kalır. Değerlendirmeyi kayıt detayından veya “Tümünü değerlendir” ile elle çalıştırabilirsiniz.</small></span>
          </label>
          <div class="info-banner">${icon('info')}<div>Başlangıç demosu, kayıtları politikaya göre otomatik değerlendirir: 4 otomatik kesinleşen, 4 onay bekleyen, 3 ret (F-01 kapsamı).</div></div>
        </div>
        <div class="modal-foot">
          <button class="btn btn-ghost" type="button" data-action="close-modal">Vazgeç</button>
          <button class="btn btn-danger" id="confirmResetBtn" type="button" data-action="confirm-reset">${icon('rotate')}<span>Demoyu sıfırla</span></button>
        </div>
      </div>
    </div>`;
    lockBody();
    setTimeout(() => { const cb = $('#resetBlank'); if (cb) cb.focus(); }, 40);
  }
  async function performReset() {
    if (state.modalSubmitting) return;
    state.modalSubmitting = true;
    const btn = $('#confirmResetBtn'); if (btn) { btn.disabled = true; const sp = btn.querySelector('span'); if (sp) sp.textContent = 'Sıfırlanıyor…'; }
    const blank = !!($('#resetBlank') && $('#resetBlank').checked);
    closeModal();
    closeDrawer();
    const now = new Date();
    store = blank ? E.createStore(now) : await E.seedStore(now);
    saveStore();
    state.testResults = null; state.testsRunAt = null; state.testOpen = 'T01'; state.testRunning = false;
    state.queueFilter = 'all'; state.queueQuery = ''; state.approvalSelectedId = null; state.drawerRecordId = null;
    state.archTab = 'diagram'; state.archNode = 'orchestrator'; state.evaluating = false;
    state.view = 'overview';
    closePopovers(); closeSidebar(); unlockBodyIfNeeded();
    window.scrollTo(0, 0);
    renderApp();
    try { history.replaceState(null, '', '#overview'); } catch (err) { /* yoksay */ }
    toast('Demo sıfırlandı', blank ? 'Kayıtlar YENİ durumunda. Ön değerlendirmeyi elle çalıştırabilirsiniz.' : 'Başlangıç demosu yüklendi. F-01 kapsamındaki 11 kayıt yeniden değerlendirildi.');
  }

  /* ---------- Değerlendirme eylemleri ---------- */
  function evalToast(rec, res) {
    if (res.status === 'KESINLESTI') {
      if (rec.type === 'order') {
        const before = res.stock.physical + rec.product.quantity;
        toast(`${rec.id} otomatik kesinleşti`, `${rec.selected.warehouseId} × ${rec.selected.carrierId} · stok ${before} → ${res.stock.physical} · denetim ${res.auditId}`);
      } else {
        toast(`${rec.id} otomatik kesinleşti`, `${E.actionLabel(res.action)} · denetim ${res.auditId}`);
      }
    } else if (res.status === 'ONAY_BEKLIYOR') {
      toast(`${rec.id} onay kuyruğuna alındı`, `${(rec.reviewReasons || []).map((r) => r.label).join(' · ')} · ${fmtTL(rec.amount)} · stok kilitlenmedi`);
    } else if (res.status === 'RED') {
      toast(`${rec.id} reddedildi`, `${res.errorCode || 'ERR_CONFLICT_OR_RULE'} · ${E.ruleCodeLabel(res.ruleCode)}`);
    } else {
      toast(`${rec.id} değerlendirilemedi`, `${res.errorCode || 'HATA'} · ${res.message || 'Politika veya veri koşulu sağlanmadı.'}`, 'error');
    }
  }
  async function evaluateRecordUI(id) {
    const rec = currentRecord(id);
    if (!rec) return;
    const p = currentPersona();
    if (!p.canEvaluate) { toast('Yetki yok', 'Bu rol değerlendirme çalıştıramaz.', 'error'); return; }
    if (!['YENI', 'HATA'].includes(rec.status)) return;
    const res = await E.evaluateRecord(store, { firmId: state.firmId, recordId: id, actor: { name: p.name, role: p.title }, now: new Date() });
    const updated = store.records[id];
    saveStore();
    if (res.ok) evalToast(updated, res);
    else toast(`${id} değerlendirilemedi`, `${res.errorCode || 'HATA'} · ${res.message || (res.status === 'HATA' ? 'Politika kaynağı veya veri eksik.' : 'İşlem tamamlanamadı.')}`, 'error');
    renderApp();
    if (state.drawerRecordId) { if (currentRecord(state.drawerRecordId)) renderDrawer(); else closeDrawer(); }
  }
  async function evaluateAllUI() {
    if (state.evaluating) return;
    const list = scoped().filter((r) => r.status === 'YENI');
    if (!list.length) { toast('Bekleyen kayıt yok', 'Tüm kayıtlar değerlendirilmiş görünüyor.'); return; }
    state.evaluating = true;
    renderApp();
    const p = currentPersona();
    for (const r of list) {
      await E.evaluateRecord(store, { firmId: r.firmId, recordId: r.id, actor: { name: p.name, role: p.title }, now: new Date() });
      saveStore();
      renderApp();
      await new Promise((resolve) => setTimeout(resolve, 70));
    }
    state.evaluating = false;
    saveStore();
    renderApp();
    if (state.drawerRecordId) { if (currentRecord(state.drawerRecordId)) renderDrawer(); else closeDrawer(); }
    const c = countsFor(scoped());
    toast('Ön değerlendirme tamamlandı', `${list.length} kayıt işlendi · ${c.auto} otomatik kesinleşti · ${c.pending} onay bekliyor · ${c.rejected} reddedildi${c.error ? ` · ${c.error} hata` : ''}`);
  }

  /* ---------- Testler ---------- */
  async function runTestsUI() {
    if (state.testRunning) return;
    state.testRunning = true;
    renderApp();
    await new Promise((resolve) => setTimeout(resolve, 380));
    let results;
    try { results = await E.runAllTests(new Date()); }
    catch (err) {
      results = D.TEST_CASES.map((m) => ({ ...m, passed: false, actual: `Test düzeneği hatası: ${err.message}`, evidence: '', ms: 0 }));
    }
    state.testResults = results;
    state.testsRunAt = new Date().toISOString();
    state.testRunning = false;
    const failed = results.filter((r) => !r.passed);
    state.testOpen = (failed[0] || results[0]).id;
    renderApp();
    if (!failed.length) toast('Test paketi tamamlandı', `${results.length} / ${results.length} senaryo başarılı · ${fmtNum(results.reduce((a, r) => a + r.ms, 0), 1)} ms toplam (yerel kum havuzu)`);
    else toast('Test paketinde başarısız var', `${failed.length} senaryo beklenen sonucu vermedi: ${failed.map((r) => r.id).join(', ')}`, 'error');
  }

  /* ---------- Eylem yönlendirici ---------- */
  function handleAction(action, el, e) {
    if (!action) return;
    switch (action) {
      case 'navigate-home': navigate('overview'); break;
      case 'go-approvals': navigate('approvals', el.dataset.id ? { recordId: el.dataset.id } : {}); break;
      case 'go-tests': navigate('tests'); break;
      case 'go-queue': navigate('queue', el.dataset.filter ? { filter: el.dataset.filter } : {}); break;
      case 'kpi': navigate('queue', { filter: el.dataset.filter || 'all' }); break;
      case 'queue-filter': state.queueFilter = el.dataset.filter || 'all'; renderApp(); break;
      case 'open-record': openDrawer(el.dataset.id); break;
      case 'open-approval': navigate('approvals', { recordId: el.dataset.id }); break;
      case 'select-approval': state.approvalSelectedId = el.dataset.id; renderApp(); break;
      case 'evaluate': evaluateRecordUI(el.dataset.id); break;
      case 'evaluate-all': evaluateAllUI(); break;
      case 'decide': openDecisionModal(el.dataset.id, el.dataset.decision); break;
      case 'close-drawer': closeDrawer(); break;
      case 'close-modal': closeModal(); break;
      case 'reset-demo': openResetModal(); break;
      case 'confirm-reset': performReset(); break;
      case 'set-firm': setFirm(el.dataset.id); break;
      case 'set-role': setRole(el.dataset.id); break;
      case 'toggle-test': state.testOpen = state.testOpen === el.dataset.test ? null : el.dataset.test; renderApp(); break;
      case 'run-tests': runTestsUI(); break;
      case 'arch-tab': state.archTab = el.dataset.tab; renderApp(); break;
      case 'select-node': state.archNode = el.dataset.node; renderApp(); break;
      case 'toggle-json': {
        const panel = el.closest('.panel'); const pre = panel && panel.querySelector('.audit-json'); if (!pre) break;
        pre.hidden = !pre.hidden; const sp = el.querySelector('span'); if (sp) sp.textContent = pre.hidden ? 'JSON’u göster' : 'JSON’u gizle';
        break;
      }
      default: break;
    }
  }

  function initEvents() {
    document.addEventListener('click', (e) => {
      // Popover dışına tıklama
      if (!e.target.closest('.popover-wrap')) closePopovers();
      // Hızlı gerekçe seçimi
      const qr = e.target.closest('[data-quick-reason]');
      if (qr) {
        const ta = $('#decisionReason'); if (ta) { ta.value = qr.dataset.quickReason; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.focus(); }
        return;
      }
      // Modal / çekmece katmanına doğrudan tıklama
      if (e.target.classList && e.target.classList.contains('modal-layer')) { closeModal(); return; }
      if (e.target.classList && e.target.classList.contains('drawer-layer')) { closeDrawer(); return; }
      if (e.target.id === 'sidebarScrim') { closeSidebar(); return; }
      // Eylem düğmeleri
      const actionEl = e.target.closest('[data-action]');
      if (actionEl) { handleAction(actionEl.dataset.action, actionEl, e); return; }
      // Navigasyon
      const navEl = e.target.closest('#nav [data-view]');
      if (navEl) { navigate(navEl.dataset.view); return; }
      if (e.target.closest('#firmBtn')) { toggleFirmMenu(); return; }
      if (e.target.closest('#roleBtn')) { toggleRoleMenu(); return; }
      if (e.target.closest('#menuBtn')) { openSidebar(); return; }
      if (e.target.closest('#resetBtn')) { openResetModal(); return; }
    });

    document.addEventListener('submit', (e) => {
      if (e.target && e.target.id === 'decisionForm') submitDecision(e);
    });
    document.addEventListener('input', (e) => {
      if (e.target && e.target.id === 'decisionReason') updateReasonCounter();
      if (e.target && e.target.id === 'queueSearch') {
        state.queueQuery = e.target.value;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          renderApp();
          const input = $('#queueSearch');
          if (input) { input.focus(); const v = input.value; try { input.setSelectionRange(v.length, v.length); } catch (err) { /* yoksay */ } }
        }, 130);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if ($('#firmMenu') && !$('#firmMenu').hidden) { closePopovers(); return; }
        if ($('#roleMenu') && !$('#roleMenu').hidden) { closePopovers(); return; }
        if (state.modal) { closeModal(); return; }
        if (state.drawerRecordId) { closeDrawer(); return; }
        if (state.sidebarOpen) closeSidebar();
      }
      if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('tr[data-action]')) {
        e.preventDefault(); handleAction(e.target.dataset.action, e.target, e);
      }
    });
    window.addEventListener('resize', () => { if (window.innerWidth > 980 && state.sidebarOpen) closeSidebar(); });
  }

  window.SRU_UI = {
    state, getStore: () => store, esc, icon, fmtTL, fmtNum, fmtDate, fmtDateTime, fmtTime,
    currentPersona, currentFirm, currentRecord, scoped, pendingSorted, countsFor,
    categoryClass, thumb, productMeta, statusPill, shortStatusPill, typeLabel, riskPill, reviewChips,
    filterMatch, navigate, renderApp, openDrawer, closeDrawer, openDecisionModal, openResetModal,
    toast, lockBody, unlockBodyIfNeeded, closePopovers, closeSidebar, toggleFirmMenu, toggleRoleMenu,
    P, D, E
  };
  window.SRU_BOOT = async function boot() {
    await loadBoot();
    initEvents();
    const hash = (location.hash || '').replace('#', '');
    if (VIEW_META[hash]) state.view = hash;
    renderApp();
  };
})();
