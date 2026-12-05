export function normalizeBDPhoneTo11Digit(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[\s\-()]/g, '');
  if (!cleaned) return '';

  let digits = cleaned.startsWith('+') ? cleaned.slice(1) : cleaned;
  digits = digits.replace(/\D/g, '');
  if (!digits) return '';

  if (digits.startsWith('8801') && digits.length === 13) {
    digits = digits.slice(2);
  } else if (digits.startsWith('1') && digits.length === 10) {
    digits = `0${digits}`;
  }
  return digits;
}

export function isValidBD11DigitMobile(raw: string): boolean {
  const normalized = normalizeBDPhoneTo11Digit(raw);
  return /^01[3-9]\d{8}$/.test(normalized);
}

const OUTSIDE_DHAKA_DISTRICT_MATCHERS: Array<{ label: string; tokens: string[] }> = [
  { label: 'Chattogram', tokens: ['chattogram', 'chittagong', 'চট্টগ্রাম'] },
  { label: 'Sylhet', tokens: ['sylhet', 'সিলেট'] },
  { label: 'Khulna', tokens: ['khulna', 'খুলনা'] },
  { label: 'Rajshahi', tokens: ['rajshahi', 'রাজশাহী'] },
  { label: 'Barishal', tokens: ['barishal', 'barisal', 'বরিশাল'] },
  { label: 'Rangpur', tokens: ['rangpur', 'রংপুর'] },
  { label: 'Mymensingh', tokens: ['mymensingh', 'ময়মনসিংহ', 'ময়মনসিংহ'] },
  { label: 'Gazipur', tokens: ['gazipur', 'গাজীপুর'] },
  { label: 'Narayanganj', tokens: ['narayanganj', 'নারায়ণগঞ্জ', 'নারায়ণগঞ্জ'] },
  { label: 'Cumilla', tokens: ['cumilla', 'comilla', 'কুমিল্লা'] },
  { label: 'Bogura', tokens: ['bogura', 'bogra', 'বগুড়া', 'বগুড়া'] },
  { label: "Cox's Bazar", tokens: ["cox's bazar", 'coxs bazar', 'coxsbazar', 'কক্সবাজার'] },
  { label: 'Jessore', tokens: ['jessore', 'jashore', 'যশোর'] },
  { label: 'Narsingdi', tokens: ['narsingdi', 'নরসিংদী'] },
  { label: 'Tangail', tokens: ['tangail', 'টাঙ্গাইল'] },
  { label: 'Feni', tokens: ['feni', 'ফেনী'] },
  { label: 'Noakhali', tokens: ['noakhali', 'নোয়াখালী', 'নোয়াখালী'] },
  { label: 'Brahmanbaria', tokens: ['brahmanbaria', 'ব্রাহ্মণবাড়িয়া'] },
  { label: 'Dinajpur', tokens: ['dinajpur', 'দিনাজপুর'] },
  { label: 'Pabna', tokens: ['pabna', 'পাবনা'] },
  { label: 'Kushtia', tokens: ['kushtia', 'কুষ্টিয়া', 'কুষ্টিয়া'] },
  { label: 'Faridpur', tokens: ['faridpur', 'ফরিদপুর'] },
  { label: 'Jamalpur', tokens: ['jamalpur', 'জামালপুর'] },
  { label: 'Kishoreganj', tokens: ['kishoreganj', 'কিশোরগঞ্জ'] },
  { label: 'Sirajganj', tokens: ['sirajganj', 'সিরাজগঞ্জ'] },
  { label: 'Natore', tokens: ['natore', 'নাটোর'] },
  { label: 'Naogaon', tokens: ['naogaon', 'নওগাঁ'] },
  { label: 'Satkhira', tokens: ['satkhira', 'সাতক্ষীরা'] },
  { label: 'Bhola', tokens: ['bhola', 'ভোলা'] },
  { label: 'Patuakhali', tokens: ['patuakhali', 'পটুয়াখালী'] },
  { label: 'Habiganj', tokens: ['habiganj', 'হবিগঞ্জ'] },
  { label: 'Moulvibazar', tokens: ['moulvibazar', 'মৌলভীবাজার'] },
  { label: 'Sunamganj', tokens: ['sunamganj', 'সুনামগঞ্জ'] },
  { label: 'Manikganj', tokens: ['manikganj', 'মানিকগঞ্জ'] },
  { label: 'Munshiganj', tokens: ['munshiganj', 'মুন্সীগঞ্জ'] },
  { label: 'Chandpur', tokens: ['chandpur', 'চাঁদপুর'] },
  { label: 'Lakshmipur', tokens: ['lakshmipur', 'লক্ষ্মীপুর'] },
  { label: 'Madaripur', tokens: ['madaripur', 'মাদারীপুর'] },
  { label: 'Gopalganj', tokens: ['gopalganj', 'গোপালগঞ্জ'] },
  { label: 'Rajbari', tokens: ['rajbari', 'রাজবাড়ী'] },
  { label: 'Shariatpur', tokens: ['shariatpur', 'শরীয়তপুর'] },
  { label: 'Bagerhat', tokens: ['bagerhat', 'বাগেরহাট'] },
  { label: 'Chuadanga', tokens: ['chuadanga', 'চুয়াডাঙ্গা'] },
  { label: 'Jhenaidah', tokens: ['jhenaidah', 'ঝিনাইদহ'] },
  { label: 'Magura', tokens: ['magura', 'মাগুরা'] },
  { label: 'Meherpur', tokens: ['meherpur', 'মেহেরপুর'] },
  { label: 'Narail', tokens: ['narail', 'নড়াইল'] },
  { label: 'Chapainawabganj', tokens: ['chapainawabganj', 'চাঁপাইনবাবগঞ্জ'] },
  { label: 'Joypurhat', tokens: ['joypurhat', 'জয়পুরহাট'] },
  { label: 'Gaibandha', tokens: ['gaibandha', 'গাইবান্ধা'] },
  { label: 'Kurigram', tokens: ['kurigram', 'কুড়িগ্রাম'] },
  { label: 'Lalmonirhat', tokens: ['lalmonirhat', 'লালমনিরহাট'] },
  { label: 'Nilphamari', tokens: ['nilphamari', 'নীলফামারী'] },
  { label: 'Panchagarh', tokens: ['panchagarh', 'পঞ্চগড়'] },
  { label: 'Thakurgaon', tokens: ['thakurgaon', 'ঠাকুরগাঁও'] },
  { label: 'Netrokona', tokens: ['netrokona', 'নেত্রকোণা'] },
  { label: 'Sherpur', tokens: ['sherpur', 'শেরপুর'] },
  { label: 'Bandarban', tokens: ['bandarban', 'বান্দরবান'] },
  { label: 'Khagrachari', tokens: ['khagrachari', 'খাগড়াছড়ি'] },
  { label: 'Rangamati', tokens: ['rangamati', 'রাঙ্গামাটি'] },
  { label: 'Barguna', tokens: ['barguna', 'বরগুনা'] },
  { label: 'Jhalokati', tokens: ['jhalokati', 'ঝালকাঠি'] },
  { label: 'Pirojpur', tokens: ['pirojpur', 'পিরোজপুর'] }
];

const INSIDE_DHAKA_KEYWORDS = [
  'dhaka',
  'ঢাকা',
  'mirpur',
  'মিরপুর',
  'uttara',
  'উত্তরা',
  'dhanmondi',
  'ধানমন্ডি',
  'banani',
  'বনানী',
  'gulshan',
  'গুলশান',
  'banasree',
  'বনশ্রী',
  'rampura',
  'রামপুরা',
  'mohammadpur',
  'মোহাম্মদপুর',
  'motijheel',
  'মতিঝিল',
  'badda',
  'বাড্ডা',
  'khilgaon',
  'খিলগাঁও',
  'bashundhara',
  'বসুন্ধরা',
  'farmgate',
  'ফার্মগেট',
  'tejgaon',
  'তেজগাঁও',
  'jatrabari',
  'যাত্রাবাড়ী',
  'wari',
  'ওয়ারী',
  'mugda',
  'মুগদা',
  'shyamoli',
  'শ্যামলী',
  'malibagh',
  'মালিবাগ',
  'moghbazar',
  'মগবাজার',
  'paltan',
  'পল্টন',
  'baridhara',
  'বারিধারা',
  'aftabnagar',
  'আফতাবনগর',
  'nikunja',
  'নিকুঞ্জ',
  'khilkhet',
  'খিলক্ষেত',
  'lalmatia',
  'লালমাটিয়া',
  'kalabagan',
  'কলাবাগান',
  'adabor',
  'আদাবর',
  'cantonment',
  'ক্যান্টনমেন্ট'
];

function containsToken(haystackLower: string, token: string): boolean {
  if (/^[a-z0-9'\s]+$/i.test(token)) {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    return regex.test(haystackLower);
  }
  return haystackLower.includes(token);
}

export function findOutsideDhakaDistrictInText(text: string): string | null {
  const lower = String(text || '').toLowerCase();
  if (!lower.trim()) return null;
  for (const entry of OUTSIDE_DHAKA_DISTRICT_MATCHERS) {
    if (entry.tokens.some((tok) => containsToken(lower, tok))) {
      return entry.label;
    }
  }
  return null;
}

export function hasInsideDhakaIndicator(text: string): boolean {
  const lower = String(text || '').toLowerCase();
  if (!lower.trim()) return false;
  return INSIDE_DHAKA_KEYWORDS.some((tok) => containsToken(lower, tok));
}

export function detectDistrictAndZone(params: {
  district?: string;
  city?: string;
  division?: string;
  address?: string;
}): {
  inferredDistrict: string | null;
  inferredZone: 'Inside Dhaka' | 'Outside Dhaka' | null;
} {
  const explicitDistrict = String(params.district || '').trim();
  const explicitCity = String(params.city || '').trim();
  const explicitDivision = String(params.division || '').trim();
  const address = String(params.address || '').trim();

  // 1. Check explicit non-Dhaka district or city
  for (const field of [explicitDistrict, explicitCity]) {
    if (!field) continue;
    const lower = field.toLowerCase();
    if (lower === 'other') continue;
    const matchedOutside = findOutsideDhakaDistrictInText(field);
    if (matchedOutside) {
      return { inferredDistrict: matchedOutside, inferredZone: 'Outside Dhaka' };
    }
    if (lower !== 'dhaka' && lower !== 'ঢাকা' && lower !== 'dhaka city') {
      // Any other non-Dhaka district string provided explicitly
      return { inferredDistrict: field, inferredZone: 'Outside Dhaka' };
    }
  }

  // 2. Check address text
  if (address) {
    const outsideFromAddr = findOutsideDhakaDistrictInText(address);
    const hasDhakaFromAddr = hasInsideDhakaIndicator(address);

    if (outsideFromAddr && !hasDhakaFromAddr) {
      return { inferredDistrict: outsideFromAddr, inferredZone: 'Outside Dhaka' };
    }
    if (hasDhakaFromAddr && !outsideFromAddr) {
      return { inferredDistrict: 'Dhaka', inferredZone: 'Inside Dhaka' };
    }
  }

  // 3. Explicit Dhaka district/city or Dhaka division without outside district
  if (
    explicitDistrict.toLowerCase() === 'dhaka' ||
    explicitDistrict === 'ঢাকা' ||
    explicitCity.toLowerCase() === 'dhaka'
  ) {
    return { inferredDistrict: 'Dhaka', inferredZone: 'Inside Dhaka' };
  }

  if (explicitDivision && explicitDivision.toLowerCase() !== 'dhaka') {
    return {
      inferredDistrict: explicitDistrict || explicitDivision,
      inferredZone: 'Outside Dhaka'
    };
  }

  return { inferredDistrict: null, inferredZone: null };
}

export function validateDeliveryZoneConsistency(params: {
  cityDivision: string;
  district?: string;
  address?: string;
}): {
  valid: boolean;
  resolvedDistrict: string;
  error?: string;
} {
  const zone =
    params.cityDivision === 'Outside Dhaka'
      ? 'Outside Dhaka'
      : params.cityDivision === 'Dhaka Suburbs'
      ? 'Dhaka Suburbs'
      : 'Inside Dhaka';
  const rawDistrict = String(params.district || '').trim();
  const rawAddress = String(params.address || '').trim();

  const outsideFromDistrict =
    rawDistrict &&
    rawDistrict.toLowerCase() !== 'dhaka' &&
    rawDistrict !== 'ঢাকা' &&
    rawDistrict.toLowerCase() !== 'other'
      ? findOutsideDhakaDistrictInText(rawDistrict) || rawDistrict
      : null;

  const outsideFromAddress = findOutsideDhakaDistrictInText(rawAddress);
  const insideFromAddress = hasInsideDhakaIndicator(rawAddress);

  if (zone === 'Inside Dhaka') {
    if (outsideFromDistrict) {
      return {
        valid: false,
        resolvedDistrict: outsideFromDistrict,
        error: `Selected "Inside Dhaka" delivery does not match district "${outsideFromDistrict}". Please select "Outside Dhaka City".`
      };
    }
    if (outsideFromAddress && !insideFromAddress) {
      return {
        valid: false,
        resolvedDistrict: outsideFromAddress,
        error: `Your delivery address appears to be in ${outsideFromAddress}. Please select "Outside Dhaka City" delivery.`
      };
    }
    return { valid: true, resolvedDistrict: 'Dhaka' };
  }

  if (zone === 'Dhaka Suburbs') {
    return {
      valid: true,
      resolvedDistrict: outsideFromDistrict || outsideFromAddress || rawDistrict || 'Dhaka Suburbs'
    };
  }

  // Outside Dhaka is valid for any regional district or outer Dhaka areas
  return {
    valid: true,
    resolvedDistrict: outsideFromDistrict || outsideFromAddress || rawDistrict || 'Outside Dhaka'
  };
}
