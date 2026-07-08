# The Needle — Mobil Host Uygulaması (React Native CLI)

Bu paket host (oda kuran) oyuncunun native mobil uygulamasıdır. Tüm TypeScript
kaynak kodu buradadır; native `android/` ve `ios/` klasörleri repoya dahil değildir
ve React Native CLI şablonundan bir kez üretilmelidir.

## Native projeyi üretme

```bash
# Monorepo dışında geçici bir yerde, app.json'daki isimle birebir aynı olacak şekilde:
npx @react-native-community/cli@latest init NeedleHost --version 0.74.5

# Oluşan NeedleHost/ içinden SADECE şu iki klasörü bu dizine kopyala:
#   NeedleHost/android  ->  apps/mobile-host/android
#   NeedleHost/ios      ->  apps/mobile-host/ios
```

Sonra:

```bash
cd apps/mobile-host
npm install            # bu paket npm workspaces DIŞINDADIR (RN hoisting sorunlarını önlemek için)
npm run android        # Android emülatör/cihaz
npm run ios            # iOS (macOS + CocoaPods: cd ios && pod install)
```

## Sunucu adresi

`src/config.ts`:
- Android emülatör: `http://10.0.2.2:3001` (varsayılan)
- Gerçek cihaz: makinenin LAN IP'si, ör. `http://192.168.1.20:3001`

## Mimari notu

`metro.config.js`, `packages/shared-types` klasörünü izler; ortak tipler ve
sabitler (`@needle/shared`) doğrudan TypeScript kaynağından paketlenir.
Oyun ekranları web misafir uygulamasıyla birebir görsel paritede tutulmalıdır (spec §7.2).
