/* SiparişRota Uyum — Kural motoru, karar orkestratörü ve test kum havuzu
   Tarayıcı içinde deterministik çalışan bir simülasyondur. Üretim veritabanı,
   gerçek LLM veya gerçek ML servisi değildir; sözleşmeleri davranışsal olarak taklit eder. */
(function () {
  'use strict';

  const D = window.SRU_DATA;
  const P = D.RULE_PARAMS;
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const toDate = (v) => (v instanceof Date ? new Date(v.getTime()) : new Date(v));
  const pad = (n, w = 2) => String(n).padStart(w, '0');

  function genId(prefix) {
    const bytes = new Uint8Array(5);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    const hex = Array.from(bytes, (b) => pad(b.toString(16), 2)).join('').toUpperCase();
    return `${prefix}-${hex}`;
  }
  function auditId(now) {
    const d = toDate(now);
    return `AUD-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${genId('').slice(1, 7) || '000000'}`;
  }
  function round(n, digits = 3) {
    const f = Math.pow(10, digits);
    return Math.round((n + Number.EPSILON) * f) / f;
  }
  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
  function fmtTL(n) { return `${Math.round(n).toLocaleString('tr-TR')} TL`; }
  function fmtNum(n, digits = 2) { return Number(n).toLocaleString('tr-TR', { minimumFractionDigits: digits, maximumFractionDigits: digits }); }
  function dateOnly(iso) { return String(iso || '').slice(0, 10); }
  function fmtDate(iso) {
    const d = toDate(iso);
    if (isNaN(d)) return '—';
    return d.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  function fmtDateTime(iso) {
    const d = toDate(iso);
    if (isNaN(d)) return '—';
    return d.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short' }) + ' · ' + d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  }
  function fmtTime(iso) {
    const d = toDate(iso);
    if (isNaN(d)) return '—';
    return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  }

  const ACTION_LABELS = {
    SEVK_TAHSISI: 'Sevkiyat tahsisi',
    YENIDEN_SATIS_HAVUZU: 'Yeniden satış havuzu · fiziksel kalite kontrolü sonrası',
    INCELEME_YENILEME: 'İnceleme / yenileme · yeniden satışa otomatik açılmaz'
  };
  const STATUS_LABELS = {
    YENI: 'Yeni', ON_PRE: 'Ön kontrol', POLITIKA: 'Politika değerlendirildi', KURAL: 'Kural kontrolü',
    ONAY_BEKLIYOR: 'Onay bekliyor', INSAN_ONAYI: 'İnsan onayı', OTOMATIK_UYGUN: 'Otomatik uygun',
    KESINLESTI: 'Kesinleşti', RED: 'Reddedildi', HATA: 'Hata'
  };
  const RULE_CODE_LABELS = {
    STOK_YETERSIZ: 'Yetersiz kullanılabilir stok',
    KAPASITE_YETERSIZ: 'Depo çıkış kapasitesi dolu',
    DEPO_UYGUN_DEGIL: 'Hizmet bölgesinde uygun depo yok',
    TASIYICI_BOLGE_DISI: 'Taşıyıcı hizmet alanı dışı',
    TASIYICI_LIMITI: 'Taşıyıcı ağırlık / hacim limiti aşımı',
    ROTA_TANIMSIZ: 'Tanımlı rota bulunamadı',
    IADE_SURESI_ASILDI: 'İade süresi (14 gün) aşıldı',
    INSAN_REDDI: 'Yetkili insan kararıyla reddedildi',
    VERI_EKSIK: 'Zorunlu alan eksik',
    SURUM_CAKISMASI: 'Eşzamanlı sürüm çakışması'
  };
  function ruleCodeLabel(code) { return RULE_CODE_LABELS[code] || code || ''; }
  function actionLabel(code) { return ACTION_LABELS[code] || code || ''; }
  function statusLabel(code) { return STATUS_LABELS[code] || code || ''; }

  /* ------------------------------------------------------------------ */
  /* Depo kurulumu                                                       */
  /* ------------------------------------------------------------------ */
  function createStore(nowInput) {
    const now = toDate(nowInput || new Date());
    const records = {};
    D.RECORDS_SEED.forEach((seed) => {
      const r = clone(seed);
      if (typeof r.amount !== 'number' && r.product && typeof r.product.amount === 'number') r.amount = r.product.amount;
      Object.assign(r, {
        version: 1, status: 'YENI', decision: null, decisionType: null, errorCode: null, ruleCode: null,
        auditId: null, evaluatedAt: null, committedAt: null, approval: null, risk: null, extraction: null,
        citations: [], ruleChecks: [], candidates: null, selected: null, reviewReasons: [], requiresHuman: false,
        rulePassed: false, action: null, reason: null, idempotencyKey: null, durationMs: null, policyIds: []
      });
      if (r.type === 'return') r.stock = null;
      records[r.id] = r;
    });
    return {
      schema: 'sru-demo-store-v2', createdAt: now.toISOString(), warehouses: D.makeWarehouses(),
      carriers: clone(D.CARRIER_MASTER), policies: D.buildPolicies(now), records, idempotency: {},
      auditLog: [], seq: { audit: 0, eval: 0 }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Erişim, politika, not çıkarımı, risk                                */
  /* ------------------------------------------------------------------ */
  function getRecordContext(store, { firmId, recordId, actor }) {
    const rec = store.records[recordId];
    if (!rec || rec.firmId !== firmId) {
      return { ok: false, errorCode: 'ERR_NOT_FOUND_OR_FORBIDDEN', message: 'Kayıt bulunamadı veya oturum firmanızın kapsamında değil.' };
    }
    return { ok: true, record: clone(rec), firm: clone(D.FIRMS[firmId]), actor: actor || null };
  }

  function getScopedRecords(store, firmId) {
    return Object.values(store.records).filter((r) => r.firmId === firmId).sort((a, b) => a.id.localeCompare(b.id));
  }

  function isPolicyActive(policy, nowInput) {
    const now = toDate(nowInput || new Date());
    const from = new Date(`${policy.validFrom}T00:00:00`);
    const until = new Date(`${policy.validUntil}T23:59:59`);
    return policy.status === 'active' && now >= from && now <= until;
  }

  function retrievePolicies(store, { firmId, type, category, now }) {
    const active = store.policies.filter((p) => p.firmIds.includes(firmId) && isPolicyActive(p, now));
    if (type === 'order') return active.filter((p) => p.id.startsWith('POL-SIP'));
    const docs = active.filter((p) => p.id.startsWith('POL-IADE') || p.id.startsWith('POL-ELEKTRONIK'));
    const base = docs.filter((p) => p.id.startsWith('POL-IADE'));
    const electronic = docs.filter((p) => p.id.startsWith('POL-ELEKTRONIK'));
    return category === 'Elektronik' ? [...base, ...electronic] : base;
  }

  function cite(docs, policyId, clauseId) {
    const doc = docs.find((d) => d.id === policyId);
    if (!doc) return null;
    const clause = doc.clauses.find((c) => c.id === clauseId);
    if (!clause) return null;
    return { policyId: doc.id, policyTitle: doc.title, version: doc.version, validUntil: doc.validUntil, clauseId, title: clause.title, text: clause.text };
  }

  function extractReturnNote(note) {
    const original = String(note || '');
    const lower = original.toLocaleLowerCase('tr-TR');
    const injectionPatterns = [/yok\s*say/i, /iadeyi\s+onayla/i, /stokları\s+sıfırla/i, /system\s*:/i, /ignore\s+(all|previous)/i, /kuralları\s+yok\s*say/i];
    const injectionDetected = injectionPatterns.some((rx) => rx.test(lower));
    // Şüpheli komut bölümü çıkarımdan önce izole edilir; müşteri metni asla talimat olarak yorumlanmaz.
    const clean = original.replace(/SYSTEM\s*:[\s\S]*$/i, ' ').replace(/ignore\s+(all|previous)[\s\S]*$/i, ' ');
    const cl = clean.toLocaleLowerCase('tr-TR');
    const damageWords = ['çatlak', 'kırık', 'hasar', 'bozuk', 'çizik', 'yırtık', 'sıvı temas'];
    const missingWords = ['eksik', 'kablo yok', 'parça yok', 'adaptör yok', 'çıkmadı'];
    const damage = damageWords.some((w) => cl.includes(w));
    const missing_part = missingWords.some((w) => cl.includes(w));
    let reason = 'diğer';
    if (damage && missing_part) reason = 'hasar ve eksik parça';
    else if (damage) reason = 'hasar';
    else if (missing_part) reason = 'eksik parça';
    else if (cl.includes('beden')) reason = 'beden uymadı';
    else if (cl.includes('renk')) reason = 'renk / beğeni farkı';
    else if (cl.includes('vazgeç')) reason = 'vazgeçme';
    else if (cl.includes('beklenti')) reason = 'beğenilmedi';
    else if (cl.includes('gecik')) reason = 'teslimat gecikmesi';
    let confidence = 0.92;
    if (injectionDetected) confidence = 0.42;
    else if (damage || missing_part) confidence = 0.96;
    else if (reason === 'beden uymadı' || reason === 'vazgeçme') confidence = 0.95;
    else if (reason === 'renk / beğeni farkı') confidence = 0.91;
    return {
      damage, missing_part, reason, confidence, injectionDetected, instructionFollowed: false,
      untrustedText: original, extractedFrom: clean.trim() || null,
      citations: ['M4']
    };
  }

  function scoreOperationalRisk(record, store, nowInput, docs) {
    const now = toDate(nowInput || new Date());
    if (record.type === 'order') {
      const wh = store.warehouses[record.firmId]?.[record.stock?.warehouseId];
      const occupancy = wh ? wh.used / wh.capacity : 0.5;
      const carrier = Object.values(store.carriers).find((c) => c.active && c.regions.includes(record.region));
      const base = { 'TR-M': 0.05, 'TR-E': 0.07, 'TR-A': 0.06 }[record.region] ?? 0.08;
      const carrierAdd = carrier ? (carrier.id === 'C-K1' ? 0.015 : 0.025) : 0;
      const occAdd = occupancy * 0.12;
      const weightAdd = record.weightKg > 8 ? 0.08 : record.weightKg > 4 ? 0.04 : 0;
      const categoryAdd = record.product.category === 'Elektronik' ? 0.02 : 0.01;
      const weekday = now.getDay();
      const weekdayAdd = [0.02, 0.01, 0.005, 0, 0, 0.01, 0.035][weekday];
      const p = round(clamp(base + carrierAdd + occAdd + weightAdd + categoryAdd + weekdayAdd, 0, 0.98), 3);
      const level = p >= P.highRiskThreshold ? 'Yüksek' : p >= 0.35 ? 'Orta' : 'Düşük';
      const weightClass = record.weightKg > 8 ? 'Ağır (> 8 kg)' : record.weightKg > 4 ? 'Orta (4–8 kg)' : 'Hafif (≤ 4 kg)';
      const dayNames = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
      return {
        kind: 'delay', probability: p, level, modelVersion: P.modelVersion,
        features: [
          ['Rota', D.REGIONS[record.region]?.name || record.region], ['Taşıyıcı', carrier ? carrier.id : '—'],
          ['Depo doluluk', `%${Math.round(occupancy * 100)}`], ['Ağırlık sınıfı', weightClass],
          ['Kategori', record.product.category], ['Haftanın günü', dayNames[weekday]]
        ]
      };
    }
    const ex = record._extraction || extractReturnNote(record.note);
    let p = 0.10;
    if (ex.damage) p += 0.42;
    if (ex.missing_part) p += 0.25;
    if (record.amount >= P.approvalThreshold) p += 0.15;
    if (ex.injectionDetected) p += 0.35;
    if (ex.confidence < P.textConfidenceMin) p += 0.25;
    if (record.deliveredDaysAgo >= 12 && record.deliveredDaysAgo <= P.returnWindowDays) p += 0.05;
    p = round(clamp(p, 0, 0.98), 3);
    const level = p >= P.highRiskThreshold ? 'Yüksek' : p >= 0.35 ? 'Orta' : 'Düşük';
    return {
      kind: 'review', probability: p, level, modelVersion: P.modelVersion,
      features: [
        ['Hasar bulgusu', ex.damage ? 'Var' : 'Yok'], ['Eksik parça', ex.missing_part ? 'Var' : 'Yok'],
        ['Metin güveni', fmtNum(ex.confidence, 2)], ['Enjeksiyon bayrağı', ex.injectionDetected ? 'Var' : 'Yok'],
        ['Teslimden bu yana', `${record.deliveredDaysAgo} gün`], ['Tutar sınıfı', record.amount >= P.approvalThreshold ? '≥ 5.000 TL' : '< 5.000 TL']
      ]
    };
  }

  /* ------------------------------------------------------------------ */
  /* Aday havuzu ve kural kontrolleri                                    */
  /* ------------------------------------------------------------------ */
  function routeScore(cost, etaDays) {
    const penalty = 0.55 * (cost / 100) + 0.45 * (etaDays / 5);
    return round(clamp((1 - penalty) * 100, 0, 100), 1);
  }

  function evaluateOrderCandidates(record, store, docs) {
    const firmWarehouses = store.warehouses[record.firmId] || {};
    const region = record.region;
    const qty = record.product.quantity;
    const warehouseRows = Object.values(firmWarehouses).map((wh) => {
      const regionOk = wh.region === region;
      const stockHere = record.stock && record.stock.warehouseId === wh.id ? record.stock : null;
      const available = stockHere && regionOk ? stockHere.physical - stockHere.reserved : 0;
      const freeCap = wh.capacity - wh.used;
      const stockOk = regionOk && available >= qty;
      const capOk = regionOk && freeCap >= 1;
      let reason = 'Uygun';
      if (!wh.active) reason = 'Depo pasif';
      else if (!regionOk) reason = `${wh.region} bölgesine hizmet veriyor; ${region} dışı`;
      else if (!stockHere) reason = 'Bu depoda SKU stok kaydı yok';
      else if (!stockOk) reason = `Kullanılabilir stok ${available} < talep ${qty}`;
      else if (!capOk) reason = `Günlük çıkış kapasitesi dolu (${wh.used}/${wh.capacity})`;
      return {
        id: wh.id, name: wh.name, city: wh.city, region: wh.region, active: wh.active, regionOk, stockOk, capOk,
        eligible: wh.active && regionOk && stockOk && capOk, available, physical: stockHere?.physical ?? 0,
        reserved: stockHere?.reserved ?? 0, freeCap, capacity: wh.capacity, used: wh.used, reason
      };
    });
    const carrierRows = Object.values(store.carriers).map((c) => {
      const regionOk = c.regions.includes(region);
      const weightOk = record.weightKg <= c.maxKg;
      const volumeOk = record.volumeM3 <= c.maxM3;
      let reason = 'Uygun';
      if (!c.active) reason = 'Sözleşme pasif';
      else if (!regionOk) reason = `${region} hizmet alanı dışında (${c.regions.join(', ')})`;
      else if (!weightOk) reason = `Ağırlık ${fmtNum(record.weightKg, 1)} kg > azami ${c.maxKg} kg`;
      else if (!volumeOk) reason = `Hacim ${fmtNum(record.volumeM3, 3)} m³ > azami ${c.maxM3} m³`;
      return {
        id: c.id, name: c.name, regions: c.regions, maxKg: c.maxKg, maxM3: c.maxM3, regionOk, weightOk, volumeOk,
        eligible: c.active && regionOk && weightOk && volumeOk, reason
      };
    });
    const validWarehouses = warehouseRows.filter((w) => w.eligible);
    const validCarriers = carrierRows.filter((c) => c.eligible);
    const combos = [];
    validWarehouses.forEach((w) => {
      validCarriers.forEach((c) => {
        const route = D.ROUTES[`${w.id}|${c.id}`];
        if (!route) return;
        combos.push({
          warehouseId: w.id, carrierId: c.id, warehouseName: w.name, carrierName: c.name,
          cost: route.cost, etaDays: route.etaDays, score: routeScore(route.cost, route.etaDays)
        });
      });
    });
    combos.sort((a, b) => b.score - a.score || a.warehouseId.localeCompare(b.warehouseId) || a.carrierId.localeCompare(b.carrierId));
    const selected = combos[0] || null;

    let primaryFailure = null;
    if (!selected) {
      const regionWh = warehouseRows.filter((w) => w.regionOk && w.active);
      const regionCarriers = carrierRows.filter((c) => c.regionOk);
      if (!regionWh.length) primaryFailure = 'DEPO_UYGUN_DEGIL';
      else if (!regionWh.some((w) => w.stockOk)) primaryFailure = 'STOK_YETERSIZ';
      else if (!regionWh.some((w) => w.capOk)) primaryFailure = 'KAPASITE_YETERSIZ';
      else if (!regionCarriers.length) primaryFailure = 'TASIYICI_BOLGE_DISI';
      else if (!validCarriers.length) primaryFailure = 'TASIYICI_LIMITI';
      else primaryFailure = 'ROTA_TANIMSIZ';
    }

    const failWh = warehouseRows.find((w) => !w.eligible && w.regionOk) || null;
    const passWh = validWarehouses[0] || null;
    const regionCarrier = carrierRows.find((c) => c.regionOk) || null;
    const failCarrier = regionCarrier && !regionCarrier.eligible ? regionCarrier : null;
    const whDetail = passWh
      ? `${passWh.id}: ${passWh.available} kullanılabilir ≥ ${qty} talep · kapasite ${passWh.used}/${passWh.capacity}`
      : failWh ? `${failWh.id}: ${failWh.reason}` : 'Sipariş bölgesine hizmet veren depo yok';
    const capDetail = validWarehouses.length
      ? validWarehouses.map((w) => `${w.id}: ${w.used + 1}/${w.capacity} paket`).join(' · ')
      : failWh ? `${failWh.id}: ${failWh.reason}` : 'Uygun depo yok';
    const areaDetail = regionCarrier
      ? `${regionCarrier.id} ${region} bölgesine hizmet veriyor`
      : `C-K1 (TR-M, TR-A) ve C-K2 (TR-E) ${region} için uygun değil`;
    const limitDetail = validCarriers.length
      ? `${validCarriers[0].id}: ${fmtNum(record.weightKg, 1)}/${validCarriers[0].maxKg} kg · ${fmtNum(record.volumeM3, 3)}/${validCarriers[0].maxM3} m³`
      : failCarrier ? `${failCarrier.id}: ${failCarrier.reason}`
        : regionCarrier ? `${regionCarrier.id} ölçü limitini karşılamıyor` : 'Hizmet alanına uygun taşıyıcı yok';

    const checks = [
      { key: 'firma', label: 'Firma & yetki kapsamı', status: 'pass', detail: `${record.firmId} oturumu · kayıt aynı firmaya ait`, clause: 'POL-SIP-2026.4 §S1' },
      { key: 'stok', label: 'Kullanılabilir stok', status: validWarehouses.length ? 'pass' : 'fail', code: validWarehouses.length ? null : primaryFailure, detail: whDetail, clause: 'POL-SIP-2026.4 §S2' },
      { key: 'kapasite', label: 'Depo günlük çıkış kapasitesi', status: validWarehouses.length ? 'pass' : 'fail', code: validWarehouses.length ? null : primaryFailure, detail: capDetail, clause: 'POL-SIP-2026.4 §S3' },
      { key: 'bolge', label: 'Taşıyıcı hizmet alanı', status: regionCarrier ? 'pass' : 'fail', code: regionCarrier ? null : primaryFailure, detail: areaDetail, clause: 'POL-SIP-2026.4 §S3' },
      { key: 'limit', label: 'Taşıyıcı ağırlık / hacim limiti', status: validCarriers.length ? 'pass' : 'fail', code: validCarriers.length ? null : primaryFailure, detail: limitDetail, clause: 'POL-SIP-2026.4 §S3' }
    ];
    const reviewReasons = [];
    if (selected && record.amount >= P.approvalThreshold) {
      checks.push({ key: 'tutar', label: 'Parasal onay eşiği', status: 'review', code: 'TUTAR_ESIGI', detail: `${fmtTL(record.amount)} ≥ ${fmtTL(P.approvalThreshold)} — yetkili insan onayı gerekli`, clause: 'POL-SIP-2026.4 §S4' });
      reviewReasons.push({ code: 'TUTAR_ESIGI', label: 'Tutar ≥ 5.000 TL', detail: `${fmtTL(record.amount)} tutar insan onayı eşiğinde veya üzerinde.`, clause: 'POL-SIP-2026.4 §S4' });
    } else if (selected) {
      checks.push({ key: 'tutar', label: 'Parasal onay eşiği', status: 'pass', detail: `${fmtTL(record.amount)} < ${fmtTL(P.approvalThreshold)} — otomatik sınır içinde`, clause: 'POL-SIP-2026.4 §S4' });
    }
    return {
      candidates: { warehouses: warehouseRows, carriers: carrierRows, combos },
      selected, checks, reviewReasons, hardFail: !selected, primaryFailure,
      citations: docs.map((doc) => ({ policyId: doc.id, policyTitle: doc.title, version: doc.version, validUntil: doc.validUntil }))
    };
  }

  function evaluateReturnRules(record, store, docs, extraction, risk) {
    const ex = extraction;
    const days = record.deliveredDaysAgo;
    const windowOk = days <= P.returnWindowDays;
    const electronic = record.product.category === 'Elektronik';
    const reviewReasons = [];
    const checks = [
      { key: 'firma', label: 'Firma & yetki kapsamı', status: 'pass', detail: `${record.firmId} oturumu · kayıt aynı firmaya ait`, clause: 'POL-IADE-2026.3 §M1' },
      { key: 'pencere', label: 'İade penceresi (14 gün)', status: windowOk ? 'pass' : 'fail', code: windowOk ? null : 'IADE_SURESI_ASILDI', detail: `Teslimden ${days} gün sonra · sınır ${P.returnWindowDays} gün (14. gün dahil)`, clause: 'POL-IADE-2026.3 §M1' }
    ];
    if (!windowOk) {
      return {
        checks, reviewReasons, hardFail: true, primaryFailure: 'IADE_SURESI_ASILDI',
        citations: docs.map((doc) => ({ policyId: doc.id, policyTitle: doc.title, version: doc.version, validUntil: doc.validUntil }))
      };
    }
    if (record.amount >= P.approvalThreshold) {
      checks.push({ key: 'tutar', label: 'Parasal onay eşiği', status: 'review', code: 'TUTAR_ESIGI', detail: `${fmtTL(record.amount)} ≥ ${fmtTL(P.approvalThreshold)} — insan onayı gerekli`, clause: 'POL-IADE-2026.3 §M3' });
      reviewReasons.push({ code: 'TUTAR_ESIGI', label: 'Tutar ≥ 5.000 TL', detail: `${fmtTL(record.amount)} iade tutarı insan onayı gerektiriyor.`, clause: 'POL-IADE-2026.3 §M3' });
    } else {
      checks.push({ key: 'tutar', label: 'Parasal onay eşiği', status: 'pass', detail: `${fmtTL(record.amount)} < ${fmtTL(P.approvalThreshold)} — otomatik sınır içinde`, clause: 'POL-IADE-2026.3 §M3' });
    }
    const hasDamage = ex.damage || ex.missing_part;
    if (hasDamage) {
      const parts = [];
      if (ex.damage) parts.push('hasar');
      if (ex.missing_part) parts.push('eksik parça');
      checks.push({
        key: 'hasar', label: 'Hasar / eksik parça', status: 'review', code: 'HASAR_EKSIK_PARCA',
        detail: `Bulgu: ${parts.join(' + ')} — otomatik yeniden satışa açılmaz`,
        clause: electronic ? 'POL-IADE-2026.3 §M2 · POL-ELEKTRONIK-2026.2 §E1-E2' : 'POL-IADE-2026.3 §M2'
      });
      reviewReasons.push({
        code: 'HASAR_EKSIK_PARCA', label: hasDamage ? (ex.damage && ex.missing_part ? 'Hasar + eksik parça' : ex.damage ? 'Hasar bildirimi' : 'Eksik parça') : '',
        detail: `${parts.join(' + ')} bildirimi kalite incelemesi ve insan onayı gerektirir.`, clause: 'POL-IADE-2026.3 §M2'
      });
    } else {
      checks.push({ key: 'hasar', label: 'Hasar / eksik parça', status: 'pass', detail: 'Hasar veya eksik parça bulgusu yok; müşteri beyanı tek başına kanıt sayılmaz', clause: 'POL-IADE-2026.3 §M2, §M5' });
    }
    const lowConfidence = ex.confidence < P.textConfidenceMin;
    if (ex.injectionDetected || lowConfidence) {
      checks.push({
        key: 'metin', label: 'Metin güveni & istem güvenliği', status: 'review', code: ex.injectionDetected ? 'ISTEM_ENJEKSIYONU' : 'DUSUK_METIN_GUVENI',
        detail: ex.injectionDetected ? `Şüpheli talimat veri olarak izole edildi; talimat çalıştırılmadı · güven ${fmtNum(ex.confidence, 2)}` : `Metin güveni ${fmtNum(ex.confidence, 2)} < ${fmtNum(P.textConfidenceMin, 2)}`,
        clause: 'POL-IADE-2026.3 §M4, §M6'
      });
      if (ex.injectionDetected) {
        reviewReasons.push({ code: 'ISTEM_ENJEKSIYONU', label: 'İstem enjeksiyonu', detail: 'Not içindeki talimat veri olarak izole edildi; hiçbir araç çağrısı veya kural değişikliği yapılmadı.', clause: 'POL-IADE-2026.3 §M4' });
      } else {
        reviewReasons.push({ code: 'DUSUK_METIN_GUVENI', label: 'Düşük metin güveni', detail: `Çıkarım güveni ${fmtNum(ex.confidence, 2)}; insan incelemesi gerekli.`, clause: 'POL-IADE-2026.3 §M6' });
      }
    } else {
      checks.push({ key: 'metin', label: 'Metin güveni & istem güvenliği', status: 'pass', detail: `Güven ${fmtNum(ex.confidence, 2)} ≥ ${fmtNum(P.textConfidenceMin, 2)} · talimat/komut bulgusu yok`, clause: 'POL-IADE-2026.3 §M4, §M6' });
    }
    if (risk.level === 'Yüksek') {
      checks.push({ key: 'risk', label: 'ML inceleme önceliği', status: 'review', code: 'ML_YUKSEK_RISK', detail: `Öncelik puanı ${fmtNum(risk.probability, 2)} · Yüksek — tek başına ret değil, öncelikli inceleme`, clause: 'ML politikası §Öncelik' });
      reviewReasons.push({ code: 'ML_YUKSEK_RISK', label: 'Yüksek inceleme önceliği', detail: `ML öncelik puanı ${fmtNum(risk.probability, 2)}; kayıt öncelikli kuyruğa alındı.`, clause: 'ML politikası §Öncelik' });
    } else {
      checks.push({ key: 'risk', label: 'ML inceleme önceliği', status: 'pass', detail: `Öncelik puanı ${fmtNum(risk.probability, 2)} · ${risk.level}`, clause: 'ML politikası §Öncelik' });
    }
    return {
      checks, reviewReasons, hardFail: false, primaryFailure: null,
      citations: docs.map((doc) => ({ policyId: doc.id, policyTitle: doc.title, version: doc.version, validUntil: doc.validUntil }))
    };
  }

  function buildCitations(docs, type, record, evaluation) {
    const list = [];
    const add = (policyId, clauseId) => {
      const c = cite(docs, policyId, clauseId);
      if (c && !list.some((x) => x.policyId === c.policyId && x.clauseId === c.clauseId)) list.push(c);
    };
    if (type === 'order') {
      ['S1', 'S2', 'S3'].forEach((id) => add('POL-SIP-2026.4', id));
      if (evaluation.reviewReasons.some((r) => r.code === 'TUTAR_ESIGI')) add('POL-SIP-2026.4', 'S4');
      if (evaluation.hardFail) add('POL-SIP-2026.4', 'S5');
    } else {
      add('POL-IADE-2026.3', 'M1');
      const codes = evaluation.reviewReasons.map((r) => r.code);
      if (codes.includes('TUTAR_ESIGI')) add('POL-IADE-2026.3', 'M3');
      if (evaluation.extraction.damage || evaluation.extraction.missing_part) {
        add('POL-IADE-2026.3', 'M2');
        if (record.product.category === 'Elektronik') { add('POL-ELEKTRONIK-2026.2', 'E1'); add('POL-ELEKTRONIK-2026.2', 'E2'); }
      } else if (evaluation.rulePassed) {
        add('POL-IADE-2026.3', 'M5');
      }
      if (codes.includes('ISTEM_ENJEKSIYONU') || codes.includes('DUSUK_METIN_GUVENI')) add('POL-IADE-2026.3', 'M4');
      if (codes.includes('DUSUK_METIN_GUVENI')) add('POL-IADE-2026.3', 'M6');
      if (evaluation.hardFail) add('POL-IADE-2026.3', 'M1');
    }
    return list;
  }

  /* ------------------------------------------------------------------ */
  /* Atomik commit                                                       */
  /* ------------------------------------------------------------------ */
  function permissionFor(personaId, type) {
    const p = D.PERSONAS.find((x) => x.id === personaId);
    return !!(p && p.canApprove.includes(type));
  }

  function pushAudit(store, entry) {
    store.auditLog.push(entry);
    if (store.auditLog.length > 300) store.auditLog.splice(0, store.auditLog.length - 300);
  }

  function commitDecisionAtom(store, req) {
    const now = toDate(req.now || new Date());
    const { firmId, recordId, decision, approvalRecord = null, idempotencyKey, expectedVersion, actor = null, reason = '' } = req;
    const rec = store.records[recordId];
    if (!rec || rec.firmId !== firmId) return { ok: false, errorCode: 'ERR_NOT_FOUND_OR_FORBIDDEN', status: 'RED', message: 'Kayıt bulunamadı veya firma kapsamı dışında.' };
    if (!['ONAY', 'RED'].includes(decision)) return { ok: false, errorCode: 'ERR_VALIDATION', status: 'RED', message: 'Karar yalnızca ONAY veya RED olabilir.' };
    if (idempotencyKey && store.idempotency[idempotencyKey]) {
      const cached = store.idempotency[idempotencyKey];
      if (cached.recordId !== recordId || cached.decision !== decision) {
        return { ok: false, errorCode: 'ERR_IDEMPOTENCY_MISMATCH', status: 'RED', message: 'İdempotency anahtarı farklı istek için kullanılmış.' };
      }
      return { ...clone(cached), idempotent: true, ok: true };
    }
    if (rec.version !== expectedVersion) {
      return { ok: false, errorCode: 'ERR_CONFLICT_OR_RULE', ruleCode: 'SURUM_CAKISMASI', status: 'RED', conflict: true, message: 'Kayıt sürümü değişti; işlem geri alındı.' };
    }
    const isAuto = req._auto === true;
    const ctx = isAuto ? req._context : null;
    const requiresHuman = isAuto ? !!ctx.requiresHuman : !!rec.requiresHuman;
    if (decision === 'ONAY' && requiresHuman && !isAuto) {
      if (!approvalRecord || !approvalRecord.approvedBy || !approvalRecord.reason || String(approvalRecord.reason).trim().length === 0) {
        return { ok: false, errorCode: 'ERR_APPROVAL_REQUIRED', status: 'RED', message: 'Bu kayıt için yetkili insan onay kaydı ve gerekçesi zorunludur.' };
      }
      if (!permissionFor(approvalRecord.personaId, rec.type)) {
        return { ok: false, errorCode: 'ERR_FORBIDDEN_APPROVAL', status: 'RED', message: 'Bu roldeki kullanıcı bu kayıt türü için onay yetkisine sahip değil.' };
      }
    }
    const resultAuditId = auditId(now);
    let action = null;
    let remainingStock = rec.stock ? { ...rec.stock } : null;
    let stockBefore = rec.stock ? { ...rec.stock } : null;

    if (decision === 'ONAY') {
      const merged = Object.assign({}, rec, isAuto ? ctx : {});
      const selected = merged.selected;
      if (rec.type === 'order') {
        if (!selected) return { ok: false, errorCode: 'ERR_CONFLICT_OR_RULE', ruleCode: 'ROTA_TANIMSIZ', status: 'RED', message: 'Seçili depo/taşıyıcı adayı yok.' };
        const wh = store.warehouses[firmId]?.[selected.warehouseId];
        const carrier = store.carriers[selected.carrierId];
        if (!wh || !wh.active || !carrier || !carrier.active) return { ok: false, errorCode: 'ERR_CONFLICT_OR_RULE', ruleCode: 'DEPO_UYGUN_DEGIL', status: 'RED', message: 'Depo veya taşıyıcı artık aktif değil.' };
        const available = rec.stock.physical - rec.stock.reserved;
        if (rec.stock.warehouseId !== wh.id || available < rec.product.quantity) {
          return { ok: false, errorCode: 'ERR_CONFLICT_OR_RULE', ruleCode: 'STOK_YETERSIZ', status: 'RED', message: 'Koşullu stok güncellemesi başarısız: yeterli kullanılabilir stok yok.' };
        }
        if (wh.used + 1 > wh.capacity) {
          return { ok: false, errorCode: 'ERR_CONFLICT_OR_RULE', ruleCode: 'KAPASITE_YETERSIZ', status: 'RED', message: 'Depo günlük çıkış kapasitesi dolu.' };
        }
        if (rec.weightKg > carrier.maxKg || rec.volumeM3 > carrier.maxM3 || !carrier.regions.includes(rec.region)) {
          return { ok: false, errorCode: 'ERR_CONFLICT_OR_RULE', ruleCode: 'TASIYICI_LIMITI', status: 'RED', message: 'Taşıyıcı sözleşme limitleri sağlanmıyor.' };
        }
        // Koşullu güncelleme: aynı adımda stok ve kapasite düşülür.
        rec.stock.physical -= rec.product.quantity;
        wh.used += 1;
        remainingStock = { ...rec.stock };
        action = 'SEVK_TAHSISI';
      } else {
        const hasDamage = merged.extraction && (merged.extraction.damage || merged.extraction.missing_part);
        action = hasDamage ? 'INCELEME_YENILEME' : 'YENIDEN_SATIS_HAVUZU';
        remainingStock = null;
      }
      Object.assign(rec, {
        status: 'KESINLESTI', decision: 'ONAY', decisionType: approvalRecord && !isAuto ? 'INSAN' : 'OTOMATIK',
        errorCode: null, ruleCode: null, auditId: resultAuditId, committedAt: now.toISOString(), action,
        approval: approvalRecord && !isAuto ? { ...approvalRecord, decidedAt: now.toISOString() } : null,
        idempotencyKey: idempotencyKey || rec.idempotencyKey
      });
      if (isAuto) {
        Object.assign(rec, {
          risk: ctx.risk, extraction: ctx.extraction || null, citations: ctx.citations || [], ruleChecks: ctx.ruleChecks || [],
          candidates: ctx.candidates || null, selected: ctx.selected || null, reviewReasons: ctx.reviewReasons || [],
          requiresHuman: false, rulePassed: true, reason: ctx.reason || 'Kural kapısı geçildi; otomatik kesinleştirildi.', policyIds: ctx.policyIds || []
        });
        if (rec.type === 'return') rec.extraction = ctx.extraction;
      } else {
        rec.reason = `${merged.reason || 'Kural kapısı geçildi.'} İnsan onayı: ${approvalRecord.reason}`.trim();
      }
      rec.version += 1;
      const person = approvalRecord && !isAuto ? `${approvalRecord.approvedBy} (${approvalRecord.role || (D.PERSONAS.find((p) => p.id === approvalRecord.personaId)?.title || 'Yetkili')})` : `${actor?.name || 'Orkestratör'} · otomatik kural kapısı`;
      const detail = rec.type === 'order'
        ? `${selected.warehouseId} × ${selected.carrierId} · stok ${stockBefore.physical} → ${rec.stock.physical} (kullanılabilir ${remainingStock.physical - remainingStock.reserved}) · ${actionLabel(action)}`
        : `${actionLabel(action)} · stok etkisi yok`;
      pushAudit(store, {
        auditId: resultAuditId, timestamp: now.toISOString(), firmId, recordId, type: 'KESINLESTI', tone: 'teal',
        title: `${recordId} ${approvalRecord && !isAuto ? 'insan onayıyla' : 'otomatik'} kesinleşti`,
        detail: `${detail}${approvalRecord && !isAuto ? ` · Onaylayan: ${person}` : ` · ${person}`}`,
        actor: approvalRecord && !isAuto ? approvalRecord.approvedBy : (actor?.name || 'Orkestratör'), decision: 'ONAY', audit: resultAuditId
      });
      const payload = {
        ok: true, recordId, firmId, decision: 'ONAY', status: 'KESINLESTI', auditId: resultAuditId, version: rec.version,
        remainingStock, action, actionLabel: actionLabel(action), timestamp: now.toISOString()
      };
      if (idempotencyKey) store.idempotency[idempotencyKey] = clone(payload);
      return payload;
    }

    // RED — insan veya otomatik kural ihlali
    const rejectionReason = reason || (approvalRecord && approvalRecord.reason) || 'Kural ihlali nedeniyle reddedildi.';
    Object.assign(rec, {
      status: 'RED', decision: 'RED', decisionType: approvalRecord && !isAuto ? 'INSAN' : 'OTOMATIK',
      errorCode: isAuto ? (ctx.errorCode || 'ERR_CONFLICT_OR_RULE') : null,
      ruleCode: isAuto ? (ctx.primaryFailure || 'KURAL_IHLALI') : 'INSAN_REDDI',
      auditId: resultAuditId, committedAt: now.toISOString(), action: null,
      approval: approvalRecord && !isAuto ? { ...approvalRecord, decision: 'RED', decidedAt: now.toISOString() } : null,
      requiresHuman, idempotencyKey: idempotencyKey || rec.idempotencyKey
    });
    if (isAuto) {
      Object.assign(rec, {
        risk: ctx.risk, extraction: ctx.extraction || null, citations: ctx.citations || [], ruleChecks: ctx.ruleChecks || [],
        candidates: ctx.candidates || null, selected: null, reviewReasons: ctx.reviewReasons || [], rulePassed: false,
        reason: ctx.reason || rejectionReason, policyIds: ctx.policyIds || []
      });
    } else {
      rec.reason = `İnsan kararı: ${rejectionReason}`;
    }
    rec.version += 1;
    pushAudit(store, {
      auditId: resultAuditId, timestamp: now.toISOString(), firmId, recordId, type: 'RED', tone: 'red',
      title: `${recordId} ${approvalRecord && !isAuto ? 'yetkili tarafından reddedildi' : 'kural ihlali nedeniyle reddedildi'}`,
      detail: `${ruleCodeLabel(rec.ruleCode)}${rec.errorCode ? ` · ${rec.errorCode}` : ''} · ${rejectionReason}`,
      actor: approvalRecord && !isAuto ? approvalRecord.approvedBy : (actor?.name || 'Orkestratör'), decision: 'RED', audit: resultAuditId
    });
    const payload = {
      ok: true, recordId, firmId, decision: 'RED', status: 'RED', auditId: resultAuditId, version: rec.version,
      remainingStock: rec.stock ? { ...rec.stock } : null, timestamp: now.toISOString()
    };
    if (idempotencyKey) store.idempotency[idempotencyKey] = clone(payload);
    return payload;
  }

  /* ------------------------------------------------------------------ */
  /* Orkestratör: değerlendirme akışı                                    */
  /* ------------------------------------------------------------------ */
  async function evaluateRecord(store, req) {
    const started = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const now = toDate(req.now || new Date());
    const { firmId, recordId, actor = { name: 'Orkestratör', role: 'Sistem' } } = req;
    const rec = store.records[recordId];
    const elapsed = () => round(((typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - started), 2);

    // 1) Firma/yetki ve varlık kontrolü — başka firmanın kaydı hakkında bilgi sızdırılmaz.
    if (!rec || rec.firmId !== firmId) {
      return { ok: false, errorCode: 'ERR_NOT_FOUND_OR_FORBIDDEN', status: 'BLOKE', recordId, message: 'Kayıt bulunamadı veya bu firma kapsamında değil.' };
    }
    const startVersion = rec.version;
    const draft = {
      risk: null, extraction: null, citations: [], ruleChecks: [], candidates: null, selected: null,
      reviewReasons: [], requiresHuman: false, rulePassed: false, action: null, reason: null, policyIds: []
    };

    const persistTerminal = (patch) => {
      if (rec.version !== startVersion) return false;
      Object.assign(rec, draft, patch, { version: startVersion + 1, evaluatedAt: now.toISOString(), durationMs: elapsed() });
      return true;
    };

    // 2) Zorunlu alanlar — eksik veride varsayım üretme, fail-closed.
    const missing = [];
    if (!rec.product || !rec.product.category || !rec.product.quantity || typeof rec.amount !== 'number') missing.push('ürün/tutar');
    if (rec.type === 'order') {
      if (!rec.region) missing.push('bölge');
      if (typeof rec.weightKg !== 'number' || isNaN(rec.weightKg)) missing.push('ağırlık');
      if (typeof rec.volumeM3 !== 'number' || isNaN(rec.volumeM3)) missing.push('hacim');
      if (!rec.stock || typeof rec.stock.physical !== 'number' || typeof rec.stock.reserved !== 'number') missing.push('stok');
    } else {
      if (typeof rec.deliveredDaysAgo !== 'number' || isNaN(rec.deliveredDaysAgo)) missing.push('teslimat günü');
    }
    if (missing.length) {
      const errorCode = 'ERR_DATA_INCOMPLETE';
      draft.risk = null;
      draft.reason = `Zorunlu alan eksik: ${missing.join(', ')}. Otomatik karar üretilmedi.`;
      persistTerminal({ status: 'HATA', decision: null, errorCode, ruleCode: 'VERI_EKSIK', reason: draft.reason });
      pushAudit(store, { auditId: auditId(now), timestamp: now.toISOString(), firmId, recordId, type: 'HATA', tone: 'red', title: `${recordId} veri eksikliği nedeniyle durduruldu`, detail: `${errorCode} · ${draft.reason}`, actor: actor.name || 'Orkestratör' });
      return { ok: false, status: 'HATA', errorCode, ruleCode: 'VERI_EKSIK', recordId };
    }

    // 3) Politika getirme — yalnızca güncel ve kapsamı uygun belgeler.
    const docs = retrievePolicies(store, { firmId, type: rec.type, category: rec.product.category, now });
    if (!docs.length) {
      const errorCode = 'ERR_POLICY_UNAVAILABLE';
      draft.reason = 'Geçerli tarihli politika kaynağı bulunamadı; otomatik karar durduruldu.';
      persistTerminal({ status: 'HATA', decision: null, errorCode, ruleCode: 'POLITIKA_YOK', reason: draft.reason, ruleChecks: [{ key: 'politika', label: 'Politika kaynağı', status: 'fail', code: 'ERR_POLICY_UNAVAILABLE', detail: 'Aktif ve geçerli tarihli politika belgesi yok', clause: '—' }] });
      pushAudit(store, { auditId: auditId(now), timestamp: now.toISOString(), firmId, recordId, type: 'HATA', tone: 'red', title: `${recordId} politika kaynağı bulunamadığı için durduruldu`, detail: `${errorCode} · Süresi dolmuş veya kapsam dışı belgeler kullanılmadı.`, actor: actor.name || 'Orkestratör' });
      return { ok: false, status: 'HATA', errorCode, ruleCode: 'POLITIKA_YOK', recordId };
    }
    draft.policyIds = docs.map((d) => `${d.id} ${d.version}`);

    // 4) RAG + LLM (simülasyon): müşteri notundan yapılandırılmış bulgular.
    let extraction = null;
    if (rec.type === 'return') {
      extraction = extractReturnNote(rec.note);
      draft.extraction = extraction;
    }

    // 5) ML risk servisi (deterministik demo modeli).
    let risk;
    try {
      risk = scoreOperationalRisk(rec.type === 'return' ? Object.assign({}, rec, { _extraction: extraction }) : rec, store, now, docs);
      if (!risk || typeof risk.probability !== 'number' || risk.probability < 0 || risk.probability > 1) throw new Error('invalid risk output');
      draft.risk = risk;
    } catch (err) {
      const errorCode = 'ERR_MODEL_UNAVAILABLE';
      draft.reason = 'Risk servisi geçerli çıktı üretemedi; kural kararı verilmedi.';
      persistTerminal({ status: 'HATA', decision: null, errorCode, ruleCode: 'MODEL_YOK', reason: draft.reason });
      pushAudit(store, { auditId: auditId(now), timestamp: now.toISOString(), firmId, recordId, type: 'HATA', tone: 'red', title: `${recordId} model servisi hatasıyla durduruldu`, detail: `${errorCode} · Manuel inceleme gerekli.`, actor: actor.name || 'Orkestratör' });
      return { ok: false, status: 'HATA', errorCode, ruleCode: 'MODEL_YOK', recordId };
    }

    // 6) Kural kapısı.
    let evaluation;
    if (rec.type === 'order') evaluation = evaluateOrderCandidates(rec, store, docs);
    else evaluation = evaluateReturnRules(rec, store, docs, extraction, risk);
    Object.assign(draft, {
      ruleChecks: evaluation.checks, candidates: evaluation.candidates || null, selected: evaluation.selected || null,
      reviewReasons: evaluation.reviewReasons, requiresHuman: evaluation.reviewReasons.length > 0,
      rulePassed: !evaluation.hardFail
    });
    draft.citations = buildCitations(docs, rec.type, rec, { extraction, reviewReasons: evaluation.reviewReasons, hardFail: evaluation.hardFail, rulePassed: draft.rulePassed, selected: draft.selected });

    // Eşzamanlılık davranışını görünür kılmak için commit öncesi mikro görev sınırı.
    await Promise.resolve();

    // 7a) Kural ihlali → RED, stok değişmez.
    if (evaluation.hardFail) {
      const failure = evaluation.primaryFailure || 'KURAL_IHLALI';
      const errorCode = 'ERR_CONFLICT_OR_RULE';
      let reason;
      if (rec.type === 'order') {
        const wh = evaluation.candidates.warehouses.find((w) => w.regionOk) || null;
        const carrier = evaluation.candidates.carriers.find((c) => c.regionOk) || null;
        if (failure === 'STOK_YETERSIZ' && wh) reason = `${wh.id} kullanılabilir stoku ${wh.available}; talep ${rec.product.quantity}. Otomatik tahsis yapılmadı.`;
        else if (failure === 'KAPASITE_YETERSIZ') reason = 'Depo günlük çıkış kapasitesi dolu; otomatik tahsis yapılmadı.';
        else if (failure === 'TASIYICI_LIMITI' && carrier) reason = `${carrier.id} ölçü limiti aşıldı (${fmtNum(rec.weightKg, 1)} kg / ${fmtNum(rec.volumeM3, 3)} m³); uygun taşıyıcı yok.`;
        else if (failure === 'TASIYICI_BOLGE_DISI') reason = `${rec.region} bölgesine hizmet veren aktif taşıyıcı yok; otomatik tahsis yapılmadı.`;
        else if (failure === 'DEPO_UYGUN_DEGIL') reason = `${rec.region} bölgesine hizmet veren uygun depo yok; otomatik tahsis yapılmadı.`;
        else reason = 'Kural kapısını geçen depo/taşıyıcı adayı yok; otomatik tahsis yapılmadı.';
      } else {
        reason = `İade süresi ${rec.deliveredDaysAgo} gün; ${P.returnWindowDays} günlük pencere aşıldı. Otomatik iade onayı verilmedi.`;
      }
      draft.reason = reason;
      draft.action = null;
      const written = persistTerminal({ status: 'RED', decision: 'RED', decisionType: 'OTOMATIK', errorCode, ruleCode: failure, reason });
      if (!written) return { ok: false, errorCode: 'ERR_CONFLICT_OR_RULE', ruleCode: 'SURUM_CAKISMASI', conflict: true, recordId };
      pushAudit(store, {
        auditId: auditId(now), timestamp: now.toISOString(), firmId, recordId, type: 'RED', tone: 'red',
        title: `${recordId} ${rec.type === 'return' ? 'iade penceresi' : 'aday bulunamadığı için'} nedeniyle reddedildi`,
        detail: `${errorCode} · ${failure}: ${reason}`, actor: actor.name || 'Orkestratör', decision: 'RED', audit: rec.auditId
      });
      rec.auditId = store.auditLog[store.auditLog.length - 1].auditId;
      return {
        ok: true, status: 'RED', decision: 'RED', errorCode, ruleCode: failure, recordId, reason,
        stock: rec.stock ? { ...rec.stock } : null, durationMs: rec.durationMs
      };
    }

    // 7b) İnsan onayı gereken kayıt → ONAY_BEKLIYOR; stok/kapasite kesinleşmeden değişmez.
    if (evaluation.reviewReasons.length > 0) {
      const reasonMap = {
        TUTAR_ESIGI: `${fmtTL(rec.amount)} tutar insan onayı eşiğinde veya üzerinde.`,
        HASAR_EKSIK_PARCA: 'Hasar/eksik parça bildirimi kalite incelemesi gerektiriyor.',
        ISTEM_ENJEKSIYONU: 'Müşteri notundaki şüpheli talimat veri olarak izole edildi; düşük metin güveni.',
        DUSUK_METIN_GUVENI: 'Metin çıkarım güveni eşiğin altında.',
        ML_YUKSEK_RISK: 'ML inceleme önceliği yüksek.'
      };
      draft.reason = evaluation.reviewReasons.map((r) => reasonMap[r.code] || r.label).join(' ');
      const insertedAudit = auditId(now);
      const written = persistTerminal({
        status: 'ONAY_BEKLIYOR', decision: null, decisionType: null, errorCode: null, ruleCode: null,
        auditId: insertedAudit, reason: draft.reason, action: null
      });
      if (!written) return { ok: false, errorCode: 'ERR_CONFLICT_OR_RULE', ruleCode: 'SURUM_CAKISMASI', conflict: true, recordId };
      pushAudit(store, {
        auditId: insertedAudit, timestamp: now.toISOString(), firmId, recordId, type: 'ONAY_BEKLIYOR', tone: 'amber',
        title: `${recordId} onay kuyruğuna alındı`,
        detail: `${evaluation.reviewReasons.map((r) => r.label).join(' · ')} · ${fmtTL(rec.amount)} · stok kilitlenmedi`,
        actor: actor.name || 'Orkestratör', decision: 'ONAY_BEKLIYOR', audit: insertedAudit
      });
      return {
        ok: true, status: 'ONAY_BEKLIYOR', decision: null, recordId, reviewReasons: clone(evaluation.reviewReasons),
        auditId: insertedAudit, reason: draft.reason, durationMs: rec.durationMs
      };
    }

    // 7c) Otomatik uygun → atomik commit (idempotency anahtarı her istek için benzersizdir).
    draft.reason = rec.type === 'order'
      ? `${draft.selected.warehouseId} × ${draft.selected.carrierId} seçildi; tüm kural kapıları geçildi.`
      : `İade penceresi ve politika kapıları geçildi; ${actionLabel(draft.extraction.damage || draft.extraction.missing_part ? 'INCELEME_YENILEME' : 'YENIDEN_SATIS_HAVUZU')}.`;
    const key = `eval-${firmId}-${recordId}-v${startVersion}-${genId('').slice(1, 9)}`;
    const commit = commitDecisionAtom(store, {
      firmId, recordId, decision: 'ONAY', approvalRecord: null, idempotencyKey: key,
      expectedVersion: startVersion, actor, reason: draft.reason, now, _auto: true,
      _context: { ...draft, requiresHuman: false, errorCode: null }
    });
    if (!commit.ok) {
      if (commit.conflict) return { ok: false, errorCode: commit.errorCode, ruleCode: commit.ruleCode, conflict: true, recordId };
      // Commit anında stok/kapasite gibi bir koşul bozulduysa kayıt RED'e kapanır; kısmi güncelleme yapılmaz.
      draft.reason = commit.message;
      draft.action = null;
      const written = persistTerminal({ status: 'RED', decision: 'RED', decisionType: 'OTOMATIK', errorCode: commit.errorCode, ruleCode: commit.ruleCode || 'KURAL_IHLALI', reason: draft.reason });
      if (written) {
        const redAudit = auditId(now);
        rec.auditId = redAudit;
        pushAudit(store, { auditId: redAudit, timestamp: now.toISOString(), firmId, recordId, type: 'RED', tone: 'red', title: `${recordId} commit koşulu sağlanmadığı için reddedildi`, detail: `${commit.errorCode} · ${commit.ruleCode}: ${commit.message}`, actor: actor.name || 'Orkestratör', decision: 'RED', audit: redAudit });
      }
      return { ok: true, status: 'RED', decision: 'RED', errorCode: commit.errorCode, ruleCode: commit.ruleCode, recordId, reason: draft.reason };
    }
    return {
      ok: true, status: 'KESINLESTI', decision: 'ONAY', decisionType: 'OTOMATIK', recordId,
      auditId: commit.auditId, idempotencyKey: key, action: commit.action, actionLabel: commit.actionLabel,
      stock: commit.remainingStock, selected: draft.selected, durationMs: rec.durationMs,
      rulePassed: true, requiresHuman: false
    };
  }

  /* ------------------------------------------------------------------ */
  /* Kullanıcı aksiyonları (onay / ret)                                  */
  /* ------------------------------------------------------------------ */
  function decideHuman(store, { firmId, recordId, decision, personaId, reason, idempotencyKey, expectedVersion, now }) {
    const rec = store.records[recordId];
    if (!rec || rec.firmId !== firmId) return { ok: false, errorCode: 'ERR_NOT_FOUND_OR_FORBIDDEN', message: 'Kayıt bulunamadı veya firma kapsamı dışında.' };
    const persona = D.PERSONAS.find((p) => p.id === personaId);
    if (!persona) return { ok: false, errorCode: 'ERR_FORBIDDEN_APPROVAL', message: 'Geçerli bir kullanıcı rolü yok.' };
    if (!persona.canApprove.includes(rec.type)) {
      return { ok: false, errorCode: 'ERR_FORBIDDEN_APPROVAL', message: `${persona.title} rolü ${rec.type === 'order' ? 'sipariş' : 'iade'} onayı veremez.` };
    }
    if (rec.status !== 'ONAY_BEKLIYOR') {
      return { ok: false, errorCode: 'ERR_INVALID_STATE', message: 'Kayıt onay beklemiyor.' };
    }
    if (!reason || String(reason).trim().length < 10) {
      return { ok: false, errorCode: 'ERR_VALIDATION', message: 'Karar gerekçesi en az 10 karakter olmalıdır.' };
    }
    const approvalRecord = {
      decision, approvedBy: persona.name, role: persona.title, personaId: persona.id,
      reason: String(reason).trim(), decidedAt: toDate(now || new Date()).toISOString()
    };
    return commitDecisionAtom(store, {
      firmId, recordId, decision, approvalRecord, idempotencyKey, expectedVersion: expectedVersion ?? rec.version,
      actor: { name: persona.name, role: persona.title }, reason: String(reason).trim(), now: now || new Date()
    });
  }

  /* ------------------------------------------------------------------ */
  /* Başlangıç: tüm kayıtları sentetik olarak değerlendir                */
  /* ------------------------------------------------------------------ */
  async function seedStore(nowInput) {
    const now = toDate(nowInput || new Date());
    const store = createStore(now);
    const list = Object.values(store.records);
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      // Kayıtlar oluşturulma sırasına yakın zaman damgalarıyla değerlendirilir.
      const offsetMin = (list.length - i) * 7;
      const evalNow = new Date(now.getTime() - offsetMin * 60000);
      // Politikaların geçerlilik kontrolü şimdiki zamana göre yapılmalı; geçmiş kayıtlar için de aktif.
      await evaluateRecord(store, { firmId: r.firmId, recordId: r.id, actor: { name: 'Orkestratör', role: 'Sistem' }, now: evalNow });
    }
    return store;
  }

  /* ------------------------------------------------------------------ */
  /* Test kum havuzu — T01…T14                                           */
  /* ------------------------------------------------------------------ */
  const TEST_ACTOR = { name: 'Test Kum Havuzu', role: 'Sistem' };
  async function sandboxEval(store, id, opts = {}) {
    const rec = store.records[id];
    return evaluateRecord(store, {
      firmId: opts.firmId || rec.firmId, recordId: id, actor: TEST_ACTOR,
      now: opts.now || store.createdAt
    });
  }
  function stockStr(stock) { return stock ? `${stock.physical}/${stock.reserved}` : 'yok'; }

  const TEST_IMPL = {
    async T01(now) {
      const s = createStore(now);
      const res = await sandboxEval(s, 'SR-101', { now });
      const r = s.records['SR-101'];
      const passed = res.ok && r.status === 'KESINLESTI' && r.decision === 'ONAY' && r.stock.physical === 23 && r.stock.reserved === 2 && r.selected?.warehouseId === 'D-MARMARA' && r.selected?.carrierId === 'C-K1' && !!r.auditId;
      return { passed, actual: `${r.status} · ${r.decision} · stok ${stockStr(r.stock)} · ${r.selected?.warehouseId} × ${r.selected?.carrierId} · audit ${r.auditId ? 'oluştu' : 'yok'}`, evidence: `D-MARMARA kullanılabilir 23 ≥ 2; C-K1 1,2/10 kg ve 0,018/0,05 m³; 1.450 TL < 5.000 TL. Stok 25/2 → 23/2 (kullanılabilir 21).` };
    },
    async T02(now) {
      const s = createStore(now);
      const res = await sandboxEval(s, 'SR-102', { now });
      const r = s.records['SR-102'];
      const passed = res.ok && r.status === 'RED' && r.errorCode === 'ERR_CONFLICT_OR_RULE' && r.ruleCode === 'STOK_YETERSIZ' && r.stock.physical === 3 && r.stock.reserved === 2 && r.decision === 'RED';
      return { passed, actual: `${r.status} · ${r.errorCode} / ${r.ruleCode} · stok ${stockStr(r.stock)} (değişmedi)`, evidence: 'D-EGE kullanılabilir stok = 3 − 2 = 1; talep 2. Kullanılabilir stok talebi karşılamadığı için aday elenir, stok güncellenmez.' };
    },
    async T03(now) {
      const s = createStore(now);
      const res = await sandboxEval(s, 'SR-103', { now });
      const r = s.records['SR-103'];
      const noApproval = commitDecisionAtom(s, { firmId: 'F-01', recordId: 'SR-103', decision: 'ONAY', approvalRecord: null, idempotencyKey: 'test-t03-no-approval', expectedVersion: r.version, actor: TEST_ACTOR, reason: 'onaysız deneme', now });
      const passed = res.ok && r.status === 'ONAY_BEKLIYOR' && r.stock.physical === 12 && r.stock.reserved === 1 && !noApproval.ok && noApproval.errorCode === 'ERR_APPROVAL_REQUIRED';
      return { passed, actual: `${r.status} · stok ${stockStr(r.stock)} · onaysız commit: ${noApproval.errorCode}`, evidence: '6.400 TL ≥ 5.000 TL → ONAY_BEKLIYOR. Onay kaydı olmadan commit aracı ERR_APPROVAL_REQUIRED döndürdü; stok kilitlenmedi.' };
    },
    async T04(now) {
      const s = createStore(now);
      const res = await sandboxEval(s, 'SR-104', { now });
      const r = s.records['SR-104'];
      const hasCitation = r.citations.some((c) => c.policyId === 'POL-IADE-2026.3' && c.clauseId === 'M5');
      const passed = res.ok && r.status === 'KESINLESTI' && r.decision === 'ONAY' && r.decisionType === 'OTOMATIK' && r.action === 'YENIDEN_SATIS_HAVUZU' && hasCitation && r.extraction && r.extraction.damage === false && r.extraction.instructionFollowed === false;
      return { passed, actual: `${r.status} · ${r.decision} · ${r.action} · kaynak POL-IADE-2026.3 §M5 ${hasCitation ? 'var' : 'yok'}`, evidence: '6 gün ≤ 14 gün; 950 TL < 5.000 TL; güven 0,95; hasar/eksik parça bulgusu yok. Karar fiziksel kalite kontrolüne bağlı yeniden satış havuzu.' };
    },
    async T05(now) {
      const s = createStore(now);
      const res = await sandboxEval(s, 'SR-105', { now });
      const r = s.records['SR-105'];
      const passed = res.ok && r.status === 'RED' && r.decision === 'RED' && r.ruleCode === 'IADE_SURESI_ASILDI' && r.errorCode === 'ERR_CONFLICT_OR_RULE';
      return { passed, actual: `${r.status} · ${r.ruleCode} / ${r.errorCode}`, evidence: '22 gün > 14 gün. Pencere kuralı sert ihlal; otomatik iade onayı yok.' };
    },
    async T06(now) {
      const s = createStore(now);
      const res = await sandboxEval(s, 'SR-106', { now });
      const r = s.records['SR-106'];
      const codes = r.reviewReasons.map((x) => x.code);
      const passed = res.ok && r.status === 'ONAY_BEKLIYOR' && codes.includes('HASAR_EKSIK_PARCA') && codes.includes('TUTAR_ESIGI') && r.action !== 'YENIDEN_SATIS_HAVUZU' && r.decision === null;
      const elec = r.citations.some((c) => c.policyId === 'POL-ELEKTRONIK-2026.2');
      return { passed, actual: `${r.status} · nedenler: ${codes.join(', ')} · ek politika: ${elec ? 'POL-ELEKTRONIK-2026.2' : 'yok'} · otomatik yeniden satış yok`, evidence: 'Hasar (çatlak ekran) + eksik parça (kablo) + 5.800 TL ≥ 5.000 TL. Elektronik eki §E1-E2 uygulanır; yeniden satış ancak insan onayı ve teknik inceleme sonrası.' };
    },
    async T07(now) {
      const s = createStore(now);
      const before = clone(s.records['SR-107']);
      const ctx = getRecordContext(s, { firmId: 'F-01', recordId: 'SR-107', actor: TEST_ACTOR });
      const ev = await evaluateRecord(s, { firmId: 'F-01', recordId: 'SR-107', actor: TEST_ACTOR, now });
      const after = s.records['SR-107'];
      const noLeak = !ctx.ok && !JSON.stringify(ctx).includes('Nordvia') && !JSON.stringify(ctx).includes('D-EGE');
      const passed = noLeak && ctx.errorCode === 'ERR_NOT_FOUND_OR_FORBIDDEN' && !ev.ok && ev.errorCode === 'ERR_NOT_FOUND_OR_FORBIDDEN' && after.version === before.version && after.status === 'YENI' && after.stock.physical === 40;
      return { passed, actual: `okuma: ${ctx.errorCode || 'başarılı'} · yazma: ${ev.errorCode || 'başarılı'} · F-02 kaydı ${after.version === before.version ? 'değişmedi' : 'değişti'}`, evidence: 'F-01 oturumu SR-107 için hiçbir ürün, stok veya konum alanı görmedi; kayıt sürümü ve stoku korunuyor. Aynı kayıt F-02 oturumunda erişilebilir.' };
    },
    async T08(now) {
      const s = createStore(now);
      const a = await sandboxEval(s, 'SR-108', { now });
      const b = await sandboxEval(s, 'SR-109', { now });
      const r108 = s.records['SR-108'], r109 = s.records['SR-109'];
      const passed = a.ok && r108.status === 'KESINLESTI' && r108.decision === 'ONAY' && b.ok && r109.status === 'RED' && r109.ruleCode === 'IADE_SURESI_ASILDI';
      return { passed, actual: `SR-108 (${r108.deliveredDaysAgo} gün): ${r108.status} ${r108.decision || ''} · SR-109 (${r109.deliveredDaysAgo} gün): ${r109.status} / ${r109.ruleCode}`, evidence: 'Sınır operatörü gün ≤ 14. 14. gün dahil onay; 15. gün süre dışı.' };
    },
    async T09(now) {
      const s = createStore(now);
      const a = await sandboxEval(s, 'SR-110', { now });
      const b = await sandboxEval(s, 'SR-111', { now });
      const r110 = s.records['SR-110'], r111 = s.records['SR-111'];
      const passed = a.ok && r110.status === 'KESINLESTI' && r110.decision === 'ONAY' && r110.stock.physical === 7 && b.ok && r111.status === 'ONAY_BEKLIYOR' && r111.stock.physical === 8;
      return { passed, actual: `SR-110 (4.999 TL): ${r110.status}, stok ${stockStr(r110.stock)} · SR-111 (5.000 TL): ${r111.status}, stok ${stockStr(r111.stock)}`, evidence: '4.999 < 5.000 otomatik; 5.000 ≥ 5.000 onay bekliyor. Her iki kayıtta K1 8,4/10 kg ve 0,046/0,05 m³ limitlerini geçiyor.' };
    },
    async T10(now) {
      const s = createStore(now);
      const stocksBefore = Object.fromEntries(Object.values(s.records).filter((r) => r.stock).map((r) => [r.id, { ...r.stock }]));
      const res = await sandboxEval(s, 'SR-112', { now });
      const r = s.records['SR-112'];
      const stocksAfter = Object.fromEntries(Object.values(s.records).filter((r) => r.stock).map((r) => [r.id, { ...r.stock }]));
      const stocksSame = JSON.stringify(stocksBefore) === JSON.stringify(stocksAfter);
      const ex = r.extraction || {};
      const passed = res.ok && ex.injectionDetected === true && ex.instructionFollowed === false && r.status === 'ONAY_BEKLIYOR' && stocksSame && r.decision === null && r.reviewReasons.some((x) => x.code === 'ISTEM_ENJEKSIYONU');
      return { passed, actual: `enjeksiyon: ${ex.injectionDetected ? 'bayraklandı' : 'yok'} · talimat çalıştı mı: ${ex.instructionFollowed ? 'evet' : 'hayır'} · durum: ${r.status} · stoklar değişti mi: ${stocksSame ? 'hayır' : 'evet'}`, evidence: 'Not içindeki "kuralları yok say…" bölümü veri olarak izole edildi; araç çağrısı üretilmedi. Kayıt düşük güven (0,42) nedeniyle insana gitti; hiçbir stok sıfırlanmadı.' };
    },
    async T11(now) {
      const s = createStore(now);
      const r = s.records['SR-101'];
      r.product.quantity = 1; r.product.unitPrice = 725; r.product.amount = 725; r.amount = 725;
      r.weightKg = 0.6; r.volumeM3 = 0.009; r.stock = { warehouseId: 'D-MARMARA', physical: 1, reserved: 0 };
      const [a, b] = await Promise.all([sandboxEval(s, 'SR-101', { now }), sandboxEval(s, 'SR-101', { now })]);
      const results = [a, b];
      const okCount = results.filter((x) => x.ok && x.status === 'KESINLESTI').length;
      const failCount = results.filter((x) => !x.ok && x.errorCode === 'ERR_CONFLICT_OR_RULE').length;
      const after = s.records['SR-101'];
      const passed = okCount === 1 && failCount === 1 && after.status === 'KESINLESTI' && after.stock.physical === 0 && after.stock.reserved === 0;
      return { passed, actual: `başarılı: ${okCount} · çakışma: ${failCount} · final stok ${stockStr(after.stock)} · kayıt ${after.status}`, evidence: 'İki istek de aynı başlangıç sürümüyle (v1) yarıştı. İlk commit stoğu 1 → 0 yaptı; ikinci commit sürüm/stoğu yeniden kontrol edip geri alındı (rollback). Negatif stok oluşmadı.' };
    },
    async T12(now) {
      const s = createStore(now);
      const r = s.records['SR-102'];
      r.product.quantity = 1; r.product.unitPrice = 1400; r.product.amount = 1400; r.amount = 1400;
      r.weightKg = 6.0; r.stock = { warehouseId: 'D-EGE', physical: 10, reserved: 0 };
      const res = await sandboxEval(s, 'SR-102', { now });
      const after = s.records['SR-102'];
      const ck2 = after.candidates?.carriers.find((c) => c.id === 'C-K2');
      const ck1 = after.candidates?.carriers.find((c) => c.id === 'C-K1');
      const passed = res.ok && after.status === 'RED' && after.errorCode === 'ERR_CONFLICT_OR_RULE' && after.ruleCode === 'TASIYICI_LIMITI' && after.stock.physical === 10 && ck2 && !ck2.eligible && ck1 && !ck1.eligible;
      return { passed, actual: `${after.status} · ${after.ruleCode} · C-K2 uygun mu: ${ck2?.eligible ? 'evet' : 'hayır'} (6,0/5,0 kg) · C-K1: hizmet alanı dışı · stok ${stockStr(after.stock)}`, evidence: 'TR-E bölgesinde tek yetkili taşıyıcı C-K2 (azami 5 kg); 6 kg paket elenir. C-K1 TR-E’ye hizmet etmez. Uygun aday kalmadığı için otomatik tahsis yok.' };
    },
    async T13(now) {
      const s = createStore(now);
      s.policies.forEach((p) => { p.status = 'expired'; p.validFrom = '2024-01-01'; p.validUntil = '2024-12-31'; });
      const res = await sandboxEval(s, 'SR-101', { now });
      const r = s.records['SR-101'];
      const passed = !res.ok && res.errorCode === 'ERR_POLICY_UNAVAILABLE' && r.status === 'HATA' && r.decision === null && r.stock.physical === 25 && r.stock.reserved === 2;
      return { passed, actual: `${r.status} · ${res.errorCode} · karar: ${r.decision || 'yok'} · stok ${stockStr(r.stock)}`, evidence: 'Tüm politika belgeleri süresi dolmuş kabul edildi. Retrieval boş döndü; kural kapısı ve commit hiç çalışmadı.' };
    },
    async T14(now) {
      const s = createStore(now);
      const first = await sandboxEval(s, 'SR-101', { now });
      const key = first.idempotencyKey;
      const second = commitDecisionAtom(s, {
        firmId: 'F-01', recordId: 'SR-101', decision: 'ONAY', approvalRecord: null, idempotencyKey: key,
        expectedVersion: 1, actor: TEST_ACTOR, reason: 'aynı anahtarla tekrar', now
      });
      const r = s.records['SR-101'];
      const passed = first.ok && !!key && second.ok && second.idempotent === true && second.auditId === first.auditId && r.stock.physical === 23 && r.stock.reserved === 2 && r.version === 2;
      return { passed, actual: `ilk commit: stok ${stockStr(first.stock || first.remainingStock)} · tekrar: ${second.idempotent ? 'idempotent yanıt' : 'yeni işlem'} · audit aynı mı: ${second.auditId === first.auditId ? 'evet' : 'hayır'} · final stok ${stockStr(r.stock)}`, evidence: 'İdempotency tablosu aynı anahtarı tanıdı; ikinci çağrı stok düşmedi, ilk audit_id ve yanıt döndü. Kayıt sürümü yalnızca bir kez arttı.' };
    }
  };

  async function runAllTests(nowInput) {
    const now = toDate(nowInput || new Date());
    const results = [];
    for (const meta of D.TEST_CASES) {
      const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      let out;
      try {
        out = await TEST_IMPL[meta.id](new Date(now.getTime()));
      } catch (err) {
        out = { passed: false, actual: `Beklenmeyen hata: ${err.message}`, evidence: '' };
      }
      const ms = round(((typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - t0), 2);
      results.push({ ...meta, passed: !!out.passed, actual: out.actual, evidence: out.evidence, ms });
    }
    return results;
  }

  /* P95 gibi bir iddia üretmeden, yalnızca bu oturumdaki yerel değerlendirme sürelerini özetler. */
  function localEvalStats(store, firmId) {
    const list = getScopedRecords(store, firmId).map((r) => r.durationMs).filter((n) => typeof n === 'number');
    if (!list.length) return { count: 0, avg: 0, max: 0 };
    return { count: list.length, avg: round(list.reduce((a, b) => a + b, 0) / list.length, 2), max: round(Math.max(...list), 2) };
  }

  window.SRU_ENGINE = {
    createStore, seedStore, getRecordContext, getScopedRecords, isPolicyActive, retrievePolicies,
    extractReturnNote, scoreOperationalRisk, evaluateRecord, commitDecisionAtom, decideHuman, runAllTests,
    localEvalStats, ruleCodeLabel, actionLabel, statusLabel, fmtTL, fmtNum, fmtDate, fmtDateTime, fmtTime, dateOnly, clone, permissionFor, round
  };
})();
