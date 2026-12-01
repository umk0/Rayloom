// SPDX-License-Identifier: GPL-2.0-or-later
const keys = ['starting', 'preparing', 'installing', 'downloading', 'verifying', 'updating',
  'restoring', 'opening', 'error', 'busy', 'close', 'retry'];

const catalog = {
  en: ['Starting Rayloom…', 'Preparing installation…', 'Installing Rayloom…', 'Downloading update…', 'Verifying update…', 'Installing update…', 'Restoring previous version…', 'Opening Rayloom…', 'Rayloom could not continue', 'Exit Rayloom and its background engine, then try again.', 'Close', 'Try again'],
  ru: ['Запускаем Rayloom…', 'Подготавливаем установку…', 'Устанавливаем Rayloom…', 'Загружаем обновление…', 'Проверяем обновление…', 'Устанавливаем обновление…', 'Восстанавливаем предыдущую версию…', 'Открываем Rayloom…', 'Не удалось продолжить', 'Завершите Rayloom и фоновый движок, затем повторите попытку.', 'Закрыть', 'Повторить'],
  es: ['Iniciando Rayloom…', 'Preparando la instalación…', 'Instalando Rayloom…', 'Descargando la actualización…', 'Verificando la actualización…', 'Instalando la actualización…', 'Restaurando la versión anterior…', 'Abriendo Rayloom…', 'Rayloom no pudo continuar', 'Cierra Rayloom y su motor en segundo plano e inténtalo de nuevo.', 'Cerrar', 'Reintentar'],
  de: ['Rayloom wird gestartet…', 'Installation wird vorbereitet…', 'Rayloom wird installiert…', 'Update wird heruntergeladen…', 'Update wird überprüft…', 'Update wird installiert…', 'Vorherige Version wird wiederhergestellt…', 'Rayloom wird geöffnet…', 'Rayloom konnte nicht fortfahren', 'Beende Rayloom und den Hintergrunddienst und versuche es erneut.', 'Schließen', 'Erneut versuchen'],
  fr: ['Démarrage de Rayloom…', 'Préparation de l’installation…', 'Installation de Rayloom…', 'Téléchargement de la mise à jour…', 'Vérification de la mise à jour…', 'Installation de la mise à jour…', 'Restauration de la version précédente…', 'Ouverture de Rayloom…', 'Rayloom n’a pas pu continuer', 'Quittez Rayloom et son moteur en arrière-plan, puis réessayez.', 'Fermer', 'Réessayer'],
  pt: ['Iniciando o Rayloom…', 'Preparando a instalação…', 'Instalando o Rayloom…', 'Baixando a atualização…', 'Verificando a atualização…', 'Instalando a atualização…', 'Restaurando a versão anterior…', 'Abrindo o Rayloom…', 'O Rayloom não pôde continuar', 'Feche o Rayloom e o mecanismo em segundo plano e tente novamente.', 'Fechar', 'Tentar novamente'],
  it: ['Avvio di Rayloom…', 'Preparazione dell’installazione…', 'Installazione di Rayloom…', 'Download dell’aggiornamento…', 'Verifica dell’aggiornamento…', 'Installazione dell’aggiornamento…', 'Ripristino della versione precedente…', 'Apertura di Rayloom…', 'Rayloom non ha potuto continuare', 'Chiudi Rayloom e il motore in background e riprova.', 'Chiudi', 'Riprova'],
  pl: ['Uruchamianie Rayloom…', 'Przygotowywanie instalacji…', 'Instalowanie Rayloom…', 'Pobieranie aktualizacji…', 'Sprawdzanie aktualizacji…', 'Instalowanie aktualizacji…', 'Przywracanie poprzedniej wersji…', 'Otwieranie Rayloom…', 'Rayloom nie mógł kontynuować', 'Zamknij Rayloom oraz silnik działający w tle i spróbuj ponownie.', 'Zamknij', 'Spróbuj ponownie'],
  tr: ['Rayloom başlatılıyor…', 'Kurulum hazırlanıyor…', 'Rayloom kuruluyor…', 'Güncelleme indiriliyor…', 'Güncelleme doğrulanıyor…', 'Güncelleme kuruluyor…', 'Önceki sürüm geri yükleniyor…', 'Rayloom açılıyor…', 'Rayloom devam edemedi', 'Rayloom’u ve arka plan motorunu kapatıp yeniden deneyin.', 'Kapat', 'Yeniden dene'],
  uk: ['Запускаємо Rayloom…', 'Готуємо встановлення…', 'Встановлюємо Rayloom…', 'Завантажуємо оновлення…', 'Перевіряємо оновлення…', 'Встановлюємо оновлення…', 'Відновлюємо попередню версію…', 'Відкриваємо Rayloom…', 'Не вдалося продовжити', 'Закрийте Rayloom і фоновий рушій, потім спробуйте ще раз.', 'Закрити', 'Спробувати ще раз'],
  ja: ['Rayloom を起動しています…', 'インストールを準備しています…', 'Rayloom をインストールしています…', 'アップデートをダウンロードしています…', 'アップデートを確認しています…', 'アップデートをインストールしています…', '以前のバージョンを復元しています…', 'Rayloom を開いています…', 'Rayloom を続行できませんでした', 'Rayloom とバックグラウンドエンジンを終了してから、もう一度お試しください。', '閉じる', '再試行'],
  ko: ['Rayloom 시작 중…', '설치 준비 중…', 'Rayloom 설치 중…', '업데이트 다운로드 중…', '업데이트 확인 중…', '업데이트 설치 중…', '이전 버전 복원 중…', 'Rayloom 여는 중…', 'Rayloom을 계속할 수 없습니다', 'Rayloom과 백그라운드 엔진을 종료한 뒤 다시 시도하세요.', '닫기', '다시 시도'],
  'zh-Hans': ['正在启动 Rayloom…', '正在准备安装…', '正在安装 Rayloom…', '正在下载更新…', '正在验证更新…', '正在安装更新…', '正在恢复上一版本…', '正在打开 Rayloom…', 'Rayloom 无法继续', '请退出 Rayloom 及其后台引擎，然后重试。', '关闭', '重试'],
  'zh-Hant': ['正在啟動 Rayloom…', '正在準備安裝…', '正在安裝 Rayloom…', '正在下載更新…', '正在驗證更新…', '正在安裝更新…', '正在還原上一版本…', '正在開啟 Rayloom…', 'Rayloom 無法繼續', '請結束 Rayloom 及其背景引擎，然後再試一次。', '關閉', '再試一次'],
  ar: ['جارٍ تشغيل Rayloom…', 'جارٍ التحضير للتثبيت…', 'جارٍ تثبيت Rayloom…', 'جارٍ تنزيل التحديث…', 'جارٍ التحقق من التحديث…', 'جارٍ تثبيت التحديث…', 'جارٍ استعادة الإصدار السابق…', 'جارٍ فتح Rayloom…', 'تعذّر على Rayloom المتابعة', 'أغلق Rayloom ومحرّك الخلفية، ثم أعد المحاولة.', 'إغلاق', 'إعادة المحاولة'],
  hi: ['Rayloom शुरू हो रहा है…', 'इंस्टॉलेशन की तैयारी हो रही है…', 'Rayloom इंस्टॉल हो रहा है…', 'अपडेट डाउनलोड हो रहा है…', 'अपडेट की जाँच हो रही है…', 'अपडेट इंस्टॉल हो रहा है…', 'पिछला संस्करण बहाल हो रहा है…', 'Rayloom खुल रहा है…', 'Rayloom आगे नहीं बढ़ सका', 'Rayloom और बैकग्राउंड इंजन बंद करके दोबारा कोशिश करें।', 'बंद करें', 'फिर कोशिश करें'],
  id: ['Memulai Rayloom…', 'Menyiapkan instalasi…', 'Menginstal Rayloom…', 'Mengunduh pembaruan…', 'Memverifikasi pembaruan…', 'Menginstal pembaruan…', 'Memulihkan versi sebelumnya…', 'Membuka Rayloom…', 'Rayloom tidak dapat melanjutkan', 'Tutup Rayloom dan mesin latar belakang, lalu coba lagi.', 'Tutup', 'Coba lagi'],
};

export const launcherLocales = Object.keys(catalog);

export function launcherLocale(preferences = []) {
  for (const preference of preferences) {
    let tag;
    try { tag = new Intl.Locale(preference.replaceAll('_', '-')); }
    catch { continue; }
    if (tag.language === 'zh') {
      const traditional = tag.script ? tag.script === 'Hant' : ['HK', 'MO', 'TW'].includes(tag.region);
      return traditional ? 'zh-Hant' : 'zh-Hans';
    }
    if (Object.hasOwn(catalog, tag.language)) return tag.language;
  }
  return 'en';
}

export function launcherLabels(locale) {
  const strings = catalog[locale] ?? catalog.en;
  return Object.fromEntries(keys.map((key, index) => [key, strings[index]]));
}
