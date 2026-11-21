/**
 * Shopify-Standard Category Taxonomy & Auto-Generated Category Metafields
 * Supports automatic category detection from title and dynamic category metafield schemas.
 */

export interface MetafieldDefinition {
  key: string;
  label: string;
  placeholder?: string;
  type: 'text' | 'select' | 'tags' | 'textarea';
  options?: string[];
  suggestedValues?: string[];
  description?: string;
}

export interface CategoryTaxonomy {
  id: string;
  name: string; // e.g. "Herbs & Spices in Seasonings & Spices"
  shortName: string;
  fullPath: string;
  storeCategoryMatch: string; // matches BanglaXpress primary category
  keywords: string[];
  metafields: MetafieldDefinition[];
}

export interface OfficialCategoryEntry {
  id: string;
  name: string;
  banglaName: string;
  slug: string;
}

export const OFFICIAL_CATEGORIES: OfficialCategoryEntry[] = [
  { id: 'cat-smartwatches', name: 'Smart Watches', banglaName: 'স্মার্টওয়াচ ও ব্যান্ড', slug: 'smart-watches' },
  { id: 'cat-audio', name: 'Earbuds & Audio', banglaName: 'টিডব্লিউএস ও ব্লুটুথ হেডফোন', slug: 'earbuds-audio' },
  { id: 'cat-power', name: 'Power & Charging', banglaName: 'চার্জার ও পাওয়ার ব্যাংক', slug: 'power-charging' },
  { id: 'cat-gadgets', name: 'Computer & Gaming', banglaName: 'কম্পিউটার ও গেমিং গ্যাজেট', slug: 'computer-gaming' },
  { id: 'cat-home', name: 'Home & Kitchen', banglaName: 'হোম ও কিচেন এপ্লায়েন্স', slug: 'home-kitchen' },
  { id: 'cat-caps', name: "Men's Caps & Fashion", banglaName: 'মেন্স ক্যাপ ও লাইফস্টাইল', slug: 'mens-caps-fashion' },
  { id: 'cat-personal-care', name: 'Health & Grooming', banglaName: 'গ্রুমিং ও পার্সোনাল কেয়ার', slug: 'health-grooming' },
  { id: 'cat-mobile-acc', name: 'Mobile Accessories', banglaName: 'মোবাইল ও ক্যামেরা এক্সেসরিজ', slug: 'mobile-accessories' }
];

export const SHOPIFY_TAXONOMY_CATEGORIES: CategoryTaxonomy[] = [
  {
    id: 'herbs-spices',
    name: 'Herbs & Spices in Seasonings & Spices',
    shortName: 'Herbs & Spices',
    fullPath: 'Food, Beverages & Tobacco › Food Items › Seasonings & Spices › Herbs & Spices',
    storeCategoryMatch: 'Home & Kitchen',
    keywords: [
      'saffron',
      'kesar',
      'mongra',
      'lacha',
      'spices',
      'spice',
      'herb',
      'herbs',
      'seasoning',
      'seasonings',
      'turmeric',
      'haldi',
      'chili',
      'pepper',
      'cumin',
      'jeera',
      'coriander',
      'dhania',
      'cardamom',
      'elaichi',
      'cinnamon',
      'dalchini',
      'clove',
      'laung',
      'mustard',
      'fennel',
      'fenugreek',
      'curry powder',
      'garam masala',
      'oregano',
      'paprika',
      'rosemary',
      'thyme',
      'vanilla'
    ],
    // Exact metafields from Shopify screenshot (image_1de8e965.png)
    metafields: [
      {
        key: 'allergenInformation',
        label: 'Allergen information',
        placeholder: 'e.g. Gluten-Free, Nut-Free, Dairy-Free',
        type: 'tags',
        suggestedValues: ['Gluten-Free', 'Nut-Free', 'Dairy-Free', 'Soy-Free', 'Egg-Free', 'No Artificial Preservatives']
      },
      {
        key: 'dietaryPreferences',
        label: 'Dietary preferences',
        placeholder: 'e.g. Halal, Organic, Vegan, Vegetarian',
        type: 'tags',
        suggestedValues: ['Halal', '100% Organic', 'Vegan', 'Vegetarian', 'Non-GMO', 'Kosher']
      },
      {
        key: 'foodProductForm',
        label: 'Food product form',
        placeholder: 'e.g. Whole Stigmas, Ground, Powder, Flakes',
        type: 'select',
        options: ['Whole Stigmas', 'Ground Powder', 'Whole Seeds', 'Dried Flakes', 'Crushed', 'Liquid Extract']
      },
      {
        key: 'materialTreatment',
        label: 'Material treatment',
        placeholder: 'e.g. Natural Shade Dried, Sun-Dried',
        type: 'select',
        options: ['Natural Shade Dried', 'Sun-Dried', 'Cold Pressed', 'Raw Unprocessed', 'Roasted', 'Sterilized']
      },
      {
        key: 'plantMaterial',
        label: 'Plant material',
        placeholder: 'e.g. Crocus sativus (Pure Saffron Stigmas)',
        type: 'text',
        suggestedValues: ['Crocus sativus (Saffron)', 'Piper nigrum (Black Pepper)', 'Curcuma longa (Turmeric)', 'Elettaria cardamomum']
      },
      {
        key: 'storageRequirements',
        label: 'Storage requirements',
        placeholder: 'e.g. Store in a cool, dark and dry place in airtight container',
        type: 'text',
        suggestedValues: [
          'Store in a cool, dry and dark place in airtight container',
          'Keep away from direct sunlight and moisture',
          'Store at room temperature below 25°C',
          'Refrigerate after opening'
        ]
      }
    ]
  },
  {
    id: 'smart-watches',
    name: 'Smart Watches in Electronics',
    shortName: 'Smart Watches',
    fullPath: 'Electronics › Communications › Telephony › Mobile Phone Accessories › Smart Watches',
    storeCategoryMatch: 'Smart Watches',
    keywords: [
      'smartwatch',
      'smart watch',
      'smart band',
      'fitness band',
      'calling watch',
      't900',
      'ultra 2',
      'ultra 8',
      'ultra 9',
      'apple watch',
      'amoled watch',
      'bluetooth calling watch',
      'waterproof watch',
      'sport watch',
      'series 8',
      'series 9'
    ],
    metafields: [
      {
        key: 'screenSize',
        label: 'Screen size',
        placeholder: 'e.g. 2.09" HD, 1.99" AMOLED, 1.44"',
        type: 'text',
        suggestedValues: ['2.09" HD Infinite Display', '1.99" AMOLED', '1.85" IPS Full Touch', '1.43" AMOLED Round']
      },
      {
        key: 'batteryCapacity',
        label: 'Battery capacity',
        placeholder: 'e.g. 380 mAh (3-5 Days Standby)',
        type: 'text',
        suggestedValues: ['280 mAh', '320 mAh', '380 mAh', '450 mAh (Long Battery Life)']
      },
      {
        key: 'waterResistance',
        label: 'Water resistance rating',
        placeholder: 'e.g. IP67 Waterproof, IP68 Life Waterproof',
        type: 'select',
        options: ['IP67 Waterproof', 'IP68 Life Waterproof', '5 ATM Water Resistant', 'Sweat & Splash Resistant', 'Not Waterproof']
      },
      {
        key: 'compatibleOs',
        label: 'Compatible operating system',
        placeholder: 'e.g. Android 5.0+ and iOS 9.0+',
        type: 'select',
        options: ['Android & iOS (Universal)', 'Android 5.0+ & iOS 9.0+', 'Android Only', 'iOS Only']
      },
      {
        key: 'connectivity',
        label: 'Wireless connectivity',
        placeholder: 'e.g. Bluetooth 5.2 Calling, Wireless Magnetic Charging',
        type: 'tags',
        suggestedValues: ['Bluetooth Calling', 'Bluetooth 5.2', 'Wireless Charging', 'NFC Access', 'GPS Tracking']
      },
      {
        key: 'sensors',
        label: 'Health & fitness sensors',
        placeholder: 'e.g. Heart Rate, SpO2, Sleep Tracker',
        type: 'tags',
        suggestedValues: ['Heart Rate Monitor', 'Blood Oxygen (SpO2)', 'Sleep Tracker', 'Step Counter / Pedometer', 'Blood Pressure Monitor']
      },
      {
        key: 'caseMaterial',
        label: 'Case material',
        placeholder: 'e.g. Zinc Alloy, Titanium Finish',
        type: 'select',
        options: ['Zinc Alloy', 'Titanium Finish Alloy', 'Aluminum Alloy', 'Stainless Steel', 'Polycarbonate']
      },
      {
        key: 'bandMaterial',
        label: 'Band material',
        placeholder: 'e.g. Silicone Ocean Band, Alpine Loop',
        type: 'select',
        options: ['Silicone Ocean Band', 'Alpine Loop Fabric', 'Trail Loop Nylon', 'Milanese Stainless Steel', 'Genuine Leather']
      }
    ]
  },
  {
    id: 'headphones-earbuds',
    name: 'Headphones & Earbuds in Audio',
    shortName: 'Earbuds & Audio',
    fullPath: 'Electronics › Audio › Audio Components › Headphones & Headsets',
    storeCategoryMatch: 'Earbuds & Audio',
    keywords: [
      'earbuds',
      'earbud',
      'tws',
      'headphone',
      'headphones',
      'earphone',
      'earphones',
      'airpods',
      'neckband',
      'airpod',
      'bluetooth headset',
      'wireless earphone',
      'in-ear',
      'over-ear',
      'anc'
    ],
    metafields: [
      {
        key: 'audioFormFactor',
        label: 'Audio form factor',
        placeholder: 'e.g. In-Ear True Wireless (TWS), Neckband, Over-Ear',
        type: 'select',
        options: ['In-Ear True Wireless (TWS)', 'Wireless Neckband', 'Over-Ear Headphones', 'On-Ear Headset']
      },
      {
        key: 'bluetoothVersion',
        label: 'Wireless technology',
        placeholder: 'e.g. Bluetooth 5.3 + EDR Ultra Low Latency',
        type: 'select',
        options: ['Bluetooth 5.3 + EDR', 'Bluetooth 5.2', 'Bluetooth 5.1', 'Bluetooth 5.0']
      },
      {
        key: 'noiseCancellation',
        label: 'Noise cancellation',
        placeholder: 'e.g. ENC (Environmental Noise Cancellation)',
        type: 'select',
        options: ['ENC (Environmental Noise Cancellation)', 'Hybrid ANC (Active Noise Cancellation)', 'Passive Noise Isolation', 'Dual Mic ENC']
      },
      {
        key: 'batteryLife',
        label: 'Battery playback time',
        placeholder: 'e.g. 5-6 Hours (Up to 30 Hours with Case)',
        type: 'text',
        suggestedValues: ['5-6 Hours (30H with Case)', '4 Hours (20H with Case)', '8 Hours Playtime', '40 Hours Extended Battery']
      },
      {
        key: 'chargingInterface',
        label: 'Charging interface',
        placeholder: 'e.g. Type-C Fast Charging, Qi Wireless',
        type: 'select',
        options: ['Type-C Fast Charging', 'Type-C + Qi Wireless Charging', 'Micro-USB']
      },
      {
        key: 'waterResistance',
        label: 'Water resistance',
        placeholder: 'e.g. IPX4 Sweatproof, IPX5 Waterproof',
        type: 'select',
        options: ['IPX4 Sweatproof', 'IPX5 Waterproof', 'IPX7 Waterproof', 'Sweat & Splash Resistant']
      }
    ]
  },
  {
    id: 'laptop-stands',
    name: 'Laptop Stands in Computer Risers & Stands',
    shortName: 'Laptop Stands',
    fullPath: 'Electronics › Computers › Computer Accessories › Laptop Risers & Stands',
    storeCategoryMatch: 'Computer & Gaming',
    keywords: [
      'laptop stand',
      'notebook stand',
      'tablet stand',
      'aluminum stand',
      'riser',
      'ergonomic stand',
      'macbook stand',
      'desktop stand',
      'cooling stand',
      'foldable stand'
    ],
    metafields: [
      {
        key: 'material',
        label: 'Material',
        placeholder: 'e.g. Aviation Aluminum Alloy, Silicone Anti-Slip Pads',
        type: 'select',
        options: ['Aluminum Alloy', 'Aviation-grade Aluminum Alloy', 'Carbon Steel & Aluminum', 'ABS Plastic & Silicone']
      },
      {
        key: 'anglesSupported',
        label: 'Angles supported',
        placeholder: 'e.g. 6-Level Adjustable Height (15° - 45°)',
        type: 'text',
        suggestedValues: ['6-Level Adjustable (15° - 45°)', '8-Level Adjustable', '360° Rotatable Swivel Base', 'Dual-Axis Free Angle']
      },
      {
        key: 'compatibleDevice',
        label: 'Compatible device',
        placeholder: 'e.g. MacBook, Laptops (10" - 17.3"), iPads, Tablets',
        type: 'tags',
        suggestedValues: ['MacBook', 'Laptops (10" - 17.3")', 'iPads & Tablets', 'Graphic Drawing Tablets', 'Books & Documents']
      },
      {
        key: 'weightCapacity',
        label: 'Weight capacity',
        placeholder: 'e.g. Up to 10 KG Heavy Duty Support',
        type: 'text',
        suggestedValues: ['Up to 5 KG', 'Up to 10 KG (Heavy Duty)', 'Up to 15 KG', 'Up to 20 KG']
      },
      {
        key: 'features',
        label: 'Key features',
        placeholder: 'e.g. Foldable, Portable, Heat Dissipation Vents',
        type: 'tags',
        suggestedValues: ['Foldable & Compact', 'Hollow Heat Dissipation Vents', 'Anti-Slip Silicone Pads', 'Travel Pouch Included']
      }
    ]
  },
  {
    id: 'caps-hats',
    name: 'Caps & Hats in Clothing Accessories',
    shortName: 'Caps & Hats',
    fullPath: 'Apparel & Accessories › Clothing Accessories › Hats › Baseball Caps',
    storeCategoryMatch: "Men's Caps & Fashion",
    keywords: [
      'cap',
      'caps',
      'hat',
      'hats',
      'snapback',
      'trucker cap',
      'baseball cap',
      'yankees',
      'dad hat',
      'beanie',
      'cotton cap',
      'fitted cap',
      'visor'
    ],
    metafields: [
      {
        key: 'hatSize',
        label: 'Hat size & fit',
        placeholder: 'e.g. Adjustable Free Size (56 - 60 cm)',
        type: 'select',
        options: ['Adjustable Free Size (56 - 60 cm)', 'One Size Fits Most', 'Fitted Size 7 1/4 (58cm)', 'Fitted Size 7 1/2 (60cm)']
      },
      {
        key: 'material',
        label: 'Fabric & Material',
        placeholder: 'e.g. 100% Pure Combed Cotton Twill',
        type: 'select',
        options: ['100% Cotton Twill', 'Cotton & Polyester Mesh (Trucker)', 'Suede & Cotton', 'Vintage Washed Denim', 'Polyester Dry-Fit']
      },
      {
        key: 'closureType',
        label: 'Closure type',
        placeholder: 'e.g. Metal Buckle Strap, Plastic Snapback',
        type: 'select',
        options: ['Metal Buckle Strap', 'Plastic Snapback Buttons', 'Velcro Hook-and-Loop', 'Fitted Closed Back', 'Elastic Stretch Fit']
      },
      {
        key: 'crownStyle',
        label: 'Crown style',
        placeholder: 'e.g. Structured 6-Panel High Profile',
        type: 'select',
        options: ['Structured 6-Panel High Profile', 'Unstructured 6-Panel Low Profile (Dad Hat)', '5-Panel Trucker with Foam Front']
      },
      {
        key: 'brimStyle',
        label: 'Brim / Visor style',
        placeholder: 'e.g. Pre-Curved Stitched Visor',
        type: 'select',
        options: ['Pre-Curved Stitched Visor', 'Flat Bill / Flat Brim', 'Semi-Curved Visor']
      },
      {
        key: 'careInstructions',
        label: 'Care instructions',
        placeholder: 'e.g. Hand wash cold, do not bleach, air dry only',
        type: 'text',
        suggestedValues: ['Hand wash cold with mild detergent, air dry only', 'Spot clean with damp cloth', 'Do not machine wash or tumble dry']
      }
    ]
  },
  {
    id: 'chargers-power',
    name: 'Chargers & Power Banks in Mobile Accessories',
    shortName: 'Chargers & Power',
    fullPath: 'Electronics › Communications › Telephony › Mobile Phone Accessories › Chargers & Cables',
    storeCategoryMatch: 'Power & Charging',
    keywords: [
      'charger',
      'power bank',
      'powerbank',
      'charging cable',
      'fast charger',
      'pd 20w',
      'pd 65w',
      'gan charger',
      'type c cable',
      'wireless charger',
      'adapter',
      '20000mah',
      '10000mah',
      '30000mah'
    ],
    metafields: [
      {
        key: 'outputWattage',
        label: 'Charging output wattage',
        placeholder: 'e.g. 20W PD Fast Charging, 65W GaN',
        type: 'select',
        options: ['20W PD Fast Charge', '33W Super Fast Charge', '65W GaN Ultra Fast', '100W Multi-Port', '15W Wireless Qi']
      },
      {
        key: 'batteryCapacity',
        label: 'Battery capacity (for power banks)',
        placeholder: 'e.g. 20,000 mAh High Density Polymer',
        type: 'text',
        suggestedValues: ['10,000 mAh', '20,000 mAh (Airline Approved)', '30,000 mAh Super Capacity', 'N/A (Wall Charger)']
      },
      {
        key: 'connectorGender',
        label: 'Connector ports & interface',
        placeholder: 'e.g. Dual Type-C + USB-A Ports',
        type: 'tags',
        suggestedValues: ['Type-C Port', 'USB-A Port', 'Lightning Compatible', 'Dual Port Output', 'LED Digital Battery Display']
      },
      {
        key: 'fastChargeProtocols',
        label: 'Supported fast charge protocols',
        placeholder: 'e.g. PD 3.0, QC 3.0, PPS, AFC',
        type: 'tags',
        suggestedValues: ['Power Delivery (PD 3.0)', 'Quick Charge (QC 3.0)', 'Samsung AFC / PPS', 'Huawei FCP / SCP']
      },
      {
        key: 'safetyProtections',
        label: 'Built-in safety protections',
        placeholder: 'e.g. Over-current, Over-voltage, Over-heat protection',
        type: 'tags',
        suggestedValues: ['Over-voltage Protection', 'Over-current Protection', 'Short-circuit Protection', 'Temperature Control Chip']
      }
    ]
  },
  {
    id: 'kitchen-home-appliances',
    name: 'Kitchen Appliances in Home & Garden',
    shortName: 'Home & Kitchen Appliances',
    fullPath: 'Home & Garden › Kitchen & Dining › Kitchen Appliances',
    storeCategoryMatch: 'Home & Kitchen',
    keywords: [
      'air fryer',
      'kettle',
      'blender',
      'juicer',
      'toaster',
      'microwave',
      'electric stove',
      'induction cooker',
      'rice cooker',
      'sandwich maker',
      'coffee maker',
      'mixer grinder',
      'vacuum cleaner'
    ],
    metafields: [
      {
        key: 'powerSource',
        label: 'Power source & voltage',
        placeholder: 'e.g. Corded Electric (220V - 240V AC, 50Hz)',
        type: 'select',
        options: ['Corded Electric (220V - 240V AC, 50Hz)', '110V - 240V Dual Voltage', 'Rechargeable Battery Operated']
      },
      {
        key: 'wattage',
        label: 'Operating wattage',
        placeholder: 'e.g. 1500 Watts High Efficiency Motor',
        type: 'text',
        suggestedValues: ['1500W High Speed', '1800W Rapid Heating', '800W Energy Saving', '2200W Heavy Duty']
      },
      {
        key: 'capacity',
        label: 'Capacity / Volume',
        placeholder: 'e.g. 6.0 Litres Large Family Basket',
        type: 'text',
        suggestedValues: ['6.0 Litres Large Capacity', '4.5 Litres', '1.8 Litres (Kettle / Cooker)', '2.0 Litres Glass Jar']
      },
      {
        key: 'controlType',
        label: 'Control panel type',
        placeholder: 'e.g. Digital LED Touch Screen with Preset Menus',
        type: 'select',
        options: ['Digital LED Touch Screen', 'Rotary Knob Mechanical Control', 'Push Button Control', 'Smart App Connected']
      },
      {
        key: 'material',
        label: 'Housing & inner material',
        placeholder: 'e.g. Food-Grade Non-Stick Coating & Stainless Steel',
        type: 'text',
        suggestedValues: ['Food-Grade Non-Stick Teflon-Free Coating', '304 Stainless Steel & BPA-Free ABS', 'Borosilicate Heat-Resistant Glass']
      },
      {
        key: 'warrantyCoverage',
        label: 'Warranty coverage',
        placeholder: 'e.g. 1 Year Official Brand Service Warranty',
        type: 'select',
        options: ['1 Year Official Service Warranty', '2 Years Replacement Warranty', '6 Months Service Warranty', '7 Days Replacement Guarantee']
      }
    ]
  },
  {
    id: 'grooming-personal-care',
    name: 'Hair Clippers & Trimmers in Personal Care',
    shortName: 'Grooming & Trimmers',
    fullPath: 'Health & Beauty › Personal Care › Shaving & Grooming › Hair Clippers & Trimmers',
    storeCategoryMatch: 'Health & Grooming',
    keywords: [
      'trimmer',
      'shaver',
      'clipper',
      'hair clipper',
      'beard trimmer',
      'hair dryer',
      'shaving razor',
      'grooming kit',
      'body groomer',
      'vintage t9',
      'vgr',
      'kemei'
    ],
    metafields: [
      {
        key: 'bladeMaterial',
        label: 'Blade material',
        placeholder: 'e.g. Self-Sharpening Stainless Steel T-Blade',
        type: 'select',
        options: ['Titanium Coated Stainless Steel', 'Self-Sharpening Stainless Steel T-Blade', 'Ceramic Moving Blade', 'Carbon Steel Blade']
      },
      {
        key: 'batteryRuntime',
        label: 'Battery runtime & charging time',
        placeholder: 'e.g. 120 Minutes Runtime on 2 Hours USB Fast Charge',
        type: 'text',
        suggestedValues: ['120 Mins Runtime (2 Hours Charge)', '180 Mins Runtime (3 Hours Charge)', '90 Mins Runtime (1.5 Hours Charge)']
      },
      {
        key: 'cuttingLengths',
        label: 'Cutting length range',
        placeholder: 'e.g. 0.1mm - 10mm (Includes 1.5mm, 2mm, 3mm, 4mm combs)',
        type: 'text',
        suggestedValues: ['0.1mm Zero-Gapped (Includes 1/2/3/4mm combs)', '0.5mm - 20mm Adjustable Wheel', '3/6/9/12mm Guide Combs']
      },
      {
        key: 'waterproofRating',
        label: 'Washable / Waterproof grade',
        placeholder: 'e.g. IPX7 Full Body Washable',
        type: 'select',
        options: ['IPX7 100% Full Body Washable', 'Detachable Washable Blade Head', 'Waterproof Shaving Head', 'Dry Cleaning with Brush Only']
      },
      {
        key: 'powerSource',
        label: 'Power & charging type',
        placeholder: 'e.g. Rechargeable Lithium Battery via USB Type-C',
        type: 'select',
        options: ['USB Type-C Rechargeable & Cordless', 'Corded / Cordless Dual Use', 'Rechargeable Dock Base']
      }
    ]
  },
  {
    id: 'apparel-tshirts',
    name: 'Shirts & Tops in Apparel',
    shortName: 'Shirts & Apparel',
    fullPath: 'Apparel & Accessories › Clothing › Shirts & Tops',
    storeCategoryMatch: "Men's Caps & Fashion",
    keywords: [
      't-shirt',
      'tshirt',
      'tee',
      'shirt',
      'polo',
      'jersey',
      'hoodie',
      'sweatshirt',
      'jacket',
      'denim',
      'pants',
      'trouser',
      'joggers'
    ],
    metafields: [
      {
        key: 'neckline',
        label: 'Neckline style',
        placeholder: 'e.g. Crew Neck / Round Neck',
        type: 'select',
        options: ['Crew Neck / Round Neck', 'Polo Ribbed Collar', 'V-Neck', 'Henley Neck with Buttons', 'Hooded with Drawstrings']
      },
      {
        key: 'sleeveStyle',
        label: 'Sleeve style',
        placeholder: 'e.g. Short Half Sleeve',
        type: 'select',
        options: ['Short Half Sleeve', 'Full Long Sleeve', 'Sleeveless / Tank', 'Raglan Sleeve']
      },
      {
        key: 'fabricMaterial',
        label: 'Fabric & Material composition',
        placeholder: 'e.g. 100% Combed Compact Cotton (180 GSM)',
        type: 'text',
        suggestedValues: ['100% Combed Compact Cotton (180 GSM)', '100% Organic Cotton (200 GSM Heavyweight)', 'Cotton-Spandex Lycra Stretch (95/5)', 'Polyester Mesh Dry-Fit']
      },
      {
        key: 'fitType',
        label: 'Fit type',
        placeholder: 'e.g. Regular Fit, Oversized Streetwear',
        type: 'select',
        options: ['Regular Standard Fit', 'Oversized Streetwear Fit', 'Slim Fit', 'Relaxed Boxy Fit']
      },
      {
        key: 'careInstructions',
        label: 'Washing & care instructions',
        placeholder: 'e.g. Machine wash cold inside out, iron on reverse',
        type: 'text',
        suggestedValues: ['Machine wash cold inside out with like colors, do not iron on print', 'Hand wash cold, air dry in shade', 'Warm machine wash, low tumble dry']
      }
    ]
  }
];

/**
 * Smart automatic category detection from title.
 * Analyzes title keywords and returns the highest-scoring taxonomy category.
 */
export const detectCategoryFromTitle = (title: string): CategoryTaxonomy | null => {
  if (!title || !title.trim()) return null;
  const lower = title.toLowerCase();

  // Normalize punctuation and words
  const cleanTitle = lower.replace(/[^a-z0-9\u0980-\u09FF\s]/g, ' ');
  const words = cleanTitle.split(/\s+/).filter(Boolean);

  let bestMatch: CategoryTaxonomy | null = null;
  let highestScore = 0;

  for (const cat of SHOPIFY_TAXONOMY_CATEGORIES) {
    let score = 0;

    for (const kw of cat.keywords) {
      const kwLower = kw.toLowerCase();
      // Check multi-word keyword match in full title
      if (lower.includes(kwLower)) {
        // Multi-word matches (like "smart watch", "laptop stand", "pure kashmiri saffron") get high weight
        const wordCount = kwLower.split(/\s+/).length;
        score += wordCount >= 2 ? 8 : 4;
      }
      // Exact single word match
      else if (words.includes(kwLower)) {
        score += 3;
      }
    }

    if (score > highestScore && score >= 3) {
      highestScore = score;
      bestMatch = cat;
    }
  }

  return bestMatch;
};

/**
 * Find taxonomy item by its ID or by name matching
 */
export const getTaxonomyByNameOrId = (nameOrId: string): CategoryTaxonomy | undefined => {
  if (!nameOrId) return undefined;
  const lower = nameOrId.toLowerCase().trim();
  return SHOPIFY_TAXONOMY_CATEGORIES.find(
    (c) =>
      c.id.toLowerCase() === lower ||
      c.name.toLowerCase() === lower ||
      c.shortName.toLowerCase() === lower ||
      c.storeCategoryMatch.toLowerCase() === lower ||
      lower.includes(c.shortName.toLowerCase()) ||
      c.name.toLowerCase().includes(lower)
  );
};
