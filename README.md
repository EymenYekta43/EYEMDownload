
# EYEMDownload

EYEM Holding tarafından geliştirilen dosya indirme aracı.

## Dosya yapısı

EYEMDownload/
├── index.html
├── netlify.toml
└── netlify/
    └── functions/
        └── download.mjs

## Kurulum

1. Tüm dosyaları aynı proje klasörüne yerleştirin.
2. Projeyi Netlify'a yükleyin.
3. Deploy işleminin tamamlanmasını bekleyin.
4. Yayınlanan siteyi açın.

## Özellikler

- Dosya bağlantısı girme
- Dosya indirme
- Dosyayı yeni sekmede açma
- Bağlantıyı kopyalama
- Responsive tasarım
- Netlify Functions desteği

## Sınırlar

- Sunucu üzerinden indirme sınırı 4 MB.
- HTTP ve HTTPS bağlantıları desteklenir.
- Giriş gerektiren bağlantılar çalışmayabilir.
- Bazı sunucular dışarıdan indirmeye izin vermeyebilir.

## Güvenlik

Bu örnek genel amaçlı, herkese açık bir indirme proxy'si olarak
üretim kullanımına hazır kabul edilmemelidir. Yayına almadan önce
alan adı izin listesi, hız sınırı ve ek ağ güvenliği uygulanmalıdır.
