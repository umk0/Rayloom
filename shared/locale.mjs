// SPDX-License-Identifier: GPL-2.0-or-later
export const languages=Object.freeze({
 en:'English',ru:'Русский',es:'Español',fr:'Français',de:'Deutsch',pt:'Português',
 'zh-Hans':'简体中文','zh-Hant':'繁體中文',hi:'हिन्दी',ar:'العربية',bn:'বাংলা',id:'Bahasa Indonesia',
 ur:'اردو',ja:'日本語',ko:'한국어',tr:'Türkçe',uk:'Українська',pl:'Polski',it:'Italiano',
});

export function resolveLocale(preferences=[]){
 for(const preference of preferences){
  let tag;
  try{tag=new Intl.Locale(preference.replaceAll('_','-'));}catch{continue;}
  if(tag.language==='zh')return tag.script==='Hant'||(!tag.script&&['HK','MO','TW'].includes(tag.region))?'zh-Hant':'zh-Hans';
  if(Object.hasOwn(languages,tag.language))return tag.language;
 }
 return 'en';
}

const keys=['light','devices','scenes','create','extensions','settings','desk','language','system',
 'firstRun','memory','memoryHelp','startup','startupHelp','permission','wait','skip','continue',
 'updates','updateHelp','check','available','apply','openRelease','installing','noRelease','current','checking','failed','updateReady'];
const messages={
 en:['My lighting','Devices','Scenes','Create','Extensions','Settings','My desk','Language','System language','Welcome to Rayloom','Use RGB lighting on memory modules','Windows will ask for permission to access your memory lighting.','Start lighting with Windows','Rayloom will restore your last scene when you sign in.','Approve the Windows prompt if it appears. Rayloom will then refresh your devices.','Wait for device discovery to finish.','Skip','Continue','Updates','Rayloom checks GitHub Releases at startup and every 6 hours.','Check for updates','Rayloom {version} is available','Update and restart','View release on GitHub','Installing the update…','No stable release yet','You are up to date','Checking for updates…','Could not update Rayloom','The update is ready to download.'],
 ru:['Мой свет','Устройства','Сцены','Создать','Расширения','Настройки','Мой стол','Язык','Язык системы','Первый запуск Rayloom','Использовать подсветку оперативной памяти','Windows попросит разрешение на доступ к RGB-подсветке модулей памяти.','Запускать подсветку вместе с Windows','Rayloom будет восстанавливать последнюю сцену при входе в систему.','Подтверди запрос Windows, если он появится. Затем Rayloom обновит список устройств.','Дождись завершения поиска устройств.','Пропустить','Продолжить','Обновления','Проверяем релизы Rayloom на GitHub при запуске и каждые 6 часов.','Проверить','Доступна Rayloom {version}','Обновить и перезапустить','Открыть релиз на GitHub','Устанавливаем обновление…','Стабильных релизов пока нет','У вас последняя версия','Проверяем обновления…','Не удалось обновить Rayloom','Обновление готово к загрузке.'],
 es:['Mi iluminación','Dispositivos','Escenas','Crear','Extensiones','Ajustes','Mi escritorio','Idioma','Idioma del sistema','Te damos la bienvenida a Rayloom','Usar la iluminación RGB de la memoria','Windows pedirá permiso para acceder a las luces de la memoria.','Iniciar la iluminación con Windows','Rayloom restaurará la última escena al iniciar sesión.','Acepta la solicitud de Windows si aparece. Rayloom actualizará la lista de dispositivos.','Espera a que termine la búsqueda de dispositivos.','Omitir','Continuar','Actualizaciones','Rayloom consulta los lanzamientos de GitHub al iniciarse y cada 6 horas.','Buscar actualizaciones','Rayloom {version} está disponible','Actualizar y reiniciar','Ver lanzamiento en GitHub','Instalando la actualización…','Aún no hay una versión estable','Tienes la versión más reciente','Buscando actualizaciones…','No se pudo actualizar Rayloom','La actualización está lista para descargar.'],
 fr:['Mon éclairage','Appareils','Scènes','Créer','Extensions','Paramètres','Mon bureau','Langue','Langue du système','Bienvenue dans Rayloom','Utiliser l’éclairage RVB de la mémoire','Windows demandera l’autorisation d’accéder à l’éclairage de la mémoire.','Démarrer l’éclairage avec Windows','Rayloom restaurera votre dernière scène à l’ouverture de session.','Acceptez la demande de Windows si elle apparaît. Rayloom actualisera ensuite les appareils.','Attendez la fin de la détection des appareils.','Ignorer','Continuer','Mises à jour','Rayloom consulte les versions sur GitHub au démarrage puis toutes les 6 heures.','Rechercher des mises à jour','Rayloom {version} est disponible','Mettre à jour et redémarrer','Voir la version sur GitHub','Installation de la mise à jour…','Aucune version stable pour le moment','Votre version est à jour','Recherche de mises à jour…','Impossible de mettre Rayloom à jour','La mise à jour est prête à être téléchargée.'],
 de:['Meine Beleuchtung','Geräte','Szenen','Erstellen','Erweiterungen','Einstellungen','Mein Schreibtisch','Sprache','Systemsprache','Willkommen bei Rayloom','RGB-Beleuchtung des Arbeitsspeichers verwenden','Windows fragt nach der Berechtigung für die Speicherbeleuchtung.','Beleuchtung mit Windows starten','Rayloom stellt bei der Anmeldung die letzte Szene wieder her.','Bestätige die Windows-Abfrage, falls sie erscheint. Danach aktualisiert Rayloom die Geräteliste.','Warte, bis die Gerätesuche abgeschlossen ist.','Überspringen','Weiter','Updates','Rayloom prüft beim Start und alle 6 Stunden auf neue GitHub-Releases.','Nach Updates suchen','Rayloom {version} ist verfügbar','Aktualisieren und neu starten','Release auf GitHub ansehen','Update wird installiert…','Noch keine stabile Version','Du hast die neueste Version','Suche nach Updates…','Rayloom konnte nicht aktualisiert werden','Das Update steht zum Download bereit.'],
 pt:['Minha iluminação','Dispositivos','Cenas','Criar','Extensões','Configurações','Minha mesa','Idioma','Idioma do sistema','Boas-vindas ao Rayloom','Usar a iluminação RGB da memória','O Windows pedirá permissão para acessar a iluminação da memória.','Iniciar a iluminação com o Windows','O Rayloom restaurará sua última cena ao entrar no sistema.','Aceite a solicitação do Windows se ela aparecer. O Rayloom atualizará a lista de dispositivos.','Aguarde a conclusão da busca de dispositivos.','Pular','Continuar','Atualizações','O Rayloom verifica as versões no GitHub ao iniciar e a cada 6 horas.','Buscar atualizações','O Rayloom {version} está disponível','Atualizar e reiniciar','Ver versão no GitHub','Instalando a atualização…','Ainda não há uma versão estável','Você está na versão mais recente','Buscando atualizações…','Não foi possível atualizar o Rayloom','A atualização está pronta para baixar.'],
 'zh-Hans':['我的灯光','设备','场景','创作','扩展','设置','我的桌面','语言','系统语言','欢迎使用 Rayloom','使用内存的 RGB 灯光','Windows 将请求访问内存灯光的权限。','随 Windows 启动灯光','登录时，Rayloom 会恢复上次使用的场景。','如果出现 Windows 权限提示，请允许访问。随后 Rayloom 会刷新设备列表。','请等待设备检测完成。','跳过','继续','更新','Rayloom 启动时及之后每隔 6 小时检查 GitHub 上的版本。','检查更新','Rayloom {version} 已发布','更新并重启','在 GitHub 上查看版本','正在安装更新…','暂无稳定版本','当前已是最新版本','正在检查更新…','无法更新 Rayloom','更新已可下载。'],
 'zh-Hant':['我的燈光','裝置','場景','創作','擴充功能','設定','我的桌面','語言','系統語言','歡迎使用 Rayloom','使用記憶體的 RGB 燈光','Windows 將要求存取記憶體燈光的權限。','隨 Windows 啟動燈光','登入時，Rayloom 會還原上次使用的場景。','如果出現 Windows 權限提示，請允許存取。Rayloom 接著會重新整理裝置清單。','請等待裝置偵測完成。','略過','繼續','更新','Rayloom 啟動時及之後每隔 6 小時會檢查 GitHub 上的版本。','檢查更新','Rayloom {version} 已推出','更新並重新啟動','在 GitHub 上查看版本','正在安裝更新…','目前沒有穩定版本','目前已是最新版本','正在檢查更新…','無法更新 Rayloom','更新已可下載。'],
 hi:['मेरी लाइटिंग','डिवाइस','सीन','बनाएँ','एक्सटेंशन','सेटिंग्स','मेरी डेस्क','भाषा','सिस्टम की भाषा','Rayloom में आपका स्वागत है','मेमोरी की RGB लाइटिंग का इस्तेमाल करें','Windows मेमोरी की लाइटिंग इस्तेमाल करने की अनुमति माँगेगा।','Windows के साथ लाइटिंग शुरू करें','साइन इन करने पर Rayloom आपका पिछला सीन वापस चालू करेगा।','Windows अनुमति माँगे तो उसे स्वीकार करें। फिर Rayloom डिवाइस की सूची अपडेट करेगा।','डिवाइस की खोज पूरी होने तक इंतज़ार करें।','छोड़ें','जारी रखें','अपडेट','Rayloom शुरू होने पर और हर 6 घंटे में GitHub पर नए संस्करण देखता है।','अपडेट देखें','Rayloom {version} उपलब्ध है','अपडेट करें और फिर से शुरू करें','GitHub पर रिलीज़ देखें','अपडेट इंस्टॉल हो रहा है…','अभी कोई स्थिर रिलीज़ नहीं है','आपके पास सबसे नया संस्करण है','अपडेट खोज रहे हैं…','Rayloom अपडेट नहीं हो सका','अपडेट डाउनलोड के लिए तैयार है।'],
 ar:['إضاءتي','الأجهزة','المشاهد','إنشاء','الإضافات','الإعدادات','مكتبي','اللغة','لغة النظام','مرحبًا بك في Rayloom','استخدام إضاءة RGB لوحدات الذاكرة','سيطلب Windows الإذن بالوصول إلى إضاءة الذاكرة.','تشغيل الإضاءة مع Windows','سيستعيد Rayloom آخر مشهد عند تسجيل الدخول.','وافق على طلب Windows إذا ظهر، ثم سيحدّث Rayloom قائمة الأجهزة.','انتظر حتى يكتمل اكتشاف الأجهزة.','تخطي','متابعة','التحديثات','يتحقق Rayloom من إصدارات GitHub عند التشغيل وكل 6 ساعات.','التحقق من التحديثات','يتوفر Rayloom {version}','التحديث وإعادة التشغيل','عرض الإصدار على GitHub','جارٍ تثبيت التحديث…','لا يوجد إصدار مستقر بعد','لديك أحدث إصدار','جارٍ التحقق من التحديثات…','تعذّر تحديث Rayloom','التحديث جاهز للتنزيل.'],
 bn:['আমার আলো','ডিভাইস','দৃশ্য','তৈরি করুন','এক্সটেনশন','সেটিংস','আমার ডেস্ক','ভাষা','সিস্টেমের ভাষা','Rayloom-এ স্বাগতম','মেমরির RGB আলো ব্যবহার করুন','মেমরির আলো ব্যবহারের জন্য Windows অনুমতি চাইবে।','Windows-এর সঙ্গে আলো চালু করুন','সাইন ইন করলে Rayloom শেষ দৃশ্যটি ফিরিয়ে আনবে।','Windows অনুমতি চাইলে তা দিন। এরপর Rayloom ডিভাইসের তালিকা হালনাগাদ করবে।','ডিভাইস খোঁজা শেষ হওয়া পর্যন্ত অপেক্ষা করুন।','এড়িয়ে যান','চালিয়ে যান','আপডেট','Rayloom চালুর সময় এবং প্রতি ৬ ঘণ্টায় GitHub-এ নতুন সংস্করণ খোঁজে।','আপডেট খুঁজুন','Rayloom {version} পাওয়া যাচ্ছে','আপডেট করে পুনরায় চালু করুন','GitHub-এ সংস্করণ দেখুন','আপডেট ইনস্টল হচ্ছে…','এখনও কোনো স্থিতিশীল সংস্করণ নেই','আপনি সর্বশেষ সংস্করণ ব্যবহার করছেন','আপডেট খোঁজা হচ্ছে…','Rayloom আপডেট করা যায়নি','আপডেট ডাউনলোড করার জন্য প্রস্তুত।'],
 id:['Pencahayaan saya','Perangkat','Adegan','Buat','Ekstensi','Pengaturan','Meja saya','Bahasa','Bahasa sistem','Selamat datang di Rayloom','Gunakan pencahayaan RGB pada modul memori','Windows akan meminta izin untuk mengakses pencahayaan memori.','Nyalakan pencahayaan bersama Windows','Rayloom akan memulihkan adegan terakhir saat Anda masuk.','Setujui permintaan Windows jika muncul. Setelah itu Rayloom akan memperbarui daftar perangkat.','Tunggu hingga pencarian perangkat selesai.','Lewati','Lanjutkan','Pembaruan','Rayloom memeriksa rilis GitHub saat dibuka dan setiap 6 jam.','Periksa pembaruan','Rayloom {version} tersedia','Perbarui dan mulai ulang','Lihat rilis di GitHub','Memasang pembaruan…','Belum ada rilis stabil','Anda menggunakan versi terbaru','Memeriksa pembaruan…','Rayloom tidak dapat diperbarui','Pembaruan siap diunduh.'],
 ur:['میری روشنی','آلات','مناظر','بنائیں','توسیعات','ترتیبات','میری میز','زبان','سسٹم کی زبان','Rayloom میں خوش آمدید','میموری کی RGB روشنی استعمال کریں','Windows میموری کی روشنی تک رسائی کی اجازت مانگے گا۔','Windows کے ساتھ روشنی شروع کریں','سائن اِن کرنے پر Rayloom آخری منظر بحال کرے گا۔','اگر Windows اجازت مانگے تو اسے منظور کریں۔ پھر Rayloom آلات کی فہرست تازہ کرے گا۔','آلات کی تلاش مکمل ہونے کا انتظار کریں۔','چھوڑ دیں','جاری رکھیں','اپ ڈیٹس','Rayloom آغاز پر اور ہر 6 گھنٹے بعد GitHub پر نئی ریلیز دیکھتا ہے۔','اپ ڈیٹس دیکھیں','Rayloom {version} دستیاب ہے','اپ ڈیٹ کریں اور دوبارہ شروع کریں','GitHub پر ریلیز دیکھیں','اپ ڈیٹ انسٹال ہو رہی ہے…','ابھی کوئی مستحکم ریلیز نہیں ہے','آپ کے پاس تازہ ترین ورژن ہے','اپ ڈیٹس تلاش کی جا رہی ہیں…','Rayloom اپ ڈیٹ نہیں ہو سکا','اپ ڈیٹ ڈاؤن لوڈ کے لیے تیار ہے۔'],
 ja:['マイライティング','デバイス','シーン','作成','拡張機能','設定','マイデスク','言語','システムの言語','Rayloom へようこそ','メモリの RGB 照明を使う','メモリの照明にアクセスするため、Windows が許可を求めます。','Windows と一緒に照明を起動する','サインイン時に前回のシーンを復元します。','Windows の確認画面が表示されたら許可してください。その後、Rayloom がデバイス一覧を更新します。','デバイスの検出が終わるまでお待ちください。','スキップ','続ける','更新','起動時と 6 時間ごとに GitHub のリリースを確認します。','更新を確認','Rayloom {version} が利用可能です','更新して再起動','GitHub でリリースを見る','更新をインストールしています…','安定版はまだありません','最新バージョンを使用しています','更新を確認しています…','Rayloom を更新できませんでした','更新をダウンロードできます。'],
 ko:['내 조명','장치','장면','만들기','확장 기능','설정','내 책상','언어','시스템 언어','Rayloom에 오신 것을 환영합니다','메모리 RGB 조명 사용','Windows가 메모리 조명에 접근할 권한을 요청합니다.','Windows와 함께 조명 시작','로그인할 때 Rayloom이 마지막 장면을 복원합니다.','Windows 요청이 표시되면 승인하세요. 이후 Rayloom이 장치 목록을 새로 고칩니다.','장치 검색이 끝날 때까지 기다려 주세요.','건너뛰기','계속','업데이트','Rayloom은 실행할 때와 6시간마다 GitHub 릴리스를 확인합니다.','업데이트 확인','Rayloom {version}을 사용할 수 있습니다','업데이트 후 다시 시작','GitHub에서 릴리스 보기','업데이트 설치 중…','아직 안정 버전이 없습니다','최신 버전을 사용 중입니다','업데이트 확인 중…','Rayloom을 업데이트할 수 없습니다','업데이트를 다운로드할 수 있습니다.'],
 tr:['Aydınlatmam','Cihazlar','Sahneler','Oluştur','Uzantılar','Ayarlar','Masam','Dil','Sistem dili','Rayloom’a hoş geldiniz','Belleğin RGB aydınlatmasını kullan','Windows, bellek aydınlatmasına erişim izni isteyecek.','Aydınlatmayı Windows ile başlat','Oturum açtığınızda Rayloom son sahnenizi geri yükler.','Windows isteği görünürse onaylayın. Rayloom daha sonra cihaz listesini yeniler.','Cihaz aramasının bitmesini bekleyin.','Atla','Devam et','Güncellemeler','Rayloom açılışta ve her 6 saatte bir GitHub sürümlerini kontrol eder.','Güncellemeleri kontrol et','Rayloom {version} hazır','Güncelle ve yeniden başlat','Sürümü GitHub’da aç','Güncelleme yükleniyor…','Henüz kararlı sürüm yok','En son sürümü kullanıyorsunuz','Güncellemeler kontrol ediliyor…','Rayloom güncellenemedi','Güncelleme indirilmeye hazır.'],
 uk:['Моє освітлення','Пристрої','Сцени','Створити','Розширення','Налаштування','Мій стіл','Мова','Мова системи','Вітаємо в Rayloom','Використовувати RGB-підсвічування пам’яті','Windows попросить дозвіл на доступ до підсвічування пам’яті.','Запускати підсвічування разом із Windows','Rayloom відновить останню сцену після входу в систему.','Підтвердьте запит Windows, якщо він з’явиться. Потім Rayloom оновить список пристроїв.','Дочекайтеся завершення пошуку пристроїв.','Пропустити','Продовжити','Оновлення','Rayloom перевіряє випуски на GitHub під час запуску й кожні 6 годин.','Перевірити оновлення','Доступна версія Rayloom {version}','Оновити й перезапустити','Переглянути випуск на GitHub','Установлення оновлення…','Стабільних випусків поки немає','Ви використовуєте останню версію','Перевіряємо оновлення…','Не вдалося оновити Rayloom','Оновлення готове до завантаження.'],
 pl:['Moje oświetlenie','Urządzenia','Sceny','Utwórz','Rozszerzenia','Ustawienia','Moje biurko','Język','Język systemu','Witaj w Rayloom','Używaj podświetlenia RGB pamięci','Windows poprosi o dostęp do podświetlenia pamięci.','Uruchamiaj oświetlenie razem z Windows','Rayloom przywróci ostatnią scenę po zalogowaniu.','Potwierdź komunikat systemu Windows, jeśli się pojawi. Rayloom odświeży listę urządzeń.','Poczekaj na zakończenie wyszukiwania urządzeń.','Pomiń','Kontynuuj','Aktualizacje','Rayloom sprawdza wydania GitHub przy uruchomieniu i co 6 godzin.','Sprawdź aktualizacje','Rayloom {version} jest dostępny','Zaktualizuj i uruchom ponownie','Zobacz wydanie na GitHubie','Instalowanie aktualizacji…','Brak stabilnego wydania','Masz najnowszą wersję','Sprawdzanie aktualizacji…','Nie udało się zaktualizować Rayloom','Aktualizacja jest gotowa do pobrania.'],
 it:['La mia illuminazione','Dispositivi','Scene','Crea','Estensioni','Impostazioni','La mia scrivania','Lingua','Lingua di sistema','Ti diamo il benvenuto in Rayloom','Usa l’illuminazione RGB della memoria','Windows chiederà il permesso di accedere all’illuminazione della memoria.','Avvia l’illuminazione con Windows','Rayloom ripristinerà l’ultima scena all’accesso.','Autorizza la richiesta di Windows se compare. Rayloom aggiornerà poi l’elenco dei dispositivi.','Attendi la fine della ricerca dei dispositivi.','Ignora','Continua','Aggiornamenti','Rayloom controlla le versioni su GitHub all’avvio e ogni 6 ore.','Cerca aggiornamenti','Rayloom {version} è disponibile','Aggiorna e riavvia','Apri la versione su GitHub','Installazione dell’aggiornamento…','Non ci sono ancora versioni stabili','Hai la versione più recente','Ricerca di aggiornamenti…','Impossibile aggiornare Rayloom','L’aggiornamento è pronto per il download.'],
};

const workspace={
 navigation:['Main navigation','Основная навигация'],
 groups:['Groups','Группы'],
 builtInScene:['Layered effects scene','Сцена из эффектов'],
 extensionSettings:['Extension settings','Настройки расширения'],
 maps:['Maps and gradients','Карты и градиенты'],
 deviceError:['Cannot reach devices','Нет связи с устройствами'],
 discovering:['Discovering devices…','Ищем устройства…'],
 playing:['Lighting is active','Подсветка работает'],
 paused:['Lighting is paused','Подсветка на паузе'],
 deviceCount:['Devices ({count})','Устройства ({count})'],
 componentCount:['Components ({count})','Компоненты ({count})'],
 backToExtensions:['Back to extensions','К расширениям'],
 virtualStudio:['Virtual Studio · simulated devices','Виртуальная студия · тестовое оборудование'],
 change:['Change','Изменить'],
 incompleteDevices:['Some devices cannot be controlled','Подсветка доступна не на всех устройствах'],
 checkDevices:['Check devices','Проверить устройства'],
 loadingScreen:['Opening section…','Открываем раздел…'],
 space:['Device workspace','Пространство устройств'],
 lightingGroup:['Lighting group','Группа подсветки'],
 editGroups:['Manage groups','Настроить группы'],
 brightness:['Brightness','Яркость'],
 layoutSaved:['Layout saved','Расположение сохранено'],
 layoutChanged:['Unsaved layout changes','Расположение изменено'],
 saveLayout:['Save layout','Сохранить расположение'],
 selection:['Selection properties','Свойства выбранного объекта'],
 effect:['Effect','Эффект'],
 device:['Device','Устройство'],
 nativeRunning:['A layered scene is playing','Сейчас работает сцена из эффектов'],
 applying:['Applying settings…','Применяем настройки…'],
 dirty:['Unapplied changes','Есть неприменённые изменения'],
 applyHint:['Select Apply to use these settings','Изменения применяются по кнопке'],
 applyLighting:['Apply','Применить'],
 pauseLighting:['Pause lighting','Приостановить подсветку'],
 stopLighting:['Stop lighting','Остановить подсветку'],
 backToDevices:['Back to devices','К устройствам'],
 workspaceDevices:['Devices in the workspace','Устройства в пространстве'],
 allDevices:['All devices and ports','Все устройства и порты'],
 deviceLayout:['Device layout','Макет устройства'],
};

export const messageKeys=Object.freeze(keys);
export function validateLocales(){
 for(const [locale,entries] of Object.entries(messages)){
  if(entries.length!==keys.length||entries.some(value=>!value.trim()))throw Error('Incomplete locale: '+locale);
 }
}

export function createTranslator(locale){
 const catalog=messages[locale]??messages.en;
 return (key,values={})=>{
  const index=keys.indexOf(key);
  const template=index<0?workspace[key]?.[locale==='ru'?1:0]:catalog[index];
  if(!template)throw Error('Unknown message key: '+key);
  return template.replace(/\{(\w+)\}/g,(_,name)=>String(values[name]??''));
 };
}
