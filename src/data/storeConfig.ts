import type { Category, Coupon } from '../types.ts';

export const STORE_SETTINGS = {
  name: 'BanglaXpress',
  tagline: 'Your Trusted Express E-Commerce in Bangladesh',
  phone: '+8801938812599',
  whatsapp: '+8801938812599',
  email: 'support@banglaxpress.store',
  address: 'Banasree Project, East Rampura, Dhaka-1219, Bangladesh',
  deliveryInsideDhaka: 60,
  deliveryDhakaSuburbs: 100,
  deliveryOutsideDhaka: 120,
  freeDeliveryThreshold: 3000,
  estimatedDeliveryDhaka: '24 - 48 Hours',
  estimatedDeliveryNationwide: '48 - 72 Hours',
  bkashNumber: '01700-123456 (Merchant)',
  nagadNumber: '01800-654321 (Merchant)',
  rocketNumber: '01900-987654 (Merchant)'
};

export const CATEGORIES: Category[] = [
  {
    id: 'cat-smartwatches',
    name: 'Smart Watches',
    banglaName: 'স্মার্টওয়াচ ও ব্যান্ড',
    slug: 'smart-watches',
    iconName: 'Watch',
    image: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&auto=format&fit=crop&q=80',
    itemCount: 24,
    subcategories: ['Ultra Series', 'Calling Watches', 'Fitness Bands', 'Straps & Screen Protectors']
  },
  {
    id: 'cat-audio',
    name: 'Earbuds & Audio',
    banglaName: 'টিডব্লিউএস ও ব্লুটুথ হেডফোন',
    slug: 'earbuds-audio',
    iconName: 'Headphones',
    image: 'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?w=600&auto=format&fit=crop&q=80',
    itemCount: 38,
    subcategories: ['TWS Earbuds', 'Neckbands', 'Over-Ear Headphones', 'Bluetooth Speakers']
  },
  {
    id: 'cat-power',
    name: 'Power & Charging',
    banglaName: 'চার্জার ও পাওয়ার ব্যাংক',
    slug: 'power-charging',
    iconName: 'Zap',
    image: 'https://images.unsplash.com/photo-1583863788434-e58a36330cf0?w=600&auto=format&fit=crop&q=80',
    itemCount: 32,
    subcategories: ['Fast Chargers', 'Power Banks', 'Braided Cables', 'Wireless Chargers']
  },
  {
    id: 'cat-gadgets',
    name: 'Computer & Gaming',
    banglaName: 'কম্পিউটার ও গেমিং গ্যাজেট',
    slug: 'computer-gaming',
    iconName: 'Laptop',
    image: 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=600&auto=format&fit=crop&q=80',
    itemCount: 29,
    subcategories: ['Keyboards & Mice', 'Gaming Headsets', 'Laptop Stands', 'USB Hubs']
  },
  {
    id: 'cat-home',
    name: 'Home & Kitchen',
    banglaName: 'হোম ও কিচেন এপ্লায়েন্স',
    slug: 'home-kitchen',
    iconName: 'Home',
    image: 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?w=600&auto=format&fit=crop&q=80',
    itemCount: 45,
    subcategories: ['Air Fryers', 'Electric Kettles', 'Smart Lamps', 'Mini Fans']
  },
  {
    id: 'cat-caps',
    name: "Men's Caps & Fashion",
    banglaName: 'মেন্স ক্যাপ ও লাইফস্টাইল',
    slug: 'mens-caps-fashion',
    iconName: 'Shirt',
    image: 'https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=600&auto=format&fit=crop&q=80',
    itemCount: 19,
    subcategories: ['Baseball Caps', 'Snapbacks', 'Trucker Caps', 'Wallets & Belts']
  },
  {
    id: 'cat-personal-care',
    name: 'Health & Grooming',
    banglaName: 'গ্রুমিং ও পার্সোনাল কেয়ার',
    slug: 'health-grooming',
    iconName: 'Sparkles',
    image: 'https://images.unsplash.com/photo-1621607512214-68297480165e?w=600&auto=format&fit=crop&q=80',
    itemCount: 21,
    subcategories: ['Electric Trimmers', 'Hair Dryers', 'Massagers', 'Dental Care']
  },
  {
    id: 'cat-mobile-acc',
    name: 'Mobile Accessories',
    banglaName: 'মোবাইল ও ক্যামেরা এক্সেসরিজ',
    slug: 'mobile-accessories',
    iconName: 'Smartphone',
    image: 'https://images.unsplash.com/photo-1584438784894-089d6a62b8fa?w=600&auto=format&fit=crop&q=80',
    itemCount: 52,
    subcategories: ['Phone Holders', 'Lavalier Microphones', 'Tripods', 'Lens Protectors']
  }
];

export const VALID_COUPONS: Coupon[] = [
  {
    code: 'BANGLA10',
    title: '10% off for Smart Gadgets and Accessories',
    discountType: 'percentage',
    amount: 10,
    minSpend: 1000,
    description: '10% instant discount on orders above ৳1,000',
    expiryDate: '2026-12-31',
    status: 'active',
    usageCount: 89
  },
  {
    code: 'EXPRESS50',
    title: '৳50 flat discount for first order',
    discountType: 'fixed',
    amount: 50,
    minSpend: 800,
    description: 'Flat ৳50 discount on your order',
    expiryDate: '2026-12-31',
    status: 'active',
    usageCount: 142
  },
  {
    code: 'EID20',
    title: '20% off Mega Festival Voucher',
    discountType: 'percentage',
    amount: 20,
    minSpend: 1500,
    description: '20% special discount on orders above ৳1,500',
    expiryDate: '2026-06-30',
    status: 'active',
    usageCount: 57
  },
  {
    code: 'FREESHIP',
    title: '৳60 delivery subsidy on orders above ৳2,000',
    discountType: 'fixed',
    amount: 60,
    minSpend: 2000,
    description: '৳60 off on delivery fee for orders above ৳2,000',
    expiryDate: '2026-06-30',
    status: 'active',
    usageCount: 64
  }
];
