export interface SpamCheckResult {
  isSpam: boolean;
  reason: string | null;
  confidence: number;
}

const SPAM_KEYWORDS = [
  "казино", "casino", "ставки", "букмекер", "слот", "рулетка",
  "заработок без вложений", "пассивный доход", "заработок от",
  "криптовалюта бесплатно", "бесплатные токены", "airdrop",
  "млм", "mlm", "пирамида", "сетевой маркетинг",
  "быстрый заработок", "лёгкие деньги", "легкие деньги",
  "работа на дому без опыта от 100", "доход от 500$ в день",
  "финансовая свобода за", "схема заработка",
  "написать в лс", "написать в личку", "пишите в лс",
  "💰💰💰", "🔥🔥🔥🔥🔥",
  "onlyfans", "вебкам", "webcam", "эскорт", "escort",
  "dating", "знакомства для взрослых",
  "накрутка", "боты подписчики", "раскрутка аккаунта",
  "взлом", "hack", "ddos", "пробив",
  // Fake task-based earning schemes
  "выполнение заданий", "выполнять задания", "задания онлайн за деньги",
  "ищем людей для выполнения", "задания в онлайн школу",
  "работа на авито", "публикация объявлений на авито",
  "набираем людей для публикации",
  "заработок на блогах без лица", "заработок на блогах без",
  "рассылка программа для рассылок",
  "обучение с нуля и сопровождение 24/7", "обучение с нуля поддержка 24/7",
];

const SPAM_URL_PATTERNS = [
  /bit\.ly/i, /tinyurl\.com/i, /goo\.gl/i,
  /t\.cn/i, /clck\.ru/i,
  /1xbet/i, /fonbet/i, /melbet/i, /pin-up/i, /mostbet/i,
  /binomo/i, /olymptrade/i, /quotex/i,
];

const EXCESSIVE_CAPS_THRESHOLD = 0.6;
const EXCESSIVE_EMOJI_THRESHOLD = 0.15;
const MIN_TEXT_LENGTH = 30;
const MAX_URL_COUNT = 5;

export function checkSpam(text: string): SpamCheckResult {
  if (!text || text.trim().length < MIN_TEXT_LENGTH) {
    return { isSpam: true, reason: "Слишком короткий текст", confidence: 0.9 };
  }

  const lowerText = text.toLowerCase();

  for (const keyword of SPAM_KEYWORDS) {
    if (lowerText.includes(keyword.toLowerCase())) {
      return { isSpam: true, reason: `Спам-ключевое слово: "${keyword}"`, confidence: 0.95 };
    }
  }

  const urlMatches = text.match(/https?:\/\/[^\s]+/g) || [];
  if (urlMatches.length > MAX_URL_COUNT) {
    return { isSpam: true, reason: `Слишком много ссылок: ${urlMatches.length}`, confidence: 0.85 };
  }

  for (const url of urlMatches) {
    for (const pattern of SPAM_URL_PATTERNS) {
      if (pattern.test(url)) {
        return { isSpam: true, reason: `Подозрительная ссылка: ${url}`, confidence: 0.9 };
      }
    }
  }

  const letters = text.replace(/[^a-zA-Zа-яА-ЯёЁ]/g, "");
  if (letters.length > 20) {
    const upperCount = letters.replace(/[^A-ZА-ЯЁ]/g, "").length;
    const capsRatio = upperCount / letters.length;
    if (capsRatio > EXCESSIVE_CAPS_THRESHOLD) {
      return { isSpam: true, reason: `Слишком много заглавных букв: ${Math.round(capsRatio * 100)}%`, confidence: 0.7 };
    }
  }

  const emojis = Array.from(text).filter(ch => {
    const cp = ch.codePointAt(0) || 0;
    return (cp >= 0x1F600 && cp <= 0x1F64F) ||
           (cp >= 0x1F300 && cp <= 0x1F5FF) ||
           (cp >= 0x1F680 && cp <= 0x1F6FF) ||
           (cp >= 0x1F1E0 && cp <= 0x1F1FF) ||
           (cp >= 0x2600 && cp <= 0x26FF) ||
           (cp >= 0x2700 && cp <= 0x27BF);
  });
  const emojiRatio = emojis.length / text.length;
  if (emojiRatio > EXCESSIVE_EMOJI_THRESHOLD && emojis.length > 10) {
    return { isSpam: true, reason: `Слишком много эмодзи: ${emojis.length}`, confidence: 0.7 };
  }

  const repeatedChars = /(.)\1{6,}/;
  if (repeatedChars.test(text)) {
    return { isSpam: true, reason: "Повторяющиеся символы", confidence: 0.8 };
  }

  const phonePattern = /(\+?\d[\d\s\-()]{8,}\d)/g;
  const phones = text.match(phonePattern) || [];
  if (phones.length > 3) {
    return { isSpam: true, reason: `Слишком много номеров телефонов: ${phones.length}`, confidence: 0.75 };
  }

  return { isSpam: false, reason: null, confidence: 0 };
}

// Strong resume/CV regex patterns — match typical first-person job-seeking language
const RESUME_REGEX_PATTERNS: RegExp[] = [
  // First-person experience statements
  /\bмой\s+(?:опыт|стек|навык|профиль|бэкграунд)\b/i,
  /\bмоя\s+(?:специальность|специализация|экспертиза|цель)\b/i,
  /\bмои\s+(?:навык|умени|компетенц|достижени)/i,
  /\bобо\s+мне\b/i,
  /\bо\s+себе\b/i,

  // Job-seeking phrases
  /\bищу\s+(?:работу|job|должность|позицию|команду|проект|удалёнку|удаленку|офер|оффер)\b/i,
  /\bв\s+(?:активном\s+)?поиске\s+(?:работы|должности|позиции|проекта|команды)\b/i,
  /\bрассматриваю\s+(?:предложения|вакансии|офферы|оферы|позиции|варианты)\b/i,
  /\bоткрыт[аы]?\s+(?:к\s+)?(?:предложениям|офферам|вакансиям|новым возможностям)\b/i,
  /\bготов[аы]?\s+(?:к\s+)?(?:работе|переезду|офферу|предложениям|рассмотреть)\b/i,
  /\bищу\s+(?:новые\s+)?(?:возможности|перспективы)\b/i,
  /\bнахожусь\s+(?:в\s+поиске|в\s+активном)\b/i,

  // Resume hashtags
  /#\s*(?:резюме|cv|resume|ищуработу|поискработы|opentowork|lookingforjob|seekingwork|нужнаработа)\b/i,
  /\bopen\s+to\s+work\b/i,
  /\bseeking\s+(?:a\s+)?(?:job|position|role|work|opportunity)\b/i,
  /\blooking\s+for\s+(?:a\s+)?(?:job|position|role|work|new opportunity)\b/i,

  // Resume structure patterns — typical personal CV headers
  /^(?:имя|name)[:\s]+\S/im,
  /^(?:возраст|age)[:\s]+\d/im,
  /^(?:локация|location|город|city)[:\s]+\S/im,
  /^(?:стек|stack|навыки|skills|технологии|technologies)[:\s]+\S/im,
  /^(?:ожидания|ожидаемая\s+зп|желаемая\s+зп|зарплатные\s+ожидания)[:\s]/im,
  /^(?:образование|education)[:\s]+\S/im,
  /^(?:опыт|experience)[:\s]+\d/im,

  // "Мне X лет / мне X лет опыта"
  /\bмне\s+\d+\s+(?:лет|год[а]?)\s+опыта\b/i,
  /\bопыт\s+(?:работы\s+)?\d+[\+\-–—]?\s*(?:лет|год[а]?)\b.*\bя\b/i,

  // Candidate announcing their profile/portfolio
  /\bмои?\s+(?:github|linkedin|портфолио|portfolio)\b/i,
  /\bмой\s+(?:telegram|telegramm|tg)[:\s]/i,
  /\bсо\s+мной\s+можно\s+(?:связаться|написать|поговорить)\b/i,
  /\bпишите\s+мне\b/i,
];

// Absolute resume keywords — any single hit is enough to reject
const RESUME_HARD_KEYWORDS = [
  "резюме",
  "curriculum vitae",
  "#cv", "#resume",
  "opentowork", "open to work",
];

// Soft resume keywords — require 2+ to reject
const RESUME_SOFT_KEYWORDS = [
  "ищу работу", "ищу должность", "ищу проект",
  "в поиске работы", "в поиске должности",
  "рассматриваю предложения", "рассматриваю вакансии",
  "открыт к предложениям", "открыта к предложениям",
  "готов к офферу", "готова к офферу",
  "ищу команду", "ищу удалёнку", "ищу удаленку",
  "мой опыт", "мои навыки", "мой стек", "мои умения",
  "обо мне", "о себе",
  "ищу возможность", "новые возможности",
  "looking for job", "seeking work", "seeking position",
  "ожидания по зп", "зарплатные ожидания", "желаемая зп",
];

export function isResumePost(text: string): boolean {
  const lowerText = text.toLowerCase();

  // Hard stop — one match is enough
  for (const kw of RESUME_HARD_KEYWORDS) {
    if (lowerText.includes(kw.toLowerCase())) return true;
  }

  // Regex patterns — one match is enough
  for (const re of RESUME_REGEX_PATTERNS) {
    if (re.test(text)) return true;
  }

  // Soft keywords — 2+ hits required
  let softHits = 0;
  for (const kw of RESUME_SOFT_KEYWORDS) {
    if (lowerText.includes(kw.toLowerCase())) {
      softHits++;
      if (softHits >= 2) return true;
    }
  }

  return false;
}

// Detects "offer services" posts — freelancers advertising themselves, not employers
function isServiceOfferPost(text: string): boolean {
  const firstLine = text.split("\n")[0].toLowerCase();
  // #помогу hashtag at or near the start is a strong signal
  if (/^#помогу\b|^#помогу\s|^#\S+\s+#помогу\b/i.test(firstLine)) return true;
  // Multiple #помогу-style markers
  const помогуCount = (text.match(/#помогу/gi) || []).length;
  if (помогуCount >= 1) return true;
  return false;
}

export function isVacancyPost(text: string): boolean {
  // Reject resumes first
  if (isResumePost(text)) return false;

  // Reject service offer posts (#помогу — freelancers advertising themselves)
  if (isServiceOfferPost(text)) return false;

  const lowerText = text.toLowerCase();

  // Vacancy indicators — need at least 2 matches
  const vacancyIndicators = [
    // Employer-seeking language
    "вакансия", "ищем", "требуется", "набираем", "открыта позиция", "приглашаем",
    "мы ищем", "в команду", "в нашу команду", "открытая вакансия",
    // Job level markers
    "junior", "middle", "senior", "lead", "developer", "разработчик",
    "менеджер", "дизайнер", "аналитик", "инженер", "специалист",
    // Compensation
    "з/п", "зарплата", "оклад", "₽", "руб", "usd", "eur",
    // Work conditions (employer framing)
    "требования", "обязанности", "ответственность",
    "что мы предлагаем", "мы предлагаем", "условия работы",
    "полная занятость", "частичная занятость", "удалённо", "удаленно",
    "remote", "full-time", "part-time", "офис", "гибрид",
    // Call-to-action (from employer)
    "откликнуться", "отправить резюме", "написать нам", "контакты",
    "hiring", "we are looking", "we are hiring", "job", "position", "vacancy",
  ];

  let matchCount = 0;
  for (const indicator of vacancyIndicators) {
    if (lowerText.includes(indicator)) matchCount++;
  }

  return matchCount >= 2;
}

export function extractVacancyData(text: string): {
  title: string;
  company: string;
  salary: string | null;
  location: string;
  isRemote: boolean;
  experience: string;
  employment: string;
  description: string;
  requirements: string;
  contactEmail: string | null;
  contactTelegram: string | null;
} {
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  const lowerText = text.toLowerCase();

  let title = "";
  for (const line of lines.slice(0, 5)) {
    const cleaned = line.replace(/[#*_~`]/g, "").trim();
    if (cleaned.length > 5 && cleaned.length < 120) {
      title = cleaned;
      break;
    }
  }
  if (!title && lines.length > 0) title = lines[0].slice(0, 100);

  let company = "Не указана";
  const companyPatterns = [
    /(?:компания|company)[:\s]+([^\n,]+)/i,
    /(?:в|at)\s+(?:компанию|company)\s+([^\n,]+)/i,
    /(?:🏢|🏫|🏭)\s*([^\n]+)/,
  ];
  for (const pat of companyPatterns) {
    const m = text.match(pat);
    if (m) { company = m[1].trim().slice(0, 100); break; }
  }

  let salary: string | null = null;
  const salaryPatterns = [
    /(?:з\/п|зарплата|зп|оклад|salary|от)[:\s]*(\d[\d\s]*[\d]?\s*[-–—]\s*\d[\d\s]*[\d]?\s*(?:₽|руб|rub|р\.|тыс|k|$|€|usd))/i,
    /(\d{2,3}\s*\d{3}\s*[-–—]\s*\d{2,3}\s*\d{3}\s*(?:₽|руб|р\.))/i,
    /(?:от\s+)(\d[\d\s,\.]*\s*(?:₽|руб|rub|р\.|тыс|k|$|€|usd)[^\n]*)/i,
  ];
  for (const pat of salaryPatterns) {
    const m = text.match(pat);
    if (m) { salary = m[1].trim().slice(0, 80); break; }
  }

  let isRemote = /удалённ|удален|remote|дистанцион/i.test(text);
  let location = "Не указан";
  const cities = ["Москва", "Санкт-Петербург", "Новосибирск", "Екатеринбург", "Казань", "Нижний Новгород", "Краснодар", "Самара", "Ростов", "Минск", "Киев"];
  for (const city of cities) {
    if (text.includes(city)) { location = city; break; }
  }
  if (isRemote && location === "Не указан") location = "Удалённо";

  let experience = "Не указан";
  const expPatterns = [
    /(?:опыт|experience)[:\s]*(?:от\s+)?(\d+[-–—]\d+\s*(?:лет|года|год|г\.))/i,
    /(?:опыт|experience)[:\s]*(?:от\s+)?(\d+\+?\s*(?:лет|года|год|г\.))/i,
    /(junior|middle|senior|lead|intern|стажёр)/i,
  ];
  for (const pat of expPatterns) {
    const m = text.match(pat);
    if (m) { experience = m[1].trim(); break; }
  }

  let employment = "Полная занятость";
  if (/part[- ]?time|частичн/i.test(text)) employment = "Частичная занятость";
  if (/проектн|freelance|фриланс/i.test(text)) employment = "Проектная работа";
  if (/стажир|стажёр|intern/i.test(text)) employment = "Стажировка";

  let requirements = "";
  const reqStart = lowerText.indexOf("требования");
  if (reqStart !== -1) {
    const chunk = text.slice(reqStart, reqStart + 500);
    const nextSection = chunk.slice(20).search(/\n\s*\n|(?:условия|обязанности|что мы предлагаем)/i);
    requirements = chunk.slice(0, nextSection > 0 ? nextSection + 20 : 500).trim();
  }
  if (!requirements) {
    requirements = lines.filter(l => l.startsWith("- ") || l.startsWith("• ") || l.startsWith("✅") || l.startsWith("✔")).join("\n");
  }
  if (!requirements) requirements = "Смотрите описание";

  const description = lines.slice(1, 15).join("\n").slice(0, 1000) || text.slice(0, 500);

  let contactEmail: string | null = null;
  const emailMatch = text.match(/[\w.\-+]+@[\w.\-]+\.\w{2,}/);
  if (emailMatch) contactEmail = emailMatch[0];

  let contactTelegram: string | null = null;
  // Extract Telegram contact — try multiple patterns, prefer explicit ones first
  // 1. t.me/username or telegram.me/username
  const tmeLinkMatch = text.match(/(?:t\.me|telegram\.me)\/([a-zA-Z]\w{2,})/i);
  // 2. @username (at least 3 chars)
  const atMatch = text.match(/@([a-zA-Z]\w{2,})/);

  if (tmeLinkMatch) {
    contactTelegram = `@${tmeLinkMatch[1]}`;
  } else if (atMatch) {
    contactTelegram = `@${atMatch[1]}`;
  }

  return {
    title, company, salary, location, isRemote, experience,
    employment, description, requirements, contactEmail, contactTelegram,
  };
}

export function detectCategory(text: string): string {
  const lowerText = text.toLowerCase();
  const categoryMap: [string, string[]][] = [
    ["it", ["developer", "разработчик", "программист", "devops", "backend", "frontend", "fullstack", "python", "javascript", "react", "node", "java", "golang", "swift", "kotlin", "flutter", "data scientist", "ml engineer", "qa", "тестировщик", "sre", "dba", "sysadmin", "системный администратор"]],
    ["design", ["дизайнер", "designer", "ux", "ui", "figma", "графический", "веб-дизайн", "motion", "3d", "иллюстратор"]],
    ["marketing", ["маркетолог", "marketing", "smm", "seo", "контент", "таргетолог", "performance", "growth", "email маркетинг", "копирайтер", "copywriter"]],
    ["sales", ["менеджер по продажам", "sales", "продажи", "account manager", "бизнес-развитие", "business development", "коммерческий"]],
    ["finance", ["финансовый", "бухгалтер", "аудитор", "finance", "accounting", "экономист", "инвестиции", "финансовый аналитик"]],
    ["hr", ["hr", "рекрутер", "recruiter", "кадров", "персонал", "talent", "people"]],
    ["management", ["product manager", "project manager", "руководитель", "менеджер проект", "тимлид", "team lead", "cto", "ceo", "директор"]],
    ["education", ["преподаватель", "учитель", "репетитор", "тренер", "курсы", "education", "обучение"]],
    ["medicine", ["врач", "медсестра", "фармацевт", "медицин", "клиника", "health"]],
  ];

  let bestCategory = "other";
  let bestScore = 0;
  for (const [cat, keywords] of categoryMap) {
    let score = 0;
    for (const kw of keywords) {
      if (lowerText.includes(kw)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = cat;
    }
  }

  return bestCategory;
}
