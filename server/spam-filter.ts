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

export function isVacancyPost(text: string): boolean {
  const lowerText = text.toLowerCase();

  // Resume/CV indicators — if detected, it's NOT a vacancy
  const resumeIndicators = [
    "резюме", "cv", "curriculum vitae",
    "ищу работу", "ищу должность", "в поиске работы", "в поиске должности",
    "мой опыт", "мой профиль", "обо мне", "о себе",
    "моя специальность", "мои навыки", "мое образование",
    "готов работать", "готова работать", "предлагаю услуги",
    "ищу возможность", "ищу работу",
    "откликаюсь на", "откликаюсь", "интересует вакансия",
  ];

  for (const indicator of resumeIndicators) {
    if (lowerText.includes(indicator)) {
      return false; // Это резюме, не вакансия
    }
  }

  // Vacancy indicators — must have at least 2 to be considered a vacancy
  const vacancyIndicators = [
    "вакансия", "ищем", "требуется", "набираем", "открыта позиция", "приглашаем",
    "junior", "middle", "senior", "lead", "developer", "разработчик",
    "менеджер", "дизайнер", "аналитик", "инженер", "специалист",
    "з/п", "зарплата", "оклад", "от ", "до ", "₽", "руб",
    "опыт работы", "требования", "обязанности", "условия", "ответственность",
    "полная занятость", "частичная занятость", "удалённо", "удаленно",
    "remote", "full-time", "part-time", "офис", "гибрид",
    "отклик", "откликнуться", "написать", "связаться", "контакт",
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
  const tgMatch = text.match(/@([a-zA-Z]\w{4,})/);
  if (tgMatch) contactTelegram = `@${tgMatch[1]}`;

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
