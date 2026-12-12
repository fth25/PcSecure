# PCSecure Donanım İzleyicisi

CPU, anakart, bellek, ekran kartı ve işletim sistemi bilgilerini gösteren; tek/çok çekirdekli CPU testi ve sınırlı WebGL GPU görüntü testi içeren Windows masaüstü uygulaması. Electron penceresinde çalışır; tarayıcı sekmesi veya localhost web sunucusu açmaz. Arayüz, Windows masaüstü uygulamalarına yakın sade ve koyu (dark) bir görsel temayla gelir; metin kontrastı normal Windows ölçeklendirmesinde okunabilir olacak şekilde ayarlanmıştır. CPU ve GPU modeli için ağ erişimi varsa üretici alan adındaki resmi ürün görselleri aranır; bağlantı yoksa yerleşik donanım çizimi kullanılır.
ASRock anakartlar ve Lexar bellekler için logo doğrudan üreticinin sitesinden yüklenir; bağlantı olmadığında yükleme hatası gösterilir. Windows üretici adını bildirmediğinde yalnızca bilinen `LD4BU008G-3200XG` bellek parça numarası Lexar olarak tanınır.
Canlı izleme sekmesi CPU toplam/per-core kullanımı ve RAM kullanımını 1,2 saniyede bir yeniler; 60 örneğe kadar geçmiş grafiği gösterir. İzleme sekmeden çıkınca veya pencere gizlenince durur. Windows'ta CPU yüzdeleri (toplam ve çekirdek bazlı) Görev Yöneticisi'nin kullandığı "İşlemci Yardımcı Programı" sayacından okunur; RAM, Görev Yöneticisi'ndeki "Kullanımda" mantığıyla (toplam − kullanılabilir) hesaplanır. Sayaç okunamazsa CPU değeri işlemci zamanlarından hesaplanan yedek yönteme döner. Süreç tablosundaki CPU değerleri bu sayaçtan bağımsızdır ve Görev Yöneticisi ile birebir aynı olmayabilir. Sekmeler arasında `Alt+1` – `Alt+9` kısayollarıyla geçilebilir.

Canlı izlemeye örnek aralığı (1,2/2/5 saniye), duraklat/devam, oturum geçmişini temizleme, son 60 örneği CSV'ye aktarma ve CPU/RAM için min./ortalama/maks. değerleri eklendi. İsteğe bağlı CPU ve RAM eşik bildirimleri birbirinden bağımsız olarak açılıp kapatılabilir; ikisi de varsayılan olarak kapalıdır. Tercihler yerel olarak saklanır ve tekrarlı bildirimleri önlemek için eşik altı yeniden-kurma aralığı kullanılır.

**Süreçler ve ağ** sekmesi elle yenilenen yerel bir tanılama görünümüdür: süreç adı/PID arama, CPU veya RAM'e göre sıralama, ağ bağdaştırıcısı durumu/hızı, sayaçlardan hesaplanan indirme-yükleme hızı, hata/düşen paket sayıları, destek varsa CPU sıcaklığı ve pil bilgileri, ayrıca sistem çalışma süresi. Tanılama CSV'si süreç ve ağ ölçümlerini dışa aktarır; IP adresi içermez ve kaydetme konumunu kullanıcı seçer. Windows'ta süreç satırındaki “Görevi sonlandır” düğmesi onaydan sonra yalnızca seçilen süreci zorla sonlandırır; uygulama PID'nin kapandığını da doğrular ve aynı adlı başka süreçler kalırsa bildirir. Alt süreçler hedeflenmez. Aynı çalıştırılabilir dosyadan başlayan yardımcı süreçler ana/yardımcı rolüyle gösterilir; bir yardımcı sürecin kapatılması ana uygulamayı kapatmayabilir. PCSecure, kritik Windows süreçleri ve Windows kabuğu otomatik başlatabildiği için `explorer.exe` korunur. Yönetici izni gerekirse otomatik yükseltme yapılmaz ve hata gösterilir. Kaydedilmemiş veriler kaybolabileceğinden kullanıcı onayı zorunludur. Sekme açılışta sorgulanmaz ve otomatik arka plan taraması yapmaz. IP adresleri toplanmaz, Windows ayarları değiştirilmez. Sıcaklık, pil ve ağ hızının kullanılabilirliği sürücü/cihaz/işletim sistemi desteğine bağlıdır. Windows sensör sunmayan işlemcilerde (ör. birçok AMD Ryzen) CPU sıcaklığı HWiNFO gibi doğrudan donanım erişimiyle okunur: bunun için paketlenmiş uygulama yönetici olarak açılır (UAC sorar) ve açık kaynak [LibreHardwareMonitorLib](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor) (MPL-2.0, `src/vendor/librehardwaremonitor`) ile resmi [PawnIO](https://pawnio.eu) sürücüsünü kullanır. PawnIO'yu PCSecure kurmaz; kurulu değilse arayüz bunu açıklar. Yönetici olmadan veya sürücü yokken CPU sıcaklığı “Sensör yok” görünür. `npm start` ile geliştirme modunda yönetici izni için `npm run start:admin` kullan (UAC sorar). Süreçler ve ağ sekmesindeki CPU sıcaklığı ve Canlı izleme kartındaki sıcaklık satırı yaklaşık 1,5 saniyede bir kendiliğinden yenilenir; okuma yalnızca bu sekmeler açıkken çalışır ve 10 saniye istenmezse durur. İlk ağ ölçümünde hız hesabı için taban sayaç alınır.

Bellek sekmesindeki RAM koruyucu kullanıcı tarafından belirlenen %50–99 eşiğini izler. Etkinleştirildiğinde PCSecure açık olduğu sürece eşik her 5 saniyede kontrol edilir; bir kez bildirim/temizleme yapıldıktan sonra yeniden kurulması için kullanımın eşikten en az 5 puan düşmesi gerekir. Otomatik işlem yalnızca Windows bekleme listesini hedefler, PCSecure uygulama önbelleğini silmez ve bir RAM kotası oluşturmaz. Windows yönetici yetkisi isterse PCSecure kendiliğinden yükseltilmez; işlem başarısız olur ve bildirilir. Özellik varsayılan olarak kapalıdır.

Üstteki HTML raporu düğmesi yazdırılabilir, çevrimdışı bir donanım raporu; JSON düğmesi ise makine tarafından okunabilir rapor kaydeder. Benchmark sekmesi en son 20 sonucu yerel uygulama verilerinde tutar; tek/çok çekirdek en iyi puanlarını ve geçmiş testleri gösterir; geçmiş CSV olarak dışa aktarılabilir.

Ekran kartı sekmesinde destek varsa GPU yükü, sıcaklığı, VRAM kullanımı ve fan telemetrisi gösterilir. Windows'ta GPU yükü ve kullanılan VRAM, Görev Yöneticisi'nin kullandığı "GPU Engine" ve "GPU Adapter Memory" sayaçlarından okunur (GPU yükü en yoğun motorun değeridir); sayaçlar okunamazsa veya bir ekran kartıyla güvenle eşleştirilemezse sürücü/sağlayıcı değeri kullanılır. Sıcaklık ve fan Görev Yöneticisi'nde bulunmadığından sağlayıcıdan gelmeye devam eder. WebGL 2 görüntü testi; aydınlatmalı, dönen ekran kartı modeli ve fanları 960 × 540 çözünürlükte işler, canlı FPS/ısı/yük/VRAM/fan değerlerini gösterir ve 30 saniyeyle sınırlıdır (en fazla 60 FPS). Sıcaklık sensörü 85 °C veya üzerini bildirirse test durur. Test sekmeden çıkınca veya uygulama gizlenince de durdurulur. Sıcaklık sensörü bulunmuyorsa süre ve manuel durdurma sınırları geçerlidir; hız aşırtma, voltaj, fan veya güç ayarı değiştirilmez. FPS sonucu ekran yenileme hızına ve arka plan yüküne bağlı, standart benchmark puanı değildir.

Depolama sekmesi fiziksel disk modeli/türü/bağlantısı ve Windows'un sunduğu temel sağlık durumunu; ayrıca sabit ve çıkarılabilir sürücülerin kullanılan ve boş alanını gösterir. Takılan veya çıkarılan USB sürücüler, sekme açık ve pencere görünürken yaklaşık 5 saniyede bir yenilenir; sorgu uygulama başlangıcında veya sekme kapalıyken çalışmaz. Bağlantı türü Windows'un bildirdiği bilgiye bağlıdır. Sağlık durumu SMART tanılaması değildir ve sürücü arızası hakkında garanti vermez. HTML/JSON raporlarına depolama bilgileri de eklenir.

Depolama sekmesindeki temizlik aracı isteğe bağlı olarak kullanıcı ve Windows geçici klasörlerinin yalnızca üst düzeyindeki 24 saatten eski dosyaları tarar (alt klasörler ve bağlantılar silinmez). Her alan için sayı, boyut ve dosya listesi gösterilir; bir alanda en fazla 2000 dosya seçilir. Değişen, kilitli veya erişilemeyen dosyalar atlanır ve sonuç bildirilir. Geri Dönüşüm Kutusu seçilirse tüm kutu kalıcı olarak boşaltılır; tarama sayısı yaklaşık önizlemedir, içerik sonradan değişebilir. Her işlem için ayrıca onay gerekir; silinen dosyalar geri alınamaz. Windows geçici klasöründe yönetici izni gerekebilir. Temizlik kendiliğinden yapılmaz.

## Çalıştırma

Geliştirme için Node.js 20 veya üzeri gereklidir:

```powershell
npm install
npm start
```

## Yerel Windows arayüzü (geliştirme aşamasında)

`native/PCSecure.Native` projesi HTML veya Electron kullanmayan, .NET 10 WPF tabanlı ayrı bir arayüzdür. Sistem özeti, işlemci, anakart, bellek, ekran kartı ve depolama/USB envanterini gösterir. Depolama görünümü açık ve pencere görünürken yaklaşık 5 saniyede yenilenir. JSON donanım raporu kaydedilebilir; rapor oluşturulurken depolama yeniden sorgulanır.

Canlı izleme sayfasında toplam CPU ve RAM kullanımı, son 60 örneğin grafiği ve min/ortalama/maks değerleri bulunur. Örnek aralığı seçilebilir, izleme duraklatılabilir ve geçmiş CSV olarak kaydedilebilir. Sayfadan çıkıldığında veya pencere simge durumuna küçültüldüğünde ölçüm durur. CPU, Windows'un işlemci zamanı üzerinden hesaplanır; Electron sürümündeki Görev Yöneticisi işlemci yardımcı programı sayacıyla aynı olmayabilir.

Yerel **Süreçler ve ağ** sayfası süreçleri arama ve sıralama, bellek ve CPU kullanımı, ağ bağdaştırıcılarının durumu, bağlantı hızı, trafik ve hata sayaçları ile çalışma süresini gösterir. CPU ve trafik hızı iki örnek arasından hesaplanır; ilk örnekten sonra **Yenile** düğmesine basılmalıdır. Erişim engeli veya sonlanan süreçler nedeniyle bazı bilgiler eksik olabilir; sayaç hataları listede gösterilir. Tanılama CSV'si IP adresi içermez. Süreç sonlandırma henüz yerel sürümde yoktur.

Yerel işlemci testi tek veya çok iş parçacığında en fazla 1,5 saniye asal sayı hesaplar. Test durdurulabilir; sayfadan çıkıldığında veya pencere simge durumuna küçültüldüğünde de iptal edilir. Son 20 sonuç yerel uygulama verilerinde saklanır ve CSV'ye aktarılabilir. Yerel sürümün puanları Electron sürümüyle veya standart benchmark araçlarıyla karşılaştırılmamalıdır.

Çekirdek bazında izleme, sensörler, uyarılar, süreç sonlandırma, temizlik, GPU testi, HTML raporu ve diğer özellikler henüz yerel sürüme taşınmamıştır; bu nedenle mevcut sürümün yerini almaz.

Windows'ta .NET 10 SDK ile çalıştırmak için:

```powershell
dotnet run --project native\PCSecure.Native\PCSecure.Native.csproj
```

Canlı izleme, süreç/ağ ve işlemci testi kontrolleri için `dotnet run --project native\PCSecure.Native.Tests\PCSecure.Native.Tests.csproj` çalıştırılabilir.

## Başka Windows bilgisayarlarda çalıştırma

Windows x64 uygulama klasörünü oluşturmak için geliştirme bilgisayarında Node.js 20–24 kullanın:

```powershell
npm install
npm run package:win
```

Oluşan `release\PCSecure-win32-x64` klasörünün **tamamını** diğer 64 bit Windows bilgisayara kopyalayın ve PCSecure simgeli `PCSecure.exe` dosyasını açın; uygulama CPU sıcaklığı için yönetici olarak başlar (UAC onayı ister). EXE tek başına çalışmaz; masaüstünde erişim için dosyayı taşımak yerine kısayol oluşturun. Hedef bilgisayarda Node.js, npm veya Docker gerekmez. Bu bir kurulum dosyası değil, klasör olarak dağıtılan uygulamadır. Uygulama dijital olarak imzalanmadığından Windows güvenlik uyarısı gösterebilir.

Kurulum sihirbazı oluşturmak için Windows'ta:

```powershell
npm run setup:win
```

`dist\PCSecure-Setup-1.0.0.exe` kullanıcı hesabına kurulum yapar, kurulum yerini seçmeye ve masaüstü/Başlat menüsü kısayolları oluşturmaya izin verir. Kurulu uygulamayı kaldırmak için Windows'un yüklü uygulamalar ekranı kullanılabilir. Kurulum dosyası da dijital olarak imzalı değildir; Windows güvenlik uyarısı gösterebilir.

## Docker ile test

Docker imajını oluşturup testleri konteynerde çalıştırmak için proje klasöründe:

```powershell
docker build -t pcsecure-tests .
docker run --rm pcsecure-tests
```

Bu imaj yalnızca test çalıştırma içindir; Electron masaüstü arayüzünü açmaz. Linux konteynerinde Windows donanım ve depolama testleri çalıştırılmaz.

## Hız ve veri toplama

İlk CPU özeti işletim sisteminin hızlı CPU listesinden hemen gösterilir. Ayrıntılar Windows'ta tek bir donanım sorgusuyla alınır ve sekmeler arasında bellekte tutulur; yenileme düğmesi sorguyu tekrar çalıştırır. CPU ve ekran kartı ürün görselleri yalnızca ilgili sekme görüntülendiğinde aranır; bulunamazsa yerleşik çizimler gösterilir. Ekran kartı VRAM'i ayrıntılı sağlayıcıdan yalnızca ilgili sekme açıldığında okunur.

## Bilinen sınırlamalar

Donanım alanlarının kullanılabilirliği işletim sistemine ve sürücülere bağlıdır. Windows'ta işlemci ailesi/modeli ve temel komut kümesi bitleri işlemci kimliğinden; L1 önbelleği WMI önbellek kaydından; anlık çarpan mevcut hız ve referans saatinden hesaplanır. Anakart yonga seti model adında tanınan bir kod varsa gösterilir. Bellek modülü modeli ve türü işletim sistemi envanterinden gelir; doğrudan SPD/SMBus erişimi yapılmaz. Bellek kanalı ve zamanlamaları alınamaz. Windows'un ekran kartı arayüzü 4 GB üzerindeki VRAM'i her zaman doğru bildirmediğinden grafik sekmesi açıldığında daha ayrıntılı sağlayıcıdan okunur.

İşlemci testi kısa bir asal sayı hesaplama yüküdür. Saniyedeki işlem puanı standart benchmark sonucu değildir; aynı bilgisayardaki karşılaştırmalar içindir. Çok çekirdek testi en fazla 32 mantıksal işlemci kullanır.
