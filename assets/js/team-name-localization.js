const ARABIC_CLUB_NAMES = new Map([
  ["al ahly", "الأهلي"],
  ["al ahly benghazi", "الأهلي بنغازي"],
  ["al ittihad alexandria", "الاتحاد السكندري"],
  ["al ittihad el iskandary", "الاتحاد السكندري"],
  ["al masry", "المصري"],
  ["al mokawloon al arab", "المقاولون العرب"],
  ["al mokawloon", "المقاولون العرب"],
  ["al nassr", "النصر"],
  ["al hilal", "الهلال"],
  ["al ittihad", "الاتحاد"],
  ["al ain", "العين"],
  ["al sadd", "السد"],
  ["al duhail", "الدحيل"],
  ["arsenal", "أرسنال"],
  ["as roma", "روما"],
  ["atletico madrid", "أتلتيكو مدريد"],
  ["baladeyet al mahalla", "بلدية المحلة"],
  ["baladiyat el mahalla", "بلدية المحلة"],
  ["barcelona", "برشلونة"],
  ["bayern munich", "بايرن ميونخ"],
  ["borussia dortmund", "بوروسيا دورتموند"],
  ["ceramica cleopatra", "سيراميكا كليوباترا"],
  ["chelsea", "تشيلسي"],
  ["el dakhleya", "الداخلية"],
  ["el daklyeh", "الداخلية"],
  ["el gouna", "الجونة"],
  ["enppi", "إنبي"],
  ["future", "فيوتشر"],
  ["ghazl al mehalla", "غزل المحلة"],
  ["ghazl el mahalla", "غزل المحلة"],
  ["haras el hodood", "حرس الحدود"],
  ["haras el hodoud", "حرس الحدود"],
  ["ismaily", "الإسماعيلي"],
  ["juventus", "يوفنتوس"],
  ["liverpool", "ليفربول"],
  ["manchester city", "مانشستر سيتي"],
  ["manchester united", "مانشستر يونايتد"],
  ["modern sport", "مودرن سبورت"],
  ["national bank", "البنك الأهلي المصري"],
  ["national bank of egypt", "البنك الأهلي المصري"],
  ["paris saint germain", "باريس سان جيرمان"],
  ["petrojet", "بتروجيت"],
  ["pharco", "فاركو"],
  ["pyramids", "بيراميدز"],
  ["real madrid", "ريال مدريد"],
  ["smouha", "سموحة"],
  ["talaea el gaish", "طلائع الجيش"],
  ["telecom egypt", "نادي المصرية للاتصالات"],
  ["telephonat beni suef", "تليفونات بني سويف"],
  ["tottenham hotspur", "توتنهام هوتسبير"],
  ["wadi degla", "وادي دجلة"],
  ["zed", "زد"],
  ["zamalek", "الزمالك"]
]);

const ARABIC_COUNTRY_NAMES = new Map(Object.entries({
  algeria: "الجزائر",
  angola: "أنغولا",
  argentina: "الأرجنتين",
  australia: "أستراليا",
  austria: "النمسا",
  belgium: "بلجيكا",
  benin: "بنين",
  botswana: "بوتسوانا",
  brazil: "البرازيل",
  "burkina faso": "بوركينا فاسو",
  burundi: "بوروندي",
  cameroon: "الكاميرون",
  china: "الصين",
  colombia: "كولومبيا",
  congo: "الكونغو",
  "dr congo": "الكونغو الديمقراطية",
  "congo dr": "الكونغو الديمقراطية",
  "republic of the congo": "جمهورية الكونغو",
  djibouti: "جيبوتي",
  ecuador: "الإكوادور",
  egypt: "مصر",
  england: "إنجلترا",
  eswatini: "إسواتيني",
  ethiopia: "إثيوبيا",
  france: "فرنسا",
  gabon: "الغابون",
  gambia: "غامبيا",
  germany: "ألمانيا",
  ghana: "غانا",
  greece: "اليونان",
  guinea: "غينيا",
  "guinea bissau": "غينيا بيساو",
  israel: "إسرائيل",
  italy: "إيطاليا",
  "ivory coast": "ساحل العاج",
  "cote d ivoire": "ساحل العاج",
  japan: "اليابان",
  kazakhstan: "كازاخستان",
  kenya: "كينيا",
  lesotho: "ليسوتو",
  liberia: "ليبيريا",
  libya: "ليبيا",
  malawi: "ملاوي",
  mali: "مالي",
  mauritania: "موريتانيا",
  mauritius: "موريشيوس",
  mexico: "المكسيك",
  morocco: "المغرب",
  mozambique: "موزمبيق",
  namibia: "ناميبيا",
  netherlands: "هولندا",
  niger: "النيجر",
  nigeria: "نيجيريا",
  paraguay: "باراغواي",
  portugal: "البرتغال",
  rwanda: "رواندا",
  "saudi arabia": "السعودية",
  scotland: "اسكتلندا",
  senegal: "السنغال",
  seychelles: "سيشل",
  "sierra leone": "سيراليون",
  somalia: "الصومال",
  "south africa": "جنوب أفريقيا",
  spain: "إسبانيا",
  sudan: "السودان",
  switzerland: "سويسرا",
  tanzania: "تنزانيا",
  togo: "توغو",
  tunisia: "تونس",
  turkey: "تركيا",
  turkiye: "تركيا",
  uganda: "أوغندا",
  "united states": "الولايات المتحدة",
  usa: "الولايات المتحدة",
  zambia: "زامبيا",
  zimbabwe: "زيمبابوي",
  wales: "ويلز",
  "northern ireland": "أيرلندا الشمالية",
  "south america": "أمريكا الجنوبية",
  asia: "آسيا",
  international: "دولي"
}));

const SUFFIXES = new Set(["afc", "cf", "club", "fc", "football", "sc", "sporting"]);
const DIGRAPHS = [
  ["ch", "تش"], ["sh", "ش"], ["th", "ث"], ["kh", "خ"], ["gh", "غ"],
  ["ph", "ف"], ["ck", "ك"], ["qu", "ق"], ["oo", "و"], ["ee", "ي"],
  ["ea", "ي"], ["ai", "اي"], ["ay", "اي"], ["ou", "و"], ["oi", "وي"],
  ["ie", "ي"]
];
const LETTERS = {
  a: "ا", b: "ب", c: "ك", d: "د", e: "ي", f: "ف", g: "ج", h: "ه",
  i: "ي", j: "ج", k: "ك", l: "ل", m: "م", n: "ن", o: "و", p: "ب",
  q: "ق", r: "ر", s: "س", t: "ت", u: "و", v: "ف", w: "و", x: "كس",
  y: "ي", z: "ز"
};

const englishRegionNames = typeof Intl.DisplayNames === "function"
  ? new Intl.DisplayNames(["en"], { type: "region", fallback: "none" })
  : null;
const arabicRegionNames = typeof Intl.DisplayNames === "function"
  ? new Intl.DisplayNames(["ar"], { type: "region", fallback: "none" })
  : null;
const countryRegionCodes = new Map();
if (englishRegionNames) {
  for (let first = 65; first <= 90; first += 1) {
    for (let second = 65; second <= 90; second += 1) {
      const code = String.fromCharCode(first, second);
      const country = englishRegionNames.of(code);
      if (country && country !== code && !country.startsWith("Unknown")) {
        countryRegionCodes.set(normalizeName(country), code);
      }
    }
  }
}

function normalizeName(name) {
  return String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ")
    .trim().split(/\s+/).filter((part) => !SUFFIXES.has(part)).join(" ");
}

function transliterateWord(word) {
  let output = "";
  for (let index = 0; index < word.length;) {
    const digraph = DIGRAPHS.find(([letters]) => word.startsWith(letters, index));
    if (digraph) {
      output += digraph[1];
      index += digraph[0].length;
    } else {
      output += LETTERS[word[index]] || word[index];
      index += 1;
    }
  }
  return output;
}

export function getLocalizedTeamName(name, language = "en") {
  if (language !== "ar") return name;
  const normalized = normalizeName(name);
  if (!normalized) return name;
  return ARABIC_CLUB_NAMES.get(normalized) ||
    normalized.split(" ").map(transliterateWord).join(" ");
}

export function getLocalizedCountryName(name, language = "en") {
  if (language !== "ar" || !name) return name;
  const normalized = normalizeName(name);
  if (!normalized) return name;
  const curated = ARABIC_COUNTRY_NAMES.get(normalized);
  if (curated) return curated;
  const regionCode = countryRegionCodes.get(normalized);
  if (regionCode && arabicRegionNames) return arabicRegionNames.of(regionCode);
  return normalized.split(" ").map(transliterateWord).join(" ");
}
