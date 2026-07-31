# Nexora AI - Yapay Zeka Kod Asistanı

Cursor benzeri, web sitesinden çalışan yapay zeka kod asistanı.
API anahtarı gerektirmez — ücretsiz llm7.io servisini kullanır.

- Sol panelden proje klasörü açabilir veya tek tek dosya ekleyebilirsin.
- Yapay zeka dosyalarını okur, hataları düzeltir ve dosyaları doğrudan günceller
  (Chrome/Edge'de izin verirsen diske kaydeder, diğer tarayıcılarda indirme sunar).
- Ortadaki editörde dosyaları görüntüleyip elle düzenleyebilirsin.

## Çalıştırma

Herhangi bir statik dosya sunucusuyla açılabilir:

```bash
cd website
python3 -m http.server 8000
```

Sonra tarayıcıda `http://localhost:8000` adresine git.

GitHub Pages, Netlify veya Vercel gibi ücretsiz statik hosting servislerine
`website/` klasörünü yükleyerek de yayınlayabilirsin.
