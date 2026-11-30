window.APP_CONFIG = {
  SUPABASE_URL: "https://bwbbchtyrjuapmgffwnb.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_QN5a5daGNsZSsj8jG7kUTA_RA3osyNZ",

  /* Контакти підтримки для сторінки входу (порожні поля не показуються) */
  SUPPORT: { EMAIL: "", PHONE: "", HOURS: "" },

  LANGUAGES: ["uk", "en"],
  DEFAULT_LANGUAGE: "uk",

  SECTORS: [
    { code: "INFRA", uk: "Інфраструктура", en: "Infrastructure" },
    { code: "ENERGY", uk: "Енергетика", en: "Energy" },
    { code: "LOGISTICS", uk: "Логістика та транспорт", en: "Logistics & Transport" },
    { code: "PORTS", uk: "Портова інфраструктура", en: "Port Infrastructure" },
    { code: "DIGITAL", uk: "Цифровізація та зв'язок", en: "Digitalization & Communications" },
    { code: "SECURITY", uk: "Безпека та захист", en: "Security & Protection" },
    { code: "HUMANITARIAN", uk: "Гуманітарна допомога", en: "Humanitarian Aid" },
    { code: "OTHER", uk: "Інше", en: "Other" }
  ],

  RULES: {
    HIDE_TOTAL_COST_FOR_ENTERPRISE: true,
    REQUIRE_ADMIN_APPROVAL: false,
    SUBMITTED_TO_EMPTY_BY_DEFAULT: true
  },

  EXPORT: {
    CSV_BOM: true,
    DEFAULT_ONLY_SELECTED: true
  },

  CHARTS: {
    AVAILABLE_TYPES: ["bar", "line", "area", "pie", "doughnut"],
    DEFAULT_TYPE: "bar"
  }
};
