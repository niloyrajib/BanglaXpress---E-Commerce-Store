export interface CjParsedInput {
  valid: boolean;
  kind?: 'url' | 'pid' | 'sku';
  value?: string;
  extractedId?: string;
  error?: string;
}

const UUID_REGEX = /([0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12})/i;
const NUMERIC_PID_REGEX = /(\d{12,25})/;

function looksLikeUrl(raw: string): boolean {
  const lower = raw.toLowerCase();
  return (
    lower.includes('://') ||
    lower.startsWith('www.') ||
    lower.includes('.com') ||
    lower.includes('.net') ||
    lower.includes('.html') ||
    lower.includes('/') ||
    lower.includes('?')
  );
}

export function isCjDomainHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return (
    host === 'cjdropshipping.com' ||
    host.endsWith('.cjdropshipping.com') ||
    host === 'cjdropship.com' ||
    host.endsWith('.cjdropship.com')
  );
}

export function parseAndValidateCjInput(rawInput: string): CjParsedInput {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      error: 'Please enter a CJ Dropshipping product URL, Product ID (PID), or CJ SKU.'
    };
  }

  if (/^(?:javascript|data|vbscript|file):/i.test(trimmed)) {
    return {
      valid: false,
      error: 'Unsupported URL scheme. Paste a valid https://cjdropshipping.com product link, PID, or SKU.'
    };
  }

  if (looksLikeUrl(trimmed)) {
    const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    let parsed: URL;
    try {
      parsed = new URL(normalizedUrl);
    } catch {
      return {
        valid: false,
        error: 'Invalid URL format. Paste a complete cjdropshipping.com product URL, PID, or CJ SKU.'
      };
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        error: 'Only http:// or https:// CJ Dropshipping URLs are supported.'
      };
    }

    if (!isCjDomainHost(parsed.hostname)) {
      return {
        valid: false,
        error: `Unsupported URL domain "${parsed.hostname}". Please enter a cjdropshipping.com product link, CJ Product ID (PID), or CJ SKU.`
      };
    }

    const paramId =
      parsed.searchParams.get('pid') ||
      parsed.searchParams.get('productId') ||
      parsed.searchParams.get('id');
    if (paramId && /^[A-Za-z0-9_-]{4,64}$/.test(paramId.trim())) {
      return {
        valid: true,
        kind: 'url',
        value: parsed.toString(),
        extractedId: paramId.trim()
      };
    }

    const pathAndQuery = `${parsed.pathname}${parsed.search}`;
    const pTokenMatch = pathAndQuery.match(/(?:\/|-)p-([A-Za-z0-9_-]{4,64})(?:\.html|[/?#]|$)/i);
    if (pTokenMatch?.[1]) {
      return {
        valid: true,
        kind: 'url',
        value: parsed.toString(),
        extractedId: pTokenMatch[1]
      };
    }

    const directPathMatch = parsed.pathname.match(/\/product(?:-detail)?\/([A-Za-z0-9_-]{6,64})(?:\.html)?$/i);
    if (directPathMatch?.[1] && directPathMatch[1].toLowerCase() !== 'product-detail') {
      return {
        valid: true,
        kind: 'url',
        value: parsed.toString(),
        extractedId: directPathMatch[1]
      };
    }

    const uuidMatch = pathAndQuery.match(UUID_REGEX);
    if (uuidMatch?.[1]) {
      return {
        valid: true,
        kind: 'url',
        value: parsed.toString(),
        extractedId: uuidMatch[1]
      };
    }

    const numericMatch = pathAndQuery.match(NUMERIC_PID_REGEX);
    if (numericMatch?.[1]) {
      return {
        valid: true,
        kind: 'url',
        value: parsed.toString(),
        extractedId: numericMatch[1]
      };
    }

    return {
      valid: false,
      error: 'Could not extract a CJ Product ID (PID) from that CJ URL. Open the product detail page on cjdropshipping.com or paste its PID / SKU directly.'
    };
  }

  if (!/^[A-Za-z0-9_-]{4,64}$/.test(trimmed)) {
    return {
      valid: false,
      error: 'Invalid CJ Product ID or SKU format. Use letters, numbers, hyphens, or underscores without spaces.'
    };
  }

  const isUuid = UUID_REGEX.test(trimmed);
  const isSku = !isUuid && /^CJ/i.test(trimmed);
  return {
    valid: true,
    kind: isSku ? 'sku' : 'pid',
    value: trimmed,
    extractedId: trimmed
  };
}
