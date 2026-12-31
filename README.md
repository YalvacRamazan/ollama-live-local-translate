# Ollama Live Translate (Firefox & Zen Browser)

Docker üzerinde çalışan yerel **Ollama** modellerin (**Gemma 4B** / `translategemma:4b` ve **Tencent HY-MT** / `hy-mt1.5`) ile Firefox ve Zen Browser'da gezerken seçili İngilizce metinleri anlık (streaming) Türkçe'ye çeviren güvenlik odaklı proje.

## Mimari Özeti

- **`packages/bridge` (Yerel Güvenlik Köprüsü):** Sıfır üçüncü parti çalışma zamanı bağımlılığına sahip Node.js 22+ TypeScript servisi. Yalnızca `127.0.0.1:8787` üzerinde dinler; `moz-extension://` Origin kontrolü, sabit zamanlı `X-Bridge-Token` doğrulaması, 32 KB boyut sınırı, model beyaz listesi, 500 kayıtlık bellek içi LRU önbellek ve modele özel prompt şablonları (`TranslateGemma` için iki boş satırlı resmi şablon, `Tencent HY-MT` için yalın çeviri yönergesi) uygular. Docker Ollama'ya `OLLAMA_ORIGINS` açmaya gerek kalmaz.
- **`packages/extension` (Firefox & Zen Browser MV3 Eklentisi):** İmleçle metin seçildiğinde çıkan kompakt **"Çevir"** hap butonu + sağ tık **"Canlı Çevir (Ollama)"** bağlam menüsü. Sonuçları `mode: "closed"` Shadow DOM içindeki kayan kartta kelime kelime akıtır ve karttan tek tıkla (`⇄ Kıyasla`) ikinci modeli çağırır.

---

## 1. Yerel Köprü Servisini Başlatma

### Seçenek A — Yerel Node.js (En Hızlı)

```bash
npm install
npm run build
npm run start:bridge
```

İlk çalıştırmada proje kökünde `0600` izinli `.bridge-token` dosyası oluşturulur ve token terminale tek satırda yazdırılır. Bu token'ı tarayıcı eklentisinin ayar penceresine yapıştıracaksın.

Opsiyonel ortam değişkenleri:
- `OLLAMA_BASE_URL` (varsayılan: `http://127.0.0.1:11434`)
- `BRIDGE_PORT` (varsayılan: `8787`)
- `OLLAMA_KEEP_ALIVE` (varsayılan: `5m`)
- `BRIDGE_TOKEN` (verilmezse `.bridge-token` kullanılır)

### Seçenek B — Docker Sidecar (Önerilen Kalıcı Çalıştırma)

Mevcut Docker Ollama konteynerinin ağına (`ollama-docker_default`) doğrudan bağlanarak `read_only` ve en düşük yetkiyle (`cap_drop: ALL`) çalıştırmak için:

```bash
cp .env.example .env
# .env içindeki BRIDGE_TOKEN değerini .bridge-token dosyanla veya `openssl rand -hex 32` çıktısıyla doldur
chmod 600 .env
docker compose -f docker-compose.bridge.yml up -d --build
```

Port yalnızca `127.0.0.1:8787:8787` olarak yayınlanır; köprü Docker iç ağı üzerinden doğrudan `http://ollama:11434` adresine ulaşır.

---

## 2. Eklentiyi Derleme ve Firefox / Zen Browser'a Yükleme

```bash
npm run build
npm run package:xpi
```

### Geçici Yükleme (Geliştirme / Hızlı Test)
1. Firefox veya Zen Browser'da adres çubuğuna `about:debugging` yaz.
2. **This Firefox** (veya **This Zen Browser**) → **Load Temporary Add-on…** butonuna tıkla.
3. `packages/extension/dist/manifest.json` dosyasını seç.

### Kalıcı Yükleme (Zen Browser / Firefox Developer Edition / Nightly)
1. Adres çubuğuna `about:config` yaz ve `xpinstall.signatures.required` değerini `false` yap.
2. `about:addons` sayfasını aç → sağ üst dişli ikonu → **Install Add-on From File…**
3. `packages/extension/web-ext-artifacts/` içindeki `.xpi` dosyasını seç.

*(Standart Firefox Release sürümünde kalıcı kurulum için `web-ext sign --channel=unlisted` ile kendi hesabın adına ücretsiz liste dışı imza alabilirsin.)*

---

## 3. İlk Kurulum (Eklenti Popup)

1. Araç çubuğundaki **Ollama Live Translate** ikonuna tıkla.
2. **X-Bridge-Token** alanına köprünün ürettiği token'ı yapıştır.
3. **Modelleri Yenile** butonuna tıkla — Docker Ollama'daki kurulu modellerin listelenir ve Gemma / Tencent slotlarına otomatik önerilir.
4. **Ayarları Kaydet**'e bas.

Artık herhangi bir web sayfasında İngilizce metin seçip çıkan **Çevir** butonuna basabilir veya sağ tık → **Canlı Çevir (Ollama)** menüsünü kullanabilir, kart üzerinden tek tıkla (`⇄ Kıyasla`) ikinci modelin çevirisini altında canlı görebilirsin.

---

## Test ve Doğrulama Komutları

```bash
npm test
npm run build
npm run package:xpi
npm run lint -w @ollama-live-translate/extension
```
