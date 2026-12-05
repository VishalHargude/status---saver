export type TextDirection = 'ltr' | 'rtl';

export interface LanguageMeta {
  code: string;
  nativeName: string;
  englishName: string;
  shortCode: string;
  dir: TextDirection;
  searchTerms: string;
}

export interface TranslationDict {
  // Tabs & Navigation
  tabImages: string;
  tabVideos: string;
  tabStickers: string;
  // Header & Menu
  installApp: string;
  moreOptions: string;
  menuWhatsAppFolder: string;
  menuShareApp: string;
  menuAboutUs: string;
  menuLanguage: string;
  menuExitApp: string;
  // Language Picker
  languageTitle: string;
  languageSearchPlaceholder: string;
  languageNoResults: string;
  languageSelected: string;
  // Pull-to-refresh & Status
  pullToRefresh: string;
  releaseToRefresh: string;
  loadingStatuses: string;
  offline: string;
  // Empty States
  emptyImagesTitle: string;
  emptyVideosTitle: string;
  emptyStickersTitle: string;
  emptyMediaSubtitle: string;
  emptyStickersSubtitle: string;
  // Permission Screen & Modal
  permissionTitle: string;
  permissionCardDesc: string;
  permissionModalDesc: string;
  privacyTitle: string;
  privacyCardDesc: string;
  privacyModalDesc: string;
  useThisFolderBtn: string;
  laterBtn: string;
  // Viewer & Actions
  savedInGallery: string;
  swipeHint: string;
  saveBtn: string;
  savedBtn: string;
  shareBtn: string;
  repostStatusBtn: string;
  closePreview: string;
  zoomIn: string;
  zoomOut: string;
  // Exit & Reopen Screens
  exitTitle: string;
  exitSubtitle: string;
  stayBtn: string;
  exitBtn: string;
  reopenSubtitle: string;
  reopenAppBtn: string;
  continueToApp: string;
  // About Us & Contact Branding Support
  aboutDescription: string;
  aboutFeature1: string;
  aboutFeature2: string;
  aboutFeature3: string;
  contactTitle: string;
  contactDescription: string;
  contactEmailBtn: string;
  copyEmailBtn: string;
  emailCopiedToast: string;
  closeAbout: string;
  // Share App Modal
  shareAppTitle: string;
  copyAppLink: string;
  shareAppMessage: string;
  // Toasts
  toastFolderConnected: string;
  toastTapUseFolder: string;
  toastStatusesUpdated: string;
  toastStatusesRefreshed: string;
  toastStatusesLoaded: string;
  toastFolderConnectedPull: string;
  toastNoStatusesFound: string;
  toastSavedPrefix: string;
  toastSaveFailed: string;
  toastShareOpened: string;
  toastSavedReadyShare: string;
  toastShareFailed: string;
  toastRepostInstruction: string;
  toastSavedReadyRepost: string;
  toastRepostFailed: string;
  toastLinkCopied: string;
}

export const SUPPORTED_LANGUAGES: LanguageMeta[] = [
  { code: 'en', nativeName: 'English', englishName: 'English', shortCode: 'EN', dir: 'ltr', searchTerms: 'english usa uk global international' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', shortCode: 'HI', dir: 'ltr', searchTerms: 'hindi india bharat devanagari' },
  { code: 'mr', nativeName: 'मराठी', englishName: 'Marathi', shortCode: 'MR', dir: 'ltr', searchTerms: 'marathi maharashtra india bharat' },
  { code: 'gu', nativeName: 'ગુજરાતી', englishName: 'Gujarati', shortCode: 'GU', dir: 'ltr', searchTerms: 'gujarati gujarat india' },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali', shortCode: 'BN', dir: 'ltr', searchTerms: 'bengali bangla bangladesh kolkata india' },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil', shortCode: 'TA', dir: 'ltr', searchTerms: 'tamil tamilnadu india srilanka singapore' },
  { code: 'te', nativeName: 'తెలుగు', englishName: 'Telugu', shortCode: 'TE', dir: 'ltr', searchTerms: 'telugu andhra telangana india' },
  { code: 'kn', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada', shortCode: 'KN', dir: 'ltr', searchTerms: 'kannada karnataka india' },
  { code: 'ml', nativeName: 'മലയാളം', englishName: 'Malayalam', shortCode: 'ML', dir: 'ltr', searchTerms: 'malayalam kerala india' },
  { code: 'pa', nativeName: 'ਪੰਜਾਬੀ', englishName: 'Punjabi', shortCode: 'PA', dir: 'ltr', searchTerms: 'punjabi punjab india gurmukhi' },
  { code: 'ur', nativeName: 'اردو', englishName: 'Urdu', shortCode: 'UR', dir: 'rtl', searchTerms: 'urdu pakistan india' },
  { code: 'or', nativeName: 'ଓଡ଼ିଆ', englishName: 'Odia', shortCode: 'OR', dir: 'ltr', searchTerms: 'odia oriya odisha india' },
  { code: 'as', nativeName: 'অসমীয়া', englishName: 'Assamese', shortCode: 'AS', dir: 'ltr', searchTerms: 'assamese assam india' },
  { code: 'ne', nativeName: 'नेपाली', englishName: 'Nepali', shortCode: 'NE', dir: 'ltr', searchTerms: 'nepali nepal' },
  { code: 'si', nativeName: 'සිංහල', englishName: 'Sinhala', shortCode: 'SI', dir: 'ltr', searchTerms: 'sinhala srilanka' },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', shortCode: 'ES', dir: 'ltr', searchTerms: 'spanish espanol spain mexico latin america' },
  { code: 'pt', nativeName: 'Português', englishName: 'Portuguese', shortCode: 'PT', dir: 'ltr', searchTerms: 'portuguese portugues brazil brasil portugal' },
  { code: 'ar', nativeName: 'العربية', englishName: 'Arabic', shortCode: 'AR', dir: 'rtl', searchTerms: 'arabic arabiya uae saudi egypt middle east' },
  { code: 'fr', nativeName: 'Français', englishName: 'French', shortCode: 'FR', dir: 'ltr', searchTerms: 'french francais france africa canada' },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German', shortCode: 'DE', dir: 'ltr', searchTerms: 'german deutsch germany austria switzerland' },
  { code: 'id', nativeName: 'Bahasa Indonesia', englishName: 'Indonesian', shortCode: 'ID', dir: 'ltr', searchTerms: 'indonesian bahasa indonesia' },
  { code: 'ms', nativeName: 'Bahasa Melayu', englishName: 'Malay', shortCode: 'MS', dir: 'ltr', searchTerms: 'malay melayu malaysia singapore brunei' },
  { code: 'ru', nativeName: 'Русский', englishName: 'Russian', shortCode: 'RU', dir: 'ltr', searchTerms: 'russian russkiy russia' },
  { code: 'tr', nativeName: 'Türkçe', englishName: 'Turkish', shortCode: 'TR', dir: 'ltr', searchTerms: 'turkish turkce turkey turkiye' },
  { code: 'it', nativeName: 'Italiano', englishName: 'Italian', shortCode: 'IT', dir: 'ltr', searchTerms: 'italian italiano italy' },
  { code: 'vi', nativeName: 'Tiếng Việt', englishName: 'Vietnamese', shortCode: 'VI', dir: 'ltr', searchTerms: 'vietnamese vietnam' },
  { code: 'th', nativeName: 'ไทย', englishName: 'Thai', shortCode: 'TH', dir: 'ltr', searchTerms: 'thai thailand' },
  { code: 'fil', nativeName: 'Filipino', englishName: 'Filipino / Tagalog', shortCode: 'TL', dir: 'ltr', searchTerms: 'filipino tagalog philippines' },
  { code: 'zh-CN', nativeName: '中文 (简体)', englishName: 'Chinese (Simplified)', shortCode: 'ZH', dir: 'ltr', searchTerms: 'chinese simplified mandarin china' },
  { code: 'zh-TW', nativeName: '中文 (繁體)', englishName: 'Chinese (Traditional)', shortCode: 'TW', dir: 'ltr', searchTerms: 'chinese traditional taiwan hong kong' },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', shortCode: 'JA', dir: 'ltr', searchTerms: 'japanese nihongo japan' },
  { code: 'ko', nativeName: '한국어', englishName: 'Korean', shortCode: 'KO', dir: 'ltr', searchTerms: 'korean hangul korea' },
  { code: 'pl', nativeName: 'Polski', englishName: 'Polish', shortCode: 'PL', dir: 'ltr', searchTerms: 'polish polski poland' },
  { code: 'nl', nativeName: 'Nederlands', englishName: 'Dutch', shortCode: 'NL', dir: 'ltr', searchTerms: 'dutch nederlands netherlands belgium' },
  { code: 'uk', nativeName: 'Українська', englishName: 'Ukrainian', shortCode: 'UK', dir: 'ltr', searchTerms: 'ukrainian ukraine' },
  { code: 'fa', nativeName: 'فارسی', englishName: 'Persian (Farsi)', shortCode: 'FA', dir: 'rtl', searchTerms: 'persian farsi iran afghanistan' },
  { code: 'sw', nativeName: 'Kiswahili', englishName: 'Swahili', shortCode: 'SW', dir: 'ltr', searchTerms: 'swahili kiswahili kenya tanzania africa' },
  { code: 'ha', nativeName: 'Hausa', englishName: 'Hausa', shortCode: 'HA', dir: 'ltr', searchTerms: 'hausa nigeria africa' },
  { code: 'ro', nativeName: 'Română', englishName: 'Romanian', shortCode: 'RO', dir: 'ltr', searchTerms: 'romanian romana romania' },
  { code: 'el', nativeName: 'Ελληνικά', englishName: 'Greek', shortCode: 'EL', dir: 'ltr', searchTerms: 'greek ellinika greece' },
  { code: 'cs', nativeName: 'Čeština', englishName: 'Czech', shortCode: 'CS', dir: 'ltr', searchTerms: 'czech cestina czechia' },
  { code: 'sv', nativeName: 'Svenska', englishName: 'Swedish', shortCode: 'SV', dir: 'ltr', searchTerms: 'swedish svenska sweden' },
  { code: 'hu', nativeName: 'Magyar', englishName: 'Hungarian', shortCode: 'HU', dir: 'ltr', searchTerms: 'hungarian magyar hungary' },
  { code: 'he', nativeName: 'עברית', englishName: 'Hebrew', shortCode: 'HE', dir: 'rtl', searchTerms: 'hebrew ivrit israel' },
  { code: 'my', nativeName: 'မြန်မာ', englishName: 'Burmese (Myanmar)', shortCode: 'MY', dir: 'ltr', searchTerms: 'burmese myanmar' },
];
