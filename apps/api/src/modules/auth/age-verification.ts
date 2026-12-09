// #289 — e-Devlet yaş doğrulama belirteci (Sosyal Ağ Sağlayıcı ... Yaş Doğrulamaya İlişkin Yönetmelik,
// RG 10.10.2026/33396, Md. 6–7). Belirteci Siber Güvenlik Başkanlığı üretir; yalnız 15/18 yaş eşiğini taşır.
// Belirtecin yapısı ve doğrulama süreci Md. 12'deki Başkanlık rehberine bırakıldı ve rehber henüz yayımlanmadı.
// Bu yüzden varsayılan doğrulayıcı hiçbir belirteci kabul etmez: anahtar açılırsa kayıt güvenli tarafta kapanır.
//
// Kurallar (Md. 7/1-ç): belirteç yalnız yaş doğrulama amacıyla kullanılır; saklanmaz, loglanmaz, e-postaya yazılmaz.

/** ADULT: 18 yaşını doldurmuş. UNDER_18: 15–17 veya 15 altı (KararVer yalnız 18+ hizmet verir). */
export type AgeCheckResult = "ADULT" | "UNDER_18" | "INVALID" | "UNAVAILABLE";

export type AgeVerifier = {
  verify(token: string): Promise<AgeCheckResult>;
};

/** Rehber yayımlanana kadar kullanılan doğrulayıcı: Başkanlık servisine bağlanamaz, hep UNAVAILABLE döner. */
export const unavailableAgeVerifier: AgeVerifier = {
  async verify() {
    return "UNAVAILABLE";
  },
};

export const AGE_TOKEN_MAX_LENGTH = 4096;
