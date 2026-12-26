
# EYEMDownload

EYEM Holding tarafından geliştirilen doğrudan dosya bağlantısı aracıdır.

## Dosya yapısı

```text
EYEMDownload/
├── index.html
├── netlify.toml
├── README.md
└── netlify/
    └── functions/
        └── download.mjs
```

## Netlify kurulumu

1. Dört dosyayı yukarıdaki klasör yapısına göre yerleştir.
2. Projeyi GitHub deposuna yükle veya Netlify CLI ile yayınla.
3. Netlify'da projeyi bağla.
4. Build command alanını boş bırak.
5. Publish directory alanına `.` yaz.
6. Deploy işlemini başlat.

## Yerel önizleme

Netlify fonksiyonları yalnızca index.html dosyasını çift tıklayarak çalışmaz.
Netlify CLI ile yerel önizleme yapılabilir.

## İndirme sınırı

Sunucu üzerinden indirme bu prototipte 4 MB ile sınırlandırılmıştır.
Daha büyük dosyalar için doğrudan bağlantı kullanılmalıdır.

## Kapsam

- Doğrudan HTTP/HTTPS dosya bağlantıları
- Sunucu üzerinden indirme denemesi
- Dosyayı yeni sekmede açma
- Bağlantıyı kopyalama

YouTube, TikTok, Instagram ve benzeri platformlardan medya çıkarma özelliği yoktur.
