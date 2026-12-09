package com.vidsaver.statussaver

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import java.util.Calendar
import java.util.Locale
import kotlin.math.cos
import kotlin.math.sin

data class FestivalWish(
    val id: String,
    val title: String,
    val subtitle: String,
    val cardBadge: String,
    val cardHeadline: String,
    val cardWishMarathi: String,
    val cardWishEnglish: String,
    val gradientStart: Int,
    val gradientMid: Int,
    val gradientEnd: Int,
    val accentColor: Int
)

/**
 * Built-in Indian & Maharashtra festival calendar (fixed annual + exact 2025-2028 Panchang dates)
 * with on-device custom festive greeting card rendering for rich Android BigPicture notifications.
 */
object FestivalCalendar {

    private val fixedFestivals: Map<String, FestivalWish> = mapOf(
        "01-01" to FestivalWish(
            id = "new_year",
            title = "✨ नवीन वर्षाच्या हार्दिक शुभेच्छा! Happy New Year",
            subtitle = "हे नवीन वर्ष तुमच्या आयुष्यात सुख, समृद्धी आणि आनंद घेऊन येवो! नवीन वर्षाचे खास स्टेटस सेव्ह व शेअर करा.",
            cardBadge = "✨ HAPPY NEW YEAR ✨",
            cardHeadline = "नवीन वर्षाच्या हार्दिक शुभेच्छा!",
            cardWishMarathi = "सुख, समृद्धी आणि उत्तम आरोग्य लाभो",
            cardWishEnglish = "Wishing you joy, peace & success all year long!",
            gradientStart = Color.parseColor("#0F172A"),
            gradientMid = Color.parseColor("#1E3A8A"),
            gradientEnd = Color.parseColor("#312E81"),
            accentColor = Color.parseColor("#FBBF24")
        ),
        "01-14" to FestivalWish(
            id = "makar_sankranti",
            title = "🪁 मकर संक्रांतीच्या हार्दिक शुभेच्छा!",
            subtitle = "तिळगुळ घ्या, गोड गोड बोला! तुम्हाला व तुमच्या परिवाराला मकर संक्रांतीच्या मनःपूर्वक शुभेच्छा.",
            cardBadge = "🪁 मकर संक्रांत 🪁",
            cardHeadline = "तिळगुळ घ्या, गोड गोड बोला!",
            cardWishMarathi = "मकर संक्रांतीच्या हार्दिक शुभेच्छा!",
            cardWishEnglish = "Happy Makar Sankranti · Warmth & Sweetness Always",
            gradientStart = Color.parseColor("#9A3412"),
            gradientMid = Color.parseColor("#EA580C"),
            gradientEnd = Color.parseColor("#D97706"),
            accentColor = Color.parseColor("#FEF08A")
        ),
        "01-26" to FestivalWish(
            id = "republic_day",
            title = "🇮🇳 प्रजासत्ताक दिनाच्या हार्दिक शुभेच्छा!",
            subtitle = "भारताच्या प्रजासत्ताक दिनानिमित्त सर्व भारतीयांना मनःपूर्वक शुभेच्छा! जय हिंद, जय भारत!",
            cardBadge = "🇮🇳 HAPPY REPUBLIC DAY 🇮🇳",
            cardHeadline = "प्रजासत्ताक दिनाच्या शुभेच्छा!",
            cardWishMarathi = "जय हिंद! जय भारत! वंदे मातरम्!",
            cardWishEnglish = "Proud to be Indian · Celebrate with Festive Statuses",
            gradientStart = Color.parseColor("#C2410C"),
            gradientMid = Color.parseColor("#1E3A8A"),
            gradientEnd = Color.parseColor("#15803D"),
            accentColor = Color.parseColor("#FDE68A")
        ),
        "02-19" to FestivalWish(
            id = "shivaji_jayanti",
            title = "🚩 शिवजयंतीच्या हार्दिक शुभेच्छा! जय शिवराय!",
            subtitle = "छत्रपती शिवाजी महाराज यांच्या जयंतीनिमित्त मानाचा मुजरा! सर्वांना शिवजयंतीच्या भगव्या शुभेच्छा!",
            cardBadge = "🚩 जय जिजाऊ · जय शिवराय 🚩",
            cardHeadline = "शिवजयंतीच्या हार्दिक शुभेच्छा!",
            cardWishMarathi = "रयतेचे राजे छत्रपती शिवाजी महाराजांना त्रिवार मुजरा",
            cardWishEnglish = "Chhatrapati Shivaji Maharaj Jayanti",
            gradientStart = Color.parseColor("#7C2D12"),
            gradientMid = Color.parseColor("#EA580C"),
            gradientEnd = Color.parseColor("#B45309"),
            accentColor = Color.parseColor("#FDE047")
        ),
        "03-08" to FestivalWish(
            id = "womens_day",
            title = "💐 जागतिक महिला दिनाच्या हार्दिक शुभेच्छा!",
            subtitle = "प्रत्येक स्त्रीच्या जिद्दीला, प्रेमाला आणि कर्तृत्वाला सलाम! Happy International Women's Day!",
            cardBadge = "💐 HAPPY WOMEN'S DAY 💐",
            cardHeadline = "महिला दिनाच्या हार्दिक शुभेच्छा!",
            cardWishMarathi = "स्त्री शक्तीला व तिच्या कर्तृत्वाला मानाचा सलाम!",
            cardWishEnglish = "Celebrating Grace, Strength & Inspiration",
            gradientStart = Color.parseColor("#831843"),
            gradientMid = Color.parseColor("#DB2777"),
            gradientEnd = Color.parseColor("#9333EA"),
            accentColor = Color.parseColor("#FEF08A")
        ),
        "04-14" to FestivalWish(
            id = "ambedkar_jayanti",
            title = "💙 भारतरत्न डॉ. बाबासाहेब आंबेडकर जयंतीच्या शुभेच्छा!",
            subtitle = "भारतीय संविधानाचे शिल्पकार महामानव डॉ. बाबासाहेब आंबेडकर यांना विनम्र अभिवादन! जय भीम!",
            cardBadge = "💙 जय भीम · नमो बुद्धाय 💙",
            cardHeadline = "डॉ. बाबासाहेब आंबेडकर जयंती!",
            cardWishMarathi = "शिका, संघटित व्हा आणि संघर्ष करा! विनम्र अभिवादन",
            cardWishEnglish = "Saluting the Architect of the Indian Constitution",
            gradientStart = Color.parseColor("#0F172A"),
            gradientMid = Color.parseColor("#1D4ED8"),
            gradientEnd = Color.parseColor("#1E3A8A"),
            accentColor = Color.parseColor("#FDE68A")
        ),
        "05-01" to FestivalWish(
            id = "maharashtra_din",
            title = "🚩 महाराष्ट्र दिनाच्या हार्दिक शुभेच्छा!",
            subtitle = "गर्जा महाराष्ट्र माझा! सर्व मराठी बांधवांना महाराष्ट्र दिनाच्या मनःपूर्वक शुभेच्छा!",
            cardBadge = "🚩 जय महाराष्ट्र 🚩",
            cardHeadline = "महाराष्ट्र दिनाच्या शुभेच्छा!",
            cardWishMarathi = "गर्जा महाराष्ट्र माझा! मंगल देशा, पवित्र देशा!",
            cardWishEnglish = "Happy Maharashtra Day · 1st May",
            gradientStart = Color.parseColor("#9A3412"),
            gradientMid = Color.parseColor("#EA580C"),
            gradientEnd = Color.parseColor("#C2410C"),
            accentColor = Color.parseColor("#FEF08A")
        ),
        "08-15" to FestivalWish(
            id = "independence_day",
            title = "🇮🇳 स्वातंत्र्य दिनाच्या हार्दिक शुभेच्छा!",
            subtitle = "भारताच्या स्वातंत्र्य दिनाच्या लाख लाख शुभेच्छा! देशभक्तीचे सुंदर स्टेटस सेव्ह आणि शेअर करा.",
            cardBadge = "🇮🇳 HAPPY INDEPENDENCE DAY 🇮🇳",
            cardHeadline = "स्वातंत्र्य दिनाच्या शुभेच्छा!",
            cardWishMarathi = "जय हिंद! जय भारत! तिरंग्याला सलाम!",
            cardWishEnglish = "Saluting the Spirit of Freedom & Unity",
            gradientStart = Color.parseColor("#EA580C"),
            gradientMid = Color.parseColor("#1D4ED8"),
            gradientEnd = Color.parseColor("#15803D"),
            accentColor = Color.parseColor("#FEF08A")
        ),
        "09-05" to FestivalWish(
            id = "teachers_day",
            title = "📚 शिक्षक दिनाच्या हार्दिक शुभेच्छा! Happy Teachers' Day",
            subtitle = "ज्ञानदानाचे पवित्र कार्य करणाऱ्या सर्व गुरूंना आणि शिक्षकांना विनम्र प्रणाम!",
            cardBadge = "📚 HAPPY TEACHERS' DAY 🙏",
            cardHeadline = "शिक्षक दिनाच्या हार्दिक शुभेच्छा!",
            cardWishMarathi = "आयुष्याला दिशा देणाऱ्या सर्व शिक्षकांना सलाम!",
            cardWishEnglish = "Thank You for Guiding & Inspiring Every Step",
            gradientStart = Color.parseColor("#78350F"),
            gradientMid = Color.parseColor("#D97706"),
            gradientEnd = Color.parseColor("#9A3412"),
            accentColor = Color.parseColor("#FEF9C3")
        ),
        "10-02" to FestivalWish(
            id = "gandhi_jayanti",
            title = "🇮🇳 महात्मा गांधी जयंतीनिमित्त विनम्र अभिवादन!",
            subtitle = "सत्य आणि अहिंसेचा संदेश देणाऱ्या राष्ट्रपिता महात्मा गांधी यांना कोटि कोटि प्रणाम!",
            cardBadge = "🇮🇳 सत्यमेव जयते 🇮🇳",
            cardHeadline = "गांधी जयंतीनिमित्त अभिवादन!",
            cardWishMarathi = "सत्य, अहिंसा आणि शांततेचा संदेश जपूया",
            cardWishEnglish = "Remembering Bapu on Gandhi Jayanti",
            gradientStart = Color.parseColor("#C2410C"),
            gradientMid = Color.parseColor("#0F766E"),
            gradientEnd = Color.parseColor("#15803D"),
            accentColor = Color.parseColor("#FEF08A")
        ),
        "11-14" to FestivalWish(
            id = "childrens_day",
            title = "🎈 बालदिनाच्या गोड शुभेच्छा! Happy Children's Day!",
            subtitle = "निरागस हास्य आणि बालपणाचा आनंद सदैव जपून ठेवा! सर्व मुलांना बालदिनाच्या खूप खूप शुभेच्छा!",
            cardBadge = "🎈 HAPPY CHILDREN'S DAY ✨",
            cardHeadline = "बालदिनाच्या गोड शुभेच्छा!",
            cardWishMarathi = "मनातील निरागसता आणि आनंद सदैव फुलत राहो!",
            cardWishEnglish = "Wishing Every Child Joy, Dreams & Bright Smiles",
            gradientStart = Color.parseColor("#1D4ED8"),
            gradientMid = Color.parseColor("#7C3AED"),
            gradientEnd = Color.parseColor("#EA580C"),
            accentColor = Color.parseColor("#FEF08A")
        ),
        "12-25" to FestivalWish(
            id = "christmas",
            title = "🎄 Merry Christmas! नाताळच्या हार्दिक शुभेच्छा!",
            subtitle = "तुम्हाला आणि तुमच्या परिवाराला नाताळच्या प्रेमळ शुभेच्छा! May this Christmas bring peace & happiness.",
            cardBadge = "🎄 MERRY CHRISTMAS 🎄",
            cardHeadline = "नाताळच्या हार्दिक शुभेच्छा!",
            cardWishMarathi = "सुख, शांती आणि आनंद सदैव नांदो",
            cardWishEnglish = "Wishing you warmth, love & joyful moments!",
            gradientStart = Color.parseColor("#7F1D1D"),
            gradientMid = Color.parseColor("#B91C1C"),
            gradientEnd = Color.parseColor("#14532D"),
            accentColor = Color.parseColor("#FDE68A")
        )
    )

    private val mahashivratri = FestivalWish(
        id = "mahashivratri",
        title = "🔱 महाशिवरात्रीच्या हार्दिक शुभेच्छा! हर हर महादेव!",
        subtitle = "भोलेनाथाची कृपा तुमच्या व तुमच्या परिवारावर सदैव राहो! महाशिवरात्रीचे भक्तीमय स्टेटस सेव्ह करा.",
        cardBadge = "🔱 ॐ नमः शिवाय 🔱",
        cardHeadline = "महाशिवरात्रीच्या शुभेच्छा!",
        cardWishMarathi = "हर हर महादेव! शंभो महादेवाची कृपा सदैव राहो",
        cardWishEnglish = "Happy Mahashivratri · Peace & Blessings",
        gradientStart = Color.parseColor("#1E1B4B"),
        gradientMid = Color.parseColor("#4338CA"),
        gradientEnd = Color.parseColor("#312E81"),
        accentColor = Color.parseColor("#FCD34D")
    )

    private val holi = FestivalWish(
        id = "holi",
        title = "🎨 होळी व धूलिवंदनाच्या रंगीबेरंगी शुभेच्छा!",
        subtitle = "तुमचे आयुष्य आनंदाच्या आणि प्रेमाच्या रंगांनी बहरून जावो! Happy Holi to you & your family!",
        cardBadge = "🎨 HAPPY HOLI 🎨",
        cardHeadline = "होळीच्या रंगीबेरंगी शुभेच्छा!",
        cardWishMarathi = "आनंद, प्रेम आणि सुखाचे रंग आयुष्यात बहरोत",
        cardWishEnglish = "May your life be filled with vibrant colors of joy!",
        gradientStart = Color.parseColor("#9D174D"),
        gradientMid = Color.parseColor("#DB2777"),
        gradientEnd = Color.parseColor("#EA580C"),
        accentColor = Color.parseColor("#FEF08A")
    )

    private val gudhiPadwa = FestivalWish(
        id = "gudhi_padwa",
        title = "🪁 गुढीपाडव्याच्या हार्दिक शुभेच्छा! मराठी नववर्ष ✨",
        subtitle = "नवीन संकल्पाची, समृद्धीची आणि आरोग्याची गुढी उभारूया! तुम्हाला व परिवाराला गुढीपाडव्याच्या खूप खूप शुभेच्छा!",
        cardBadge = "✨ शुभ गुढीपाडवा ✨",
        cardHeadline = "गुढीपाडव्याच्या हार्दिक शुभेच्छा!",
        cardWishMarathi = "मराठी नववर्ष सुख, समृद्धी आणि भरभराटीचे जावो",
        cardWishEnglish = "Happy Gudhi Padwa · Joyous New Beginnings!",
        gradientStart = Color.parseColor("#9A3412"),
        gradientMid = Color.parseColor("#EA580C"),
        gradientEnd = Color.parseColor("#CA8A04"),
        accentColor = Color.parseColor("#FEF9C3")
    )

    private val ramNavami = FestivalWish(
        id = "ram_navami",
        title = "🏹 श्री राम नवमीच्या हार्दिक शुभेच्छा! जय श्री राम!",
        subtitle = "प्रभू श्रीरामांचा आशीर्वाद तुमच्या जीवनात सुख, शांती आणि यश घेऊन येवो! राम नवमीच्या मंगल शुभेच्छा.",
        cardBadge = "🏹 जय श्री राम 🏹",
        cardHeadline = "राम नवमीच्या मंगल शुभेच्छा!",
        cardWishMarathi = "प्रभू श्रीरामांची कृपा सदैव तुमच्यावर राहो",
        cardWishEnglish = "Happy Ram Navami · Peace, Strength & Devotion",
        gradientStart = Color.parseColor("#7C2D12"),
        gradientMid = Color.parseColor("#EA580C"),
        gradientEnd = Color.parseColor("#D97706"),
        accentColor = Color.parseColor("#FEF08A")
    )

    private val eidUlFitr = FestivalWish(
        id = "eid_ul_fitr",
        title = "🌙 ईद मुबारक! Eid-ul-Fitr Mubarak ✨",
        subtitle = "तुम्हाला व तुमच्या परिवाराला ईदच्या मनःपूर्वक शुभेच्छा! May this Eid bring peace, happiness & blessings.",
        cardBadge = "🌙 EID MUBARAK ✨",
        cardHeadline = "ईद मुबारक! Eid Mubarak!",
        cardWishMarathi = "प्रेम, शांतता आणि आनंद सदैव तुमच्या सोबत राहो",
        cardWishEnglish = "Wishing you & your loved ones a blessed Eid!",
        gradientStart = Color.parseColor("#064E3B"),
        gradientMid = Color.parseColor("#047857"),
        gradientEnd = Color.parseColor("#065F46"),
        accentColor = Color.parseColor("#FDE68A")
    )

    private val akshayaTritiya = FestivalWish(
        id = "akshaya_tritiya",
        title = "✨ अक्षय्य तृतीयेच्या हार्दिक शुभेच्छा!",
        subtitle = "तुमच्या आयुष्यात सुख, समृद्धी आणि सौभाग्याचा अक्षय्य वर्षाव होवो! Happy Akshaya Tritiya!",
        cardBadge = "✨ शुभ अक्षय्य तृतीया ✨",
        cardHeadline = "अक्षय्य तृतीयेच्या शुभेच्छा!",
        cardWishMarathi = "सुख, समृद्धी आणि आनंद अखंड राहो",
        cardWishEnglish = "May endless prosperity & good fortune bless your home",
        gradientStart = Color.parseColor("#78350F"),
        gradientMid = Color.parseColor("#D97706"),
        gradientEnd = Color.parseColor("#B45309"),
        accentColor = Color.parseColor("#FEF9C3")
    )

    private val eidUlAdha = FestivalWish(
        id = "eid_ul_adha",
        title = "🌙 बकरी ईद मुबारक! Eid-ul-Adha Mubarak ✨",
        subtitle = "तुम्हाला व तुमच्या परिवाराला ईद-उल-अजहाच्या हार्दिक शुभेच्छा! Wishing you joy, peace & harmony.",
        cardBadge = "🌙 EID-UL-ADHA MUBARAK ✨",
        cardHeadline = "ईद-उल-अजहा मुबारक!",
        cardWishMarathi = "सुख, शांती आणि समृद्धीच्या हार्दिक शुभेच्छा",
        cardWishEnglish = "May blessings & happiness fill your celebrations!",
        gradientStart = Color.parseColor("#064E3B"),
        gradientMid = Color.parseColor("#0F766E"),
        gradientEnd = Color.parseColor("#115E59"),
        accentColor = Color.parseColor("#FDE68A")
    )

    private val ashadhiEkadashi = FestivalWish(
        id = "ashadhi_ekadashi",
        title = "🚩 आषाढी एकादशीच्या भक्तीमय शुभेच्छा! जय हरी विठ्ठल!",
        subtitle = "पांडुरंगाचा आशीर्वाद तुमच्या व परिवाराच्या पाठीशी सदैव राहो! विठ्ठल विठ्ठल जय हरी विठ्ठल!",
        cardBadge = "🚩 जय हरी विठ्ठल 🚩",
        cardHeadline = "आषाढी एकादशीच्या शुभेच्छा!",
        cardWishMarathi = "श्री विठ्ठल-रुक्मिणीची कृपा सदैव राहो",
        cardWishEnglish = "Ram Krishna Hari · Happy Ashadhi Ekadashi",
        gradientStart = Color.parseColor("#7C2D12"),
        gradientMid = Color.parseColor("#EA580C"),
        gradientEnd = Color.parseColor("#9A3412"),
        accentColor = Color.parseColor("#FEF08A")
    )

    private val guruPurnima = FestivalWish(
        id = "guru_purnima",
        title = "🙏 गुरुपौर्णिमेच्या हार्दिक शुभेच्छा!",
        subtitle = "आयुष्याला योग्य दिशा देणाऱ्या सर्व गुरूंना विनम्र अभिवादन! Happy Guru Purnima!",
        cardBadge = "🙏 श्री गुरुदेव दत्त 🙏",
        cardHeadline = "गुरुपौर्णिमेच्या शुभेच्छा!",
        cardWishMarathi = "सर्व गुरूंच्या चरणी साष्टांग नमस्कार",
        cardWishEnglish = "Happy Guru Purnima · Gratitude & Wisdom",
        gradientStart = Color.parseColor("#7C2D12"),
        gradientMid = Color.parseColor("#D97706"),
        gradientEnd = Color.parseColor("#92400E"),
        accentColor = Color.parseColor("#FEF9C3")
    )

    private val nagPanchami = FestivalWish(
        id = "nag_panchami",
        title = "🌿 नागपंचमीच्या हार्दिक शुभेच्छा!",
        subtitle = "तुम्हाला व तुमच्या परिवाराला नागपंचमीच्या मंगलमय शुभेच्छा! निसर्ग व संस्कृतीचा आदर करूया.",
        cardBadge = "🌿 शुभ नागपंचमी 🌿",
        cardHeadline = "नागपंचमीच्या हार्दिक शुभेच्छा!",
        cardWishMarathi = "सुख, आरोग्य आणि समृद्धी लाभो",
        cardWishEnglish = "Happy Nag Panchami · Blessings & Harmony",
        gradientStart = Color.parseColor("#14532D"),
        gradientMid = Color.parseColor("#15803D"),
        gradientEnd = Color.parseColor("#0F766E"),
        accentColor = Color.parseColor("#FEF08A")
    )

    private val rakshaBandhan = FestivalWish(
        id = "raksha_bandhan",
        title = "🧵 रक्षाबंधनाच्या प्रेमळ शुभेच्छा! Happy Raksha Bandhan",
        subtitle = "बहीण-भावाच्या अतूट प्रेमाचे हे पवित्र बंधन सदैव असेच बहरत राहो! खास रक्षाबंधन स्टेटस सेव्ह करा.",
        cardBadge = "🧵 HAPPY RAKSHA BANDHAN 🧵",
        cardHeadline = "रक्षाबंधनाच्या प्रेमळ शुभेच्छा!",
        cardWishMarathi = "बहीण-भावाच्या अतुट प्रेमाचा गोड सण",
        cardWishEnglish = "Celebrating the eternal bond of love & care!",
        gradientStart = Color.parseColor("#831843"),
        gradientMid = Color.parseColor("#BE185D"),
        gradientEnd = Color.parseColor("#EA580C"),
        accentColor = Color.parseColor("#FDE68A")
    )

    private val janmashtami = FestivalWish(
        id = "janmashtami",
        title = "🦚 श्रीकृष्ण जन्माष्टमी व गोपाळकाल्याच्या शुभेच्छा!",
        subtitle = "गोविंदा आला रे आला! श्रीकृष्णाच्या कृपेने तुमचे जीवन आनंदाने भरून जावो! Happy Janmashtami!",
        cardBadge = "🦚 जय श्रीकृष्ण 🦚",
        cardHeadline = "जन्माष्टमीच्या हार्दिक शुभेच्छा!",
        cardWishMarathi = "गोविंदा रे गोपाळा! सुख व आनंदाचा वर्षाव होवो",
        cardWishEnglish = "Happy Krishna Janmashtami & Dahi Handi!",
        gradientStart = Color.parseColor("#1E3A8A"),
        gradientMid = Color.parseColor("#1D4ED8"),
        gradientEnd = Color.parseColor("#0F766E"),
        accentColor = Color.parseColor("#FDE047")
    )

    private val ganeshChaturthi = FestivalWish(
        id = "ganesh_chaturthi",
        title = "🌺 गणेश चतुर्थीच्या हार्दिक शुभेच्छा! गणपती बाप्पा मोरया!",
        subtitle = "विघ्नहर्ता श्री गणेशाच्या आगमनाने तुमच्या जीवनातील सर्व संकटे दूर होवोत आणि सुख-समृद्धी लाभो!",
        cardBadge = "🌺 गणपती बाप्पा मोरया 🌺",
        cardHeadline = "गणेशोत्सवाच्या हार्दिक शुभेच्छा!",
        cardWishMarathi = "मंगलमूर्ती मोरया! सुख, समृद्धी व ऐश्वर्य लाभो",
        cardWishEnglish = "Happy Ganesh Chaturthi · May Bappa Bless You!",
        gradientStart = Color.parseColor("#991B1B"),
        gradientMid = Color.parseColor("#EA580C"),
        gradientEnd = Color.parseColor("#D97706"),
        accentColor = Color.parseColor("#FEF08A")
    )

    private val navratri = FestivalWish(
        id = "navratri",
        title = "🔱 नवरात्रोत्सवाच्या हार्दिक शुभेच्छा! जय माता दी!",
        subtitle = "आई जगदंबेचा आशीर्वाद तुमच्या परिवारावर सदैव राहो! नवरात्रीच्या नऊ रंगांचे सुंदर स्टेटस सेव्ह करा.",
        cardBadge = "🔱 जय अंबा माता 🔱",
        cardHeadline = "नवरात्रीच्या मंगलमय शुभेच्छा!",
        cardWishMarathi = "आई जगदंबेची कृपा सदैव तुमच्या सोबत राहो",
        cardWishEnglish = "Happy Navratri · Strength, Devotion & Joy!",
        gradientStart = Color.parseColor("#881337"),
        gradientMid = Color.parseColor("#DC2626"),
        gradientEnd = Color.parseColor("#EA580C"),
        accentColor = Color.parseColor("#FDE047")
    )

    private val dussehra = FestivalWish(
        id = "dussehra",
        title = "🏹 दसऱ्याच्या सोनेरी शुभेच्छा! सोनं घ्या, सोन्यासारखं राहा!",
        subtitle = "विजयादशमीच्या हार्दिक शुभेच्छा! तुमच्या प्रत्येक कार्यात तुम्हाला भरघोस यश आणि समृद्धी लाभो!",
        cardBadge = "🌿 शुभ विजयादशमी 🏹",
        cardHeadline = "दसऱ्याच्या सोनेरी शुभेच्छा!",
        cardWishMarathi = "सोनं घ्या, सोन्यासारखं राहा! शुभ दसरा!",
        cardWishEnglish = "Happy Dussehra · Victory of Good & Prosperity",
        gradientStart = Color.parseColor("#78350F"),
        gradientMid = Color.parseColor("#D97706"),
        gradientEnd = Color.parseColor("#EA580C"),
        accentColor = Color.parseColor("#FEF9C3")
    )

    private val dhanteras = FestivalWish(
        id = "dhanteras",
        title = "🪙 धनत्रयोदशीच्या हार्दिक शुभेच्छा! Happy Dhanteras",
        subtitle = "धन्वंतरी व माता लक्ष्मीच्या कृपेने तुमच्या घरात आरोग्य, धन आणि समृद्धीचा अखंड वास राहो!",
        cardBadge = "🪙 शुभ धनत्रयोदशी 🪔",
        cardHeadline = "धनत्रयोदशीच्या शुभेच्छा!",
        cardWishMarathi = "आरोग्य, धन आणि सौभाग्याचा वर्षाव होवो",
        cardWishEnglish = "Happy Dhanteras · Wealth, Health & Glow!",
        gradientStart = Color.parseColor("#7C2D12"),
        gradientMid = Color.parseColor("#B45309"),
        gradientEnd = Color.parseColor("#D97706"),
        accentColor = Color.parseColor("#FEF08A")
    )

    private val diwali = FestivalWish(
        id = "diwali",
        title = "🪔 शुभ दिवाळी! दीपावलीच्या मंगलमय शुभेच्छा ✨",
        subtitle = "लक्ष्मीपूजन व दीपावलीच्या लाख लाख शुभेच्छा! पणत्यांच्या प्रकाशाने तुमचे आयुष्य उजळून निघो!",
        cardBadge = "🪔 शुभ दीपावली ✨",
        cardHeadline = "दिवाळीच्या हार्दिक शुभेच्छा!",
        cardWishMarathi = "सुख, समृद्धी आणि आनंदाचा प्रकाश सदैव राहो",
        cardWishEnglish = "Happy Diwali · Festival of Lights & Prosperity!",
        gradientStart = Color.parseColor("#581C87"),
        gradientMid = Color.parseColor("#C2410C"),
        gradientEnd = Color.parseColor("#D97706"),
        accentColor = Color.parseColor("#FEF08A")
    )

    private val bhauBeej = FestivalWish(
        id = "bhau_beej",
        title = "🪔 दिवाळी पाडवा व भाऊबीजेच्या हार्दिक शुभेच्छा!",
        subtitle = "नात्यांतील गोडवा आणि प्रेम असेच आयुष्यभर टिकून राहो! पाडवा व भाऊबीजेच्या मनःपूर्वक शुभेच्छा!",
        cardBadge = "🪔 पाडवा व भाऊबीज 💛",
        cardHeadline = "पाडवा व भाऊबीजेच्या शुभेच्छा!",
        cardWishMarathi = "स्नेह, प्रेम आणि आनंदाने घर बहरून जावो",
        cardWishEnglish = "Happy Diwali Padwa & Bhau Beej!",
        gradientStart = Color.parseColor("#7C2D12"),
        gradientMid = Color.parseColor("#EA580C"),
        gradientEnd = Color.parseColor("#BE185D"),
        accentColor = Color.parseColor("#FEF08A")
    )

    private val tulsiVivah = FestivalWish(
        id = "tulsi_vivah",
        title = "🌿 तुळशी विवाहाच्या हार्दिक शुभेच्छा!",
        subtitle = "तुळशी मातेच्या आशीर्वादाने तुमच्या परिवारात सुख, शांती आणि मंगलमय वातावरण सदैव नांदो!",
        cardBadge = "🌿 शुभ तुळशी विवाह 🌿",
        cardHeadline = "तुळशी विवाहाच्या शुभेच्छा!",
        cardWishMarathi = "सुख, शांती आणि मांगल्याचा आशीर्वाद लाभो",
        cardWishEnglish = "Happy Tulsi Vivah · Auspicious Blessings",
        gradientStart = Color.parseColor("#14532D"),
        gradientMid = Color.parseColor("#047857"),
        gradientEnd = Color.parseColor("#B45309"),
        accentColor = Color.parseColor("#FEF08A")
    )

    // Exact Panchang / Lunar festival dates for 2025, 2026, 2027, 2028
    private val lunarFestivals: Map<String, FestivalWish> = mapOf(
        // 2025
        "2025-02-26" to mahashivratri,
        "2025-03-14" to holi,
        "2025-03-30" to gudhiPadwa,
        "2025-03-31" to eidUlFitr,
        "2025-04-06" to ramNavami,
        "2025-04-30" to akshayaTritiya,
        "2025-06-07" to eidUlAdha,
        "2025-07-06" to ashadhiEkadashi,
        "2025-07-10" to guruPurnima,
        "2025-07-29" to nagPanchami,
        "2025-08-09" to rakshaBandhan,
        "2025-08-16" to janmashtami,
        "2025-08-27" to ganeshChaturthi,
        "2025-09-22" to navratri,
        "2025-10-02" to dussehra,
        "2025-10-18" to dhanteras,
        "2025-10-20" to diwali,
        "2025-10-22" to bhauBeej,
        "2025-11-02" to tulsiVivah,
        // 2026
        "2026-02-15" to mahashivratri,
        "2026-03-04" to holi,
        "2026-03-19" to gudhiPadwa,
        "2026-03-20" to eidUlFitr,
        "2026-03-26" to ramNavami,
        "2026-04-19" to akshayaTritiya,
        "2026-05-27" to eidUlAdha,
        "2026-07-25" to ashadhiEkadashi,
        "2026-07-29" to guruPurnima,
        "2026-08-17" to nagPanchami,
        "2026-08-28" to rakshaBandhan,
        "2026-09-04" to janmashtami,
        "2026-09-14" to ganeshChaturthi,
        "2026-10-11" to navratri,
        "2026-10-20" to dussehra,
        "2026-11-06" to dhanteras,
        "2026-11-08" to diwali,
        "2026-11-10" to bhauBeej,
        "2026-11-21" to tulsiVivah,
        // 2027
        "2027-03-06" to mahashivratri,
        "2027-03-22" to holi,
        "2027-03-10" to eidUlFitr,
        "2027-04-07" to gudhiPadwa,
        "2027-04-15" to ramNavami,
        "2027-05-09" to akshayaTritiya,
        "2027-05-17" to eidUlAdha,
        "2027-07-14" to ashadhiEkadashi,
        "2027-07-18" to guruPurnima,
        "2027-08-06" to nagPanchami,
        "2027-08-17" to rakshaBandhan,
        "2027-08-25" to janmashtami,
        "2027-09-04" to ganeshChaturthi,
        "2027-09-30" to navratri,
        "2027-10-09" to dussehra,
        "2027-10-26" to dhanteras,
        "2027-10-28" to diwali,
        "2027-10-30" to bhauBeej,
        "2027-11-10" to tulsiVivah,
        // 2028
        "2028-02-23" to mahashivratri,
        "2028-02-27" to eidUlFitr,
        "2028-03-11" to holi,
        "2028-03-27" to gudhiPadwa,
        "2028-04-03" to ramNavami,
        "2028-04-27" to akshayaTritiya,
        "2028-05-05" to eidUlAdha,
        "2028-07-03" to ashadhiEkadashi,
        "2028-07-06" to guruPurnima,
        "2028-07-26" to nagPanchami,
        "2028-08-05" to rakshaBandhan,
        "2028-08-13" to janmashtami,
        "2028-08-23" to ganeshChaturthi,
        "2028-09-19" to navratri,
        "2028-09-28" to dussehra,
        "2028-10-15" to dhanteras,
        "2028-10-17" to diwali,
        "2028-10-19" to bhauBeej,
        "2028-10-30" to tulsiVivah
    )

    fun getTodayDateKey(cal: Calendar = Calendar.getInstance()): String {
        val y = cal.get(Calendar.YEAR)
        val m = cal.get(Calendar.MONTH) + 1
        val d = cal.get(Calendar.DAY_OF_MONTH)
        return String.format(Locale.US, "%04d-%02d-%02d", y, m, d)
    }

    fun getFestivalForDate(cal: Calendar = Calendar.getInstance()): FestivalWish? {
        val fullKey = getTodayDateKey(cal)
        lunarFestivals[fullKey]?.let { return it }
        val mdKey = fullKey.substring(5) // MM-DD
        return fixedFestivals[mdKey]
    }

    /**
     * Returns today's festival if today is one, or the next upcoming festival within 365 days
     * (used for clean previewing in Notification Settings).
     */
    fun getTodayOrNextFestival(baseCal: Calendar = Calendar.getInstance()): FestivalWish {
        val cursor = baseCal.clone() as Calendar
        for (i in 0 until 366) {
            getFestivalForDate(cursor)?.let { return it }
            cursor.add(Calendar.DAY_OF_YEAR, 1)
        }
        return diwali
    }

    /**
     * Renders a vibrant 960x480 festive greeting card Bitmap directly on-device for
     * Android BigPictureStyle notifications (zero network calls, instant & crisp).
     */
    fun renderFestivalCardBitmap(festival: FestivalWish): Bitmap? {
        return try {
            val width = 960
            val height = 480
            val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bitmap)

            // 1. Rich diagonal 3-stop festive gradient background
            val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                shader = LinearGradient(
                    0f, 0f, width.toFloat(), height.toFloat(),
                    intArrayOf(festival.gradientStart, festival.gradientMid, festival.gradientEnd),
                    floatArrayOf(0f, 0.52f, 1f),
                    Shader.TileMode.CLAMP
                )
            }
            canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), bgPaint)

            // 2. Soft golden radial glow behind center text
            val glowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                shader = RadialGradient(
                    width * 0.5f, height * 0.44f, height * 0.72f,
                    Color.argb(95, Color.red(festival.accentColor), Color.green(festival.accentColor), Color.blue(festival.accentColor)),
                    Color.TRANSPARENT,
                    Shader.TileMode.CLAMP
                )
            }
            canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), glowPaint)

            // 3. Subtle decorative mandala rings in top-left and bottom-right corners
            val mandalaPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE
                strokeWidth = 2.5f
                color = Color.argb(46, 255, 245, 200)
            }
            drawMandalaCorner(canvas, 0f, 0f, 145f, mandalaPaint)
            drawMandalaCorner(canvas, width.toFloat(), height.toFloat(), 155f, mandalaPaint)

            // 4. Ornamental double gold frame
            val outerBorder = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE
                strokeWidth = 3.5f
                color = Color.argb(175, Color.red(festival.accentColor), Color.green(festival.accentColor), Color.blue(festival.accentColor))
            }
            val innerBorder = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE
                strokeWidth = 1.5f
                color = Color.argb(110, 255, 255, 255)
            }
            canvas.drawRoundRect(RectF(22f, 22f, width - 22f, height - 22f), 28f, 28f, outerBorder)
            canvas.drawRoundRect(RectF(32f, 32f, width - 32f, height - 32f), 22f, 22f, innerBorder)

            // 5. Floating festive sparkle stars
            val starPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.FILL
                color = Color.argb(200, 255, 248, 210)
            }
            val sparkles = arrayOf(
                floatArrayOf(110f, 115f, 12f),
                floatArrayOf(850f, 110f, 13f),
                floatArrayOf(145f, 365f, 9f),
                floatArrayOf(820f, 355f, 11f),
                floatArrayOf(225f, 82f, 7f),
                floatArrayOf(735f, 82f, 7f)
            )
            for (sp in sparkles) {
                drawSparkle(canvas, sp[0], sp[1], sp[2], starPaint)
            }

            // 6. Top festive badge pill
            val badgeTextPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = festival.accentColor
                textSize = 24f
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                textAlign = Paint.Align.CENTER
                letterSpacing = 0.06f
            }
            val badgeW = (badgeTextPaint.measureText(festival.cardBadge) + 54f).coerceAtMost(width - 120f)
            val badgeRect = RectF(
                width * 0.5f - badgeW * 0.5f,
                58f,
                width * 0.5f + badgeW * 0.5f,
                104f
            )
            val badgeBg = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.argb(85, 0, 0, 0)
            }
            canvas.drawRoundRect(badgeRect, 24f, 24f, badgeBg)
            canvas.drawRoundRect(badgeRect, 24f, 24f, innerBorder)
            canvas.drawText(festival.cardBadge, width * 0.5f, 89f, badgeTextPaint)

            // 7. Bold centered Marathi/Festive Headline (auto-fit width)
            val headlinePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.WHITE
                textSize = 52f
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                textAlign = Paint.Align.CENTER
                setShadowLayer(12f, 0f, 4f, Color.argb(140, 0, 0, 0))
            }
            while (headlinePaint.measureText(festival.cardHeadline) > width - 120f && headlinePaint.textSize > 30f) {
                headlinePaint.textSize -= 2f
            }
            canvas.drawText(festival.cardHeadline, width * 0.5f, 206f, headlinePaint)

            // 8. Golden ornamental divider line
            val divPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                strokeWidth = 2.5f
                shader = LinearGradient(
                    width * 0.25f, 238f, width * 0.75f, 238f,
                    intArrayOf(Color.TRANSPARENT, festival.accentColor, Color.TRANSPARENT),
                    null,
                    Shader.TileMode.CLAMP
                )
            }
            canvas.drawLine(width * 0.25f, 238f, width * 0.75f, 238f, divPaint)

            // 9. Marathi warm blessing line
            val marathiPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = festival.accentColor
                textSize = 29f
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                textAlign = Paint.Align.CENTER
                setShadowLayer(6f, 0f, 2f, Color.argb(120, 0, 0, 0))
            }
            while (marathiPaint.measureText(festival.cardWishMarathi) > width - 120f && marathiPaint.textSize > 20f) {
                marathiPaint.textSize -= 1.5f
            }
            canvas.drawText(festival.cardWishMarathi, width * 0.5f, 294f, marathiPaint)

            // 10. English warm wish line
            val engPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.argb(235, 255, 255, 255)
                textSize = 24f
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
                textAlign = Paint.Align.CENTER
            }
            while (engPaint.measureText(festival.cardWishEnglish) > width - 120f && engPaint.textSize > 17f) {
                engPaint.textSize -= 1f
            }
            canvas.drawText(festival.cardWishEnglish, width * 0.5f, 344f, engPaint)

            // 11. Subtle bottom signature: Status Saver · Bharat Tools
            val footerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.argb(215, 255, 248, 235)
                textSize = 20f
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                textAlign = Paint.Align.CENTER
            }
            val footerText = "Status Saver  •  Powered By Bharat Tools"
            val fW = footerPaint.measureText(footerText) + 46f
            val fRect = RectF(width * 0.5f - fW * 0.5f, 386f, width * 0.5f + fW * 0.5f, 424f)
            canvas.drawRoundRect(fRect, 19f, 19f, badgeBg)
            canvas.drawText(footerText, width * 0.5f, 412f, footerPaint)

            bitmap
        } catch (_: Throwable) {
            null
        }
    }

    private fun drawMandalaCorner(canvas: Canvas, cx: Float, cy: Float, maxR: Float, paint: Paint) {
        canvas.drawCircle(cx, cy, maxR, paint)
        canvas.drawCircle(cx, cy, maxR * 0.72f, paint)
        canvas.drawCircle(cx, cy, maxR * 0.44f, paint)
        for (deg in 0 until 360 step 30) {
            val rad = Math.toRadians(deg.toDouble())
            val x1 = cx + (maxR * 0.44f * cos(rad)).toFloat()
            val y1 = cy + (maxR * 0.44f * sin(rad)).toFloat()
            val x2 = cx + (maxR * cos(rad)).toFloat()
            val y2 = cy + (maxR * sin(rad)).toFloat()
            canvas.drawLine(x1, y1, x2, y2, paint)
        }
    }

    private fun drawSparkle(canvas: Canvas, cx: Float, cy: Float, r: Float, paint: Paint) {
        val inner = r * 0.25f
        val path = android.graphics.Path().apply {
            moveTo(cx, cy - r)
            lineTo(cx + inner, cy - inner)
            lineTo(cx + r, cy)
            lineTo(cx + inner, cy + inner)
            lineTo(cx, cy + r)
            lineTo(cx - inner, cy + inner)
            lineTo(cx - r, cy)
            lineTo(cx - inner, cy - inner)
            close()
        }
        canvas.drawPath(path, paint)
    }
}
