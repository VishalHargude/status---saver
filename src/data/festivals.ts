export interface FestivalInfo {
  id: string;
  badge: string;
  headline: string;
  wishMarathi: string;
  wishEnglish: string;
  gradientClass: string;
}

const FESTIVALS: Record<string, FestivalInfo> = {
  new_year: {
    id: 'new_year',
    badge: '✨ HAPPY NEW YEAR ✨',
    headline: 'नवीन वर्षाच्या हार्दिक शुभेच्छा!',
    wishMarathi: 'सुख, समृद्धी आणि उत्तम आरोग्य लाभो!',
    wishEnglish: 'Wishing you joy, peace & success all year long!',
    gradientClass: 'from-[#0F172A] via-[#1E3A8A] to-[#312E81]',
  },
  makar_sankranti: {
    id: 'makar_sankranti',
    badge: '🪁 मकर संक्रांत 🪁',
    headline: 'तिळगुळ घ्या, गोड गोड बोला!',
    wishMarathi: 'मकर संक्रांतीच्या हार्दिक शुभेच्छा!',
    wishEnglish: 'Happy Makar Sankranti · Warmth & Sweetness Always',
    gradientClass: 'from-[#9A3412] via-[#EA580C] to-[#D97706]',
  },
  republic_day: {
    id: 'republic_day',
    badge: '🇮🇳 HAPPY REPUBLIC DAY 🇮🇳',
    headline: 'प्रजासत्ताक दिनाच्या शुभेच्छा!',
    wishMarathi: 'जय हिंद! जय भारत! वंदे मातरम्!',
    wishEnglish: 'Celebrating the pride and spirit of India!',
    gradientClass: 'from-[#C2410C] via-[#1E3A8A] to-[#15803D]',
  },
  shivaji_jayanti: {
    id: 'shivaji_jayanti',
    badge: '🚩 जय जिजाऊ · जय शिवराय 🚩',
    headline: 'शिवजयंतीच्या हार्दिक शुभेच्छा!',
    wishMarathi: 'छत्रपती शिवाजी महाराजांना त्रिवार मानाचा मुजरा!',
    wishEnglish: 'Chhatrapati Shivaji Maharaj Jayanti',
    gradientClass: 'from-[#7C2D12] via-[#EA580C] to-[#B45309]',
  },
  maharashtra_din: {
    id: 'maharashtra_din',
    badge: '🚩 जय महाराष्ट्र 🚩',
    headline: 'महाराष्ट्र दिनाच्या शुभेच्छा!',
    wishMarathi: 'गर्जा महाराष्ट्र माझा! मंगल देशा, पवित्र देशा!',
    wishEnglish: 'Happy Maharashtra Day · 1st May',
    gradientClass: 'from-[#9A3412] via-[#EA580C] to-[#C2410C]',
  },
  independence_day: {
    id: 'independence_day',
    badge: '🇮🇳 HAPPY INDEPENDENCE DAY 🇮🇳',
    headline: 'स्वातंत्र्य दिनाच्या शुभेच्छा!',
    wishMarathi: 'जय हिंद! जय भारत! तिरंग्याला सलाम!',
    wishEnglish: 'Saluting the Spirit of Freedom & Unity',
    gradientClass: 'from-[#EA580C] via-[#1D4ED8] to-[#15803D]',
  },
  christmas: {
    id: 'christmas',
    badge: '🎄 MERRY CHRISTMAS 🎄',
    headline: 'नाताळच्या हार्दिक शुभेच्छा!',
    wishMarathi: 'सुख, शांती आणि आनंद सदैव नांदो!',
    wishEnglish: 'Wishing you warmth, love & joyful moments!',
    gradientClass: 'from-[#7F1D1D] via-[#B91C1C] to-[#14532D]',
  },
  womens_day: {
    id: 'womens_day',
    badge: "💐 HAPPY WOMEN'S DAY 💐",
    headline: 'जागतिक महिला दिनाच्या शुभेच्छा!',
    wishMarathi: 'स्त्री शक्तीला व तिच्या कर्तृत्वाला मानाचा सलाम!',
    wishEnglish: 'Celebrating Grace, Strength & Inspiration',
    gradientClass: 'from-[#831843] via-[#DB2777] to-[#9333EA]',
  },
  ambedkar_jayanti: {
    id: 'ambedkar_jayanti',
    badge: '💙 जय भीम · नमो बुद्धाय 💙',
    headline: 'डॉ. बाबासाहेब आंबेडकर जयंती!',
    wishMarathi: 'शिका, संघटित व्हा आणि संघर्ष करा! विनम्र अभिवादन!',
    wishEnglish: 'Saluting the Architect of the Indian Constitution',
    gradientClass: 'from-[#0F172A] via-[#1D4ED8] to-[#1E3A8A]',
  },
  teachers_day: {
    id: 'teachers_day',
    badge: "📚 HAPPY TEACHERS' DAY 🙏",
    headline: 'शिक्षक दिनाच्या हार्दिक शुभेच्छा!',
    wishMarathi: 'आयुष्याला दिशा देणाऱ्या सर्व शिक्षकांना सलाम!',
    wishEnglish: 'Thank You for Guiding & Inspiring Every Step',
    gradientClass: 'from-[#78350F] via-[#D97706] to-[#9A3412]',
  },
  gandhi_jayanti: {
    id: 'gandhi_jayanti',
    badge: '🇮🇳 सत्यमेव जयते 🇮🇳',
    headline: 'गांधी जयंतीनिमित्त विनम्र अभिवादन!',
    wishMarathi: 'सत्य, अहिंसा आणि शांततेचा संदेश जपूया!',
    wishEnglish: 'Remembering Bapu on Gandhi Jayanti',
    gradientClass: 'from-[#C2410C] via-[#0F766E] to-[#15803D]',
  },
  childrens_day: {
    id: 'childrens_day',
    badge: "🎈 HAPPY CHILDREN'S DAY ✨",
    headline: 'बालदिनाच्या गोड शुभेच्छा!',
    wishMarathi: 'मनातील निरागसता आणि आनंद सदैव फुलत राहो!',
    wishEnglish: 'Wishing Every Child Joy, Dreams & Bright Smiles',
    gradientClass: 'from-[#1D4ED8] via-[#7C3AED] to-[#EA580C]',
  },
  mahashivratri: {
    id: 'mahashivratri',
    badge: '🔱 ॐ नमः शिवाय 🔱',
    headline: 'महाशिवरात्रीच्या हार्दिक शुभेच्छा!',
    wishMarathi: 'हर हर महादेव! शंभो महादेवाची कृपा सदैव राहो!',
    wishEnglish: 'Happy Mahashivratri · Peace & Blessings',
    gradientClass: 'from-[#1E1B4B] via-[#4338CA] to-[#312E81]',
  },
  holi: {
    id: 'holi',
    badge: '🎨 HAPPY HOLI 🎨',
    headline: 'होळीच्या रंगीबेरंगी शुभेच्छा!',
    wishMarathi: 'आनंद, प्रेम आणि सुखाचे रंग आयुष्यात बहरोत!',
    wishEnglish: 'May your life be filled with vibrant colors of joy!',
    gradientClass: 'from-[#9D174D] via-[#DB2777] to-[#EA580C]',
  },
  gudhi_padwa: {
    id: 'gudhi_padwa',
    badge: '✨ शुभ गुढीपाडवा ✨',
    headline: 'गुढीपाडव्याच्या हार्दिक शुभेच्छा!',
    wishMarathi: 'मराठी नववर्ष सुख, समृद्धी आणि भरभराटीचे जावो!',
    wishEnglish: 'Happy Gudhi Padwa · Joyous New Beginnings!',
    gradientClass: 'from-[#9A3412] via-[#EA580C] to-[#CA8A04]',
  },
  ram_navami: {
    id: 'ram_navami',
    badge: '🏹 जय श्री राम 🏹',
    headline: 'श्री राम नवमीच्या मंगल शुभेच्छा!',
    wishMarathi: 'प्रभू श्रीरामांची कृपा सदैव तुमच्यावर राहो!',
    wishEnglish: 'Happy Ram Navami · Peace, Strength & Devotion',
    gradientClass: 'from-[#7C2D12] via-[#EA580C] to-[#D97706]',
  },
  eid_ul_fitr: {
    id: 'eid_ul_fitr',
    badge: '🌙 EID MUBARAK ✨',
    headline: 'ईद मुबारक! Eid Mubarak!',
    wishMarathi: 'प्रेम, शांतता आणि आनंद सदैव तुमच्या सोबत राहो!',
    wishEnglish: 'Wishing you & your loved ones a blessed Eid!',
    gradientClass: 'from-[#064E3B] via-[#047857] to-[#065F46]',
  },
  akshaya_tritiya: {
    id: 'akshaya_tritiya',
    badge: '✨ शुभ अक्षय्य तृतीया ✨',
    headline: 'अक्षय्य तृतीयेच्या शुभेच्छा!',
    wishMarathi: 'सुख, समृद्धी आणि आनंद अखंड राहो!',
    wishEnglish: 'May endless prosperity & good fortune bless your home',
    gradientClass: 'from-[#78350F] via-[#D97706] to-[#B45309]',
  },
  eid_ul_adha: {
    id: 'eid_ul_adha',
    badge: '🌙 EID-UL-ADHA MUBARAK ✨',
    headline: 'ईद-उल-अजहा मुबारक!',
    wishMarathi: 'सुख, शांती आणि समृद्धीच्या हार्दिक शुभेच्छा!',
    wishEnglish: 'May blessings & happiness fill your celebrations!',
    gradientClass: 'from-[#064E3B] via-[#0F766E] to-[#115E59]',
  },
  ashadhi_ekadashi: {
    id: 'ashadhi_ekadashi',
    badge: '🚩 जय हरी विठ्ठल 🚩',
    headline: 'आषाढी एकादशीच्या शुभेच्छा!',
    wishMarathi: 'श्री विठ्ठल-रुक्मिणीची कृपा सदैव राहो!',
    wishEnglish: 'Ram Krishna Hari · Happy Ashadhi Ekadashi',
    gradientClass: 'from-[#7C2D12] via-[#EA580C] to-[#9A3412]',
  },
  guru_purnima: {
    id: 'guru_purnima',
    badge: '🙏 श्री गुरुदेव दत्त 🙏',
    headline: 'गुरुपौर्णिमेच्या हार्दिक शुभेच्छा!',
    wishMarathi: 'सर्व गुरूंच्या चरणी साष्टांग नमस्कार!',
    wishEnglish: 'Happy Guru Purnima · Gratitude & Wisdom',
    gradientClass: 'from-[#7C2D12] via-[#D97706] to-[#92400E]',
  },
  nag_panchami: {
    id: 'nag_panchami',
    badge: '🌿 शुभ नागपंचमी 🌿',
    headline: 'नागपंचमीच्या हार्दिक शुभेच्छा!',
    wishMarathi: 'सुख, आरोग्य आणि समृद्धी लाभो!',
    wishEnglish: 'Happy Nag Panchami · Blessings & Harmony',
    gradientClass: 'from-[#14532D] via-[#15803D] to-[#0F766E]',
  },
  raksha_bandhan: {
    id: 'raksha_bandhan',
    badge: '🧵 HAPPY RAKSHA BANDHAN 🧵',
    headline: 'रक्षाबंधनाच्या प्रेमळ शुभेच्छा!',
    wishMarathi: 'बहीण-भावाच्या अतूट प्रेमाचा गोड सण!',
    wishEnglish: 'Celebrating the eternal bond of love & care!',
    gradientClass: 'from-[#831843] via-[#BE185D] to-[#EA580C]',
  },
  janmashtami: {
    id: 'janmashtami',
    badge: '🦚 जय श्रीकृष्ण 🦚',
    headline: 'जन्माष्टमीच्या हार्दिक शुभेच्छा!',
    wishMarathi: 'गोविंदा रे गोपाळा! सुख व आनंदाचा वर्षाव होवो!',
    wishEnglish: 'Happy Krishna Janmashtami & Dahi Handi!',
    gradientClass: 'from-[#1E3A8A] via-[#1D4ED8] to-[#0F766E]',
  },
  ganesh_chaturthi: {
    id: 'ganesh_chaturthi',
    badge: '🌺 गणपती बाप्पा मोरया 🌺',
    headline: 'गणेशोत्सवाच्या हार्दिक शुभेच्छा!',
    wishMarathi: 'मंगलमूर्ती मोरया! सुख, समृद्धी व ऐश्वर्य लाभो!',
    wishEnglish: 'Happy Ganesh Chaturthi · May Bappa Bless You!',
    gradientClass: 'from-[#991B1B] via-[#EA580C] to-[#D97706]',
  },
  navratri: {
    id: 'navratri',
    badge: '🔱 जय अंबा माता 🔱',
    headline: 'नवरात्रीच्या मंगलमय शुभेच्छा!',
    wishMarathi: 'आई जगदंबेची कृपा सदैव तुमच्या सोबत राहो!',
    wishEnglish: 'Happy Navratri · Strength, Devotion & Joy!',
    gradientClass: 'from-[#881337] via-[#DC2626] to-[#EA580C]',
  },
  dussehra: {
    id: 'dussehra',
    badge: '🌿 शुभ विजयादशमी 🏹',
    headline: 'दसऱ्याच्या सोनेरी शुभेच्छा!',
    wishMarathi: 'सोनं घ्या, सोन्यासारखं राहा! शुभ दसरा!',
    wishEnglish: 'Happy Dussehra · Victory of Good & Prosperity',
    gradientClass: 'from-[#78350F] via-[#D97706] to-[#EA580C]',
  },
  dhanteras: {
    id: 'dhanteras',
    badge: '🪙 शुभ धनत्रयोदशी 🪔',
    headline: 'धनत्रयोदशीच्या हार्दिक शुभेच्छा!',
    wishMarathi: 'आरोग्य, धन आणि सौभाग्याचा वर्षाव होवो!',
    wishEnglish: 'Happy Dhanteras · Wealth, Health & Glow!',
    gradientClass: 'from-[#7C2D12] via-[#B45309] to-[#D97706]',
  },
  diwali: {
    id: 'diwali',
    badge: '🪔 शुभ दीपावली ✨',
    headline: 'दिवाळीच्या हार्दिक शुभेच्छा!',
    wishMarathi: 'पणत्यांच्या प्रकाशाने तुमचे आयुष्य उजळून निघो!',
    wishEnglish: 'Happy Diwali · Festival of Lights & Prosperity!',
    gradientClass: 'from-[#581C87] via-[#C2410C] to-[#D97706]',
  },
  bhau_beej: {
    id: 'bhau_beej',
    badge: '🪔 पाडवा व भाऊबीज 💛',
    headline: 'पाडवा व भाऊबीजेच्या शुभेच्छा!',
    wishMarathi: 'स्नेह, प्रेम आणि आनंदाने घर बहरून जावो!',
    wishEnglish: 'Happy Diwali Padwa & Bhau Beej!',
    gradientClass: 'from-[#7C2D12] via-[#EA580C] to-[#BE185D]',
  },
  tulsi_vivah: {
    id: 'tulsi_vivah',
    badge: '🌿 शुभ तुळशी विवाह 🌿',
    headline: 'तुळशी विवाहाच्या शुभेच्छा!',
    wishMarathi: 'सुख, शांती आणि मांगल्याचा आशीर्वाद लाभो!',
    wishEnglish: 'Happy Tulsi Vivah · Auspicious Blessings',
    gradientClass: 'from-[#14532D] via-[#047857] to-[#B45309]',
  },
};

const FIXED_DATES: Record<string, string> = {
  '01-01': 'new_year',
  '01-14': 'makar_sankranti',
  '01-26': 'republic_day',
  '02-19': 'shivaji_jayanti',
  '03-08': 'womens_day',
  '04-14': 'ambedkar_jayanti',
  '05-01': 'maharashtra_din',
  '08-15': 'independence_day',
  '09-05': 'teachers_day',
  '10-02': 'gandhi_jayanti',
  '11-14': 'childrens_day',
  '12-25': 'christmas',
};

const LUNAR_DATES: Record<string, string> = {
  // 2025
  '2025-02-26': 'mahashivratri',
  '2025-03-14': 'holi',
  '2025-03-30': 'gudhi_padwa',
  '2025-03-31': 'eid_ul_fitr',
  '2025-04-06': 'ram_navami',
  '2025-04-30': 'akshaya_tritiya',
  '2025-06-07': 'eid_ul_adha',
  '2025-07-06': 'ashadhi_ekadashi',
  '2025-07-10': 'guru_purnima',
  '2025-07-29': 'nag_panchami',
  '2025-08-09': 'raksha_bandhan',
  '2025-08-16': 'janmashtami',
  '2025-08-27': 'ganesh_chaturthi',
  '2025-09-22': 'navratri',
  '2025-10-02': 'dussehra',
  '2025-10-18': 'dhanteras',
  '2025-10-20': 'diwali',
  '2025-10-22': 'bhau_beej',
  '2025-11-02': 'tulsi_vivah',
  // 2026
  '2026-02-15': 'mahashivratri',
  '2026-03-04': 'holi',
  '2026-03-19': 'gudhi_padwa',
  '2026-03-20': 'eid_ul_fitr',
  '2026-03-26': 'ram_navami',
  '2026-04-19': 'akshaya_tritiya',
  '2026-05-27': 'eid_ul_adha',
  '2026-07-25': 'ashadhi_ekadashi',
  '2026-07-29': 'guru_purnima',
  '2026-08-17': 'nag_panchami',
  '2026-08-28': 'raksha_bandhan',
  '2026-09-04': 'janmashtami',
  '2026-09-14': 'ganesh_chaturthi',
  '2026-10-11': 'navratri',
  '2026-10-20': 'dussehra',
  '2026-11-06': 'dhanteras',
  '2026-11-08': 'diwali',
  '2026-11-10': 'bhau_beej',
  '2026-11-21': 'tulsi_vivah',
  // 2027
  '2027-03-06': 'mahashivratri',
  '2027-03-10': 'eid_ul_fitr',
  '2027-03-22': 'holi',
  '2027-04-07': 'gudhi_padwa',
  '2027-04-15': 'ram_navami',
  '2027-05-09': 'akshaya_tritiya',
  '2027-05-17': 'eid_ul_adha',
  '2027-07-14': 'ashadhi_ekadashi',
  '2027-07-18': 'guru_purnima',
  '2027-08-06': 'nag_panchami',
  '2027-08-17': 'raksha_bandhan',
  '2027-08-25': 'janmashtami',
  '2027-09-04': 'ganesh_chaturthi',
  '2027-09-30': 'navratri',
  '2027-10-09': 'dussehra',
  '2027-10-26': 'dhanteras',
  '2027-10-28': 'diwali',
  '2027-10-30': 'bhau_beej',
  '2027-11-10': 'tulsi_vivah',
  // 2028
  '2028-02-23': 'mahashivratri',
  '2028-02-27': 'eid_ul_fitr',
  '2028-03-11': 'holi',
  '2028-03-27': 'gudhi_padwa',
  '2028-04-03': 'ram_navami',
  '2028-04-27': 'akshaya_tritiya',
  '2028-05-05': 'eid_ul_adha',
  '2028-07-03': 'ashadhi_ekadashi',
  '2028-07-06': 'guru_purnima',
  '2028-07-26': 'nag_panchami',
  '2028-08-05': 'raksha_bandhan',
  '2028-08-13': 'janmashtami',
  '2028-08-23': 'ganesh_chaturthi',
  '2028-09-19': 'navratri',
  '2028-09-28': 'dussehra',
  '2028-10-15': 'dhanteras',
  '2028-10-17': 'diwali',
  '2028-10-19': 'bhau_beej',
  '2028-10-30': 'tulsi_vivah',
};

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayFestival(date: Date = new Date()): FestivalInfo | null {
  const full = formatDateKey(date);
  const lunarId = LUNAR_DATES[full];
  if (lunarId && FESTIVALS[lunarId]) return FESTIVALS[lunarId];
  const md = full.slice(5);
  const fixedId = FIXED_DATES[md];
  if (fixedId && FESTIVALS[fixedId]) return FESTIVALS[fixedId];
  return null;
}

export function getTodayOrUpcomingFestival(base: Date = new Date()): FestivalInfo {
  const cursor = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  for (let i = 0; i < 366; i++) {
    const match = getTodayFestival(cursor);
    if (match) return match;
    cursor.setDate(cursor.getDate() + 1);
  }
  return FESTIVALS.diwali;
}
