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
  ["blackburn rovers", "بلاكبيرن روفرز"],
  ["birmingham city", "برمنغهام سيتي"],
  ["bristol city", "بريستول سيتي"],
  ["burnley", "بيرنلي"],
  ["borussia dortmund", "بوروسيا دورتموند"],
  ["ceramica cleopatra", "سيراميكا كليوباترا"],
  ["chelsea", "تشيلسي"],
  ["derby county", "ديربي كاونتي"],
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
  ["middlesbrough", "ميدلسبره"],
  ["modern sport", "مودرن سبورت"],
  ["national bank", "البنك الأهلي المصري"],
  ["national bank of egypt", "البنك الأهلي المصري"],
  ["norwich city", "نوريتش سيتي"],
  ["paris saint germain", "باريس سان جيرمان"],
  ["portsmouth", "بورتسموث"],
  ["preston north end", "بريستون نورث إند"],
  ["petrojet", "بتروجيت"],
  ["pharco", "فاركو"],
  ["pyramids", "بيراميدز"],
  ["real madrid", "ريال مدريد"],
  ["smouha", "سموحة"],
  ["sheffield united", "شيفيلد يونايتد"],
  ["stoke city", "ستوك سيتي"],
  ["talaea el gaish", "طلائع الجيش"],
  ["telecom egypt", "نادي المصرية للاتصالات"],
  ["telephonat beni suef", "تليفونات بني سويف"],
  ["tottenham hotspur", "توتنهام هوتسبير"],
  ["wadi degla", "وادي دجلة"],
  ["west ham united", "وست هام يونايتد"],
  ["west bromwich albion", "وست بروميتش ألبيون"],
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

const ARABIC_COMPETITION_NAMES = new Map(Object.entries({
  "afc champions league": "دوري أبطال آسيا",
  "caf africa cup of nations": "كأس الأمم الأفريقية",
  championship: "دوري البطولة الإنجليزية",
  "chinese super league": "الدوري الصيني الممتاز",
  "english premier league": "الدوري الإنجليزي الممتاز",
  "fa cup": "كأس الاتحاد الإنجليزي",
  "fifa club world cup": "كأس العالم للأندية",
  "fifa world cup": "كأس العالم",
  "la liga": "الدوري الإسباني",
  "ligue 1": "الدوري الفرنسي",
  "premier league": "الدوري الإنجليزي الممتاز",
  "saudi pro league": "دوري روشن السعودي",
  "serie a": "الدوري الإيطالي",
  "uefa champions league": "دوري أبطال أوروبا"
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

function transliterateName(name) {
  return name.split(" ").map(transliterateWord).join(" ");
}

export function getLocalizedTeamName(name, language = "en") {
  if (language !== "ar") return name;
  const normalized = normalizeName(name);
  if (!normalized) return name;
  return ARABIC_CLUB_NAMES.get(normalized) ||
    transliterateName(normalized);
}

export function getLocalizedCountryName(name, language = "en") {
  if (language !== "ar" || !name) return name;
  const normalized = normalizeName(name);
  if (!normalized) return name;
  const curated = ARABIC_COUNTRY_NAMES.get(normalized);
  if (curated) return curated;
  const regionCode = countryRegionCodes.get(normalized);
  if (regionCode && arabicRegionNames) return arabicRegionNames.of(regionCode);
  return transliterateName(normalized);
}

export function getLocalizedCompetitionName(name, language = "en") {
  if (language !== "ar" || !name) return name;
  const normalized = normalizeName(name);
  if (!normalized) return name;
  return ARABIC_COMPETITION_NAMES.get(normalized) || transliterateName(normalized);
}
