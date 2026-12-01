import type { FooterSocialIconType, FooterSocialLink } from '../types.ts';

export interface SocialPlatformOption {
  icon: FooterSocialIconType;
  label: string;
  placeholder: string;
  defaultUrl: string;
}

export const SUPPORTED_SOCIAL_PLATFORMS: SocialPlatformOption[] = [
  {
    icon: 'facebook',
    label: 'Facebook',
    placeholder: 'https://www.facebook.com/banglaxpress',
    defaultUrl: 'https://www.facebook.com/banglaxpress'
  },
  {
    icon: 'youtube',
    label: 'YouTube',
    placeholder: 'https://www.youtube.com/@banglaxpress',
    defaultUrl: 'https://www.youtube.com/@banglaxpress'
  },
  {
    icon: 'instagram',
    label: 'Instagram',
    placeholder: 'https://www.instagram.com/banglaxpress',
    defaultUrl: 'https://www.instagram.com/banglaxpress'
  },
  {
    icon: 'tiktok',
    label: 'TikTok',
    placeholder: 'https://www.tiktok.com/@banglaxpress',
    defaultUrl: 'https://www.tiktok.com/@banglaxpress'
  },
  {
    icon: 'linkedin',
    label: 'LinkedIn',
    placeholder: 'https://www.linkedin.com/company/banglaxpress',
    defaultUrl: 'https://www.linkedin.com/company/banglaxpress'
  },
  {
    icon: 'pinterest',
    label: 'Pinterest',
    placeholder: 'https://www.pinterest.com/banglaxpress',
    defaultUrl: 'https://www.pinterest.com/banglaxpress'
  },
  {
    icon: 'x',
    label: 'X (Twitter)',
    placeholder: 'https://x.com/banglaxpress',
    defaultUrl: 'https://x.com/banglaxpress'
  },
  {
    icon: 'whatsapp',
    label: 'WhatsApp',
    placeholder: 'https://wa.me/8801938812599',
    defaultUrl: 'https://wa.me/8801938812599'
  },
  {
    icon: 'telegram',
    label: 'Telegram',
    placeholder: 'https://t.me/banglaxpress',
    defaultUrl: 'https://t.me/banglaxpress'
  },
  {
    icon: 'globe',
    label: 'Website / Custom',
    placeholder: 'https://example.com',
    defaultUrl: 'https://banglaxpress.store'
  }
];

const VALID_ICON_SET = new Set<FooterSocialIconType>(
  SUPPORTED_SOCIAL_PLATFORMS.map((p) => p.icon)
);

export function isValidSocialIcon(value: unknown): value is FooterSocialIconType {
  return typeof value === 'string' && VALID_ICON_SET.has(value as FooterSocialIconType);
}

export function inferSocialIconFromPlatform(platformName: string): FooterSocialIconType {
  const lower = String(platformName || '').trim().toLowerCase();
  if (lower.includes('facebook') || lower === 'fb') return 'facebook';
  if (lower.includes('youtube') || lower === 'yt') return 'youtube';
  if (lower.includes('instagram') || lower === 'ig' || lower.includes('insta')) return 'instagram';
  if (lower.includes('tiktok')) return 'tiktok';
  if (lower.includes('linkedin')) return 'linkedin';
  if (lower.includes('pinterest')) return 'pinterest';
  if (lower === 'x' || lower.includes('twitter')) return 'x';
  if (lower.includes('whatsapp')) return 'whatsapp';
  if (lower.includes('telegram')) return 'telegram';
  return 'globe';
}

export function isValidSocialUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = (parsed.hostname || '').trim().toLowerCase();
    if (!host) return false;
    if (host !== 'localhost' && !host.includes('.')) return false;
    return true;
  } catch {
    return false;
  }
}

export function validateSocialUrl(
  raw: unknown
): { valid: boolean; normalized: string; error?: string } {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return {
      valid: false,
      normalized: '',
      error: 'URL cannot be empty. Enter a valid link starting with https:// or http://'
    };
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'URL must start with https:// or http://'
    };
  }
  if (!isValidSocialUrl(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Invalid URL format. Please enter a valid website URL.'
    };
  }
  return { valid: true, normalized: trimmed };
}

export function normalizeUrlKey(url: string): string {
  return String(url || '')
    .trim()
    .replace(/\/+$/, '')
    .toLowerCase();
}

export function normalizePlatformKey(platform: string): string {
  return String(platform || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function buildDefaultFooterSocialLinks(support?: {
  facebookUrl?: string;
  youtubeUrl?: string;
  instagramUrl?: string;
}): FooterSocialLink[] {
  const fbUrl = isValidSocialUrl(support?.facebookUrl)
    ? String(support?.facebookUrl).trim()
    : 'https://www.facebook.com/banglaxpress';
  const ytUrl = isValidSocialUrl(support?.youtubeUrl)
    ? String(support?.youtubeUrl).trim()
    : 'https://www.youtube.com/@banglaxpress';
  const igUrl = isValidSocialUrl(support?.instagramUrl)
    ? String(support?.instagramUrl).trim()
    : 'https://www.instagram.com/banglaxpress';

  return [
    {
      id: 'social-facebook',
      platform: 'Facebook',
      url: fbUrl,
      icon: 'facebook',
      enabled: true,
      order: 0
    },
    {
      id: 'social-youtube',
      platform: 'YouTube',
      url: ytUrl,
      icon: 'youtube',
      enabled: true,
      order: 1
    },
    {
      id: 'social-instagram',
      platform: 'Instagram',
      url: igUrl,
      icon: 'instagram',
      enabled: true,
      order: 2
    }
  ];
}

export function normalizeAndValidateSocialLinks(
  rawLinks: unknown
): { valid: boolean; links: FooterSocialLink[]; errors: string[] } {
  if (!Array.isArray(rawLinks)) {
    return {
      valid: false,
      links: [],
      errors: ['Social links must be a list.']
    };
  }

  const errors: string[] = [];
  const seenIds = new Set<string>();
  const seenPlatforms = new Set<string>();
  const seenUrls = new Set<string>();
  const cleaned: FooterSocialLink[] = [];

  const sortedRaw = [...rawLinks].sort((a, b) => {
    const oa = typeof (a as FooterSocialLink)?.order === 'number' ? (a as FooterSocialLink).order : 0;
    const ob = typeof (b as FooterSocialLink)?.order === 'number' ? (b as FooterSocialLink).order : 0;
    return oa - ob;
  });

  sortedRaw.forEach((rawItem, idx) => {
    if (!rawItem || typeof rawItem !== 'object') {
      errors.push(`Social entry #${idx + 1} is invalid.`);
      return;
    }

    const item = rawItem as Partial<FooterSocialLink>;
    const platform = String(item.platform || '').trim();
    if (!platform) {
      errors.push(`Social entry #${idx + 1} is missing a platform name.`);
      return;
    }
    if (platform.length > 60) {
      errors.push(`Platform name "${platform.slice(0, 20)}..." is too long (max 60 characters).`);
      return;
    }

    const platformKey = normalizePlatformKey(platform);
    if (seenPlatforms.has(platformKey)) {
      errors.push(`Duplicate platform "${platform}" is not allowed.`);
      return;
    }
    seenPlatforms.add(platformKey);

    const urlCheck = validateSocialUrl(item.url);
    if (!urlCheck.valid) {
      errors.push(`${platform}: ${urlCheck.error}`);
      return;
    }

    const urlKey = normalizeUrlKey(urlCheck.normalized);
    if (seenUrls.has(urlKey)) {
      errors.push(`Duplicate URL detected for "${platform}". Each social link must have a unique URL.`);
      return;
    }
    seenUrls.add(urlKey);

    const icon: FooterSocialIconType = isValidSocialIcon(item.icon)
      ? item.icon
      : inferSocialIconFromPlatform(platform);

    let id = String(item.id || '').trim();
    if (!id || seenIds.has(id)) {
      const slugBase = platformKey.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'social';
      id = `social-${slugBase}-${cleaned.length + 1}`;
      while (seenIds.has(id)) {
        id = `social-${slugBase}-${cleaned.length + 1}-${Date.now().toString(36)}`;
      }
    }
    seenIds.add(id);

    cleaned.push({
      id,
      platform,
      url: urlCheck.normalized,
      icon,
      enabled: item.enabled !== false,
      order: cleaned.length
    });
  });

  return {
    valid: errors.length === 0,
    links: cleaned,
    errors
  };
}

export function getVisibleFooterSocialLinks(
  links?: FooterSocialLink[]
): FooterSocialLink[] {
  if (!Array.isArray(links)) return [];
  return [...links]
    .filter((item) => item && item.enabled === true && isValidSocialUrl(item.url))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}
