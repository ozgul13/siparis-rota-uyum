/* SiparişRota Uyum — Uygulama başlatma */
(function () {
  'use strict';

  window.SRU_BOOT().catch(function (err) {
    if (window.console && console.error) console.error(err);
    var root = document.getElementById('view');
    if (root) {
      root.innerHTML = '<div class="empty"><div class="empty-icon"><svg class="icon" aria-hidden="true"><use href="#i-alert"/></svg></div><strong>Uygulama başlatılamadı</strong>Sayfayı yenileyin veya tarayıcı depolamasını temizleyip “Demoyu sıfırla” seçeneğini kullanın.</div>';
    }
  });
})();
