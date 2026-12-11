import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AnnouncementRecord,
  AppSettingsRecord,
  ChefProfile,
  CouponRecord,
  DeliveryPartnerProfile,
  FoodCategory,
  FoodItem,
  IngredientItem,
  KitchenBranch,
  SupplierRecord,
} from '../types/akz';

export const HERO_IMAGE_PATH = '/src/assets/images/hero_south_indian_feast_1796661010016.jpg';

export const INITIAL_KITCHEN: Omit<KitchenBranch, 'updatedAt'> = {
  id: 'akz_central_chennai',
  nameEn: 'AKZ Cloud Kitchen — Kilpauk',
  nameTa: 'AKZ கிளவுட் கிச்சன் — கீழ்ப்பாக்கம்',
  address: 'No. 70, SEC Colony, 8th Street, Kilpauk, Chennai - 600010',
  city: 'Chennai',
  phone: '+91 98845 27447',
  lat: 13.0827,
  lng: 80.2427,
  serviceableRadiusKm: 12,
  baseDeliveryFee: 25,
  perKmFee: 8,
  freeDeliveryAbove: 499,
  isOpen: true,
  openHours: '07:00 AM – 10:30 PM IST',
  pickupSlots: [
    'Today 12:30 PM – 01:00 PM',
    'Today 01:00 PM – 01:30 PM',
    'Today 07:00 PM – 07:30 PM',
    'Today 07:30 PM – 08:00 PM',
    'Today 08:00 PM – 08:30 PM',
  ],
};

export const INITIAL_SETTINGS: Omit<AppSettingsRecord, 'updatedAt'> = {
  id: 'global',
  gstPercent: 5,
  inventoryAutoDeduct: true,
  codEnabled: true,
  onlinePaymentEnabled: true,
  businessName: 'AKZ Cloud Kitchens',
  gstin: '33AAICA9821K1Z5',
  fssaiNumber: '12424002001847',
  supportPhone: '+91 98845 27447',
  supportEmail: 'care@akzcloudkitchens.in',
  swiggyEnabled: true,
  swiggyPartnerUrl: 'https://www.swiggy.com/city/chennai',
  swiggyPartnerId: 'SWG-AKZ-CHN-600010',
  zomatoEnabled: true,
  zomatoPartnerUrl: 'https://www.zomato.com/chennai',
  zomatoPartnerId: 'ZMT-AKZ-CHN-600010',
};

export const INITIAL_CHEFS: Omit<ChefProfile, 'updatedAt'>[] = [
  {
    id: 'chef_kilpauk_mumtaz',
    nameEn: 'Chef Mumtaz Begum',
    nameTa: 'சமையல்காரர் மும்தாஜ் பேகம்',
    specialtyEn: 'Seeraga Samba Biryani & Chettinad Mains',
    specialtyTa: 'சீரக சம்பா பிரியாணி & செட்டிநாடு உணவுகள்',
    bioEn: 'Specializes in slow-cooked Dindigul biryanis and freshly roasted home spice blends from Kilpauk central kitchen.',
    bioTa: 'திண்டுக்கல் பிரியாணி மற்றும் வீட்டில் அரைத்த மசாலாக்களில் நிபுணர்.',
    kitchenArea: 'Kilpauk, Chennai 600010',
    lat: 13.0827,
    lng: 80.2427,
    openTiming: '07:30 AM – 10:00 PM',
    fssaiNumber: '12424002001847',
    ratingAvg: 4.9,
    experienceYears: 14,
    available: true,
  },
  {
    id: 'chef_annanagar_sindhuja',
    nameEn: 'Chef Sindhuja Natarajan',
    nameTa: 'சமையல்காரர் சிந்துஜா நடராஜன்',
    specialtyEn: 'Stone-Ground Tiffin, Nei Roast & Virundhu Meals',
    specialtyTa: 'கல் ஆட்டிய டிபன், நெய் ரோஸ்ட் & விருந்து சாப்பாடு',
    bioEn: 'Prepares traditional morning mini tiffin, crispy cow-ghee dosas, and homestyle Tamil lunch boxes.',
    bioTa: 'பாரம்பரிய காலை டிபன், நெய் ரோஸ்ட் மற்றும் வீட்டு மதிய உணவுகள் தயாரிப்பாளர்.',
    kitchenArea: 'Anna Nagar East, Chennai 600102',
    lat: 13.0858,
    lng: 80.2194,
    openTiming: '07:00 AM – 09:30 PM',
    fssaiNumber: '12424002001848',
    ratingAvg: 4.8,
    experienceYears: 11,
    available: true,
  },
  {
    id: 'chef_nungambakkam_lakshmi',
    nameEn: 'Chef Lakshmi Sundaram',
    nameTa: 'சமையல்காரர் லட்சுமி சுந்தரம்',
    specialtyEn: 'Pollachi Elaneer Payasam & Madurai Sweets',
    specialtyTa: 'பொள்ளாச்சி இளநீர் பாயசம் & மதுரை இனிப்புகள்',
    bioEn: 'Artisanal South Indian desserts, chilled tender coconut payasam, and temple-style pongal.',
    bioTa: 'இளநீர் பாயசம், வெண் பொங்கல் மற்றும் பாரம்பரிய இனிப்பு வகைகள்.',
    kitchenArea: 'Nungambakkam, Chennai 600034',
    lat: 13.0604,
    lng: 80.2416,
    openTiming: '09:00 AM – 09:00 PM',
    fssaiNumber: '12424002001849',
    ratingAvg: 4.9,
    experienceYears: 16,
    available: true,
  },
  {
    id: 'chef_tnagar_selvi',
    nameEn: 'Chef Selvi Murugan',
    nameTa: 'சமையல்காரர் செல்வி முருகன்',
    specialtyEn: 'Karaikudi Pepper Chicken & Flaky Parotta',
    specialtyTa: 'காரைக்குடி மிளகு சிக்கன் & வீச்சு பரோட்டா',
    bioEn: 'Authentic Kongu & Karaikudi evening specials made with cold-pressed gingelly oil and farm-fresh herbs.',
    bioTa: 'செக்கு நல்லெண்ணெய் மற்றும் புதிய மசாலாவுடன் காரைக்குடி இரவு உணவுகள்.',
    kitchenArea: 'T. Nagar, Chennai 600017',
    lat: 13.0418,
    lng: 80.2341,
    openTiming: '11:30 AM – 10:30 PM',
    fssaiNumber: '12424002001850',
    ratingAvg: 4.8,
    experienceYears: 12,
    available: true,
  },
  {
    id: 'chef_sholinganallur_revathi',
    nameEn: 'Chef Revathi Kannan',
    nameTa: 'சமையல்காரர் ரேவதி கண்ணன்',
    specialtyEn: 'OMR Express Millet Meals & Tiffin',
    specialtyTa: 'சிறுதானிய உணவுகள் & டிபன்',
    bioEn: 'Serves South Chennai OMR neighborhoods with millet dosas and protein-rich Tamil meals.',
    bioTa: 'தென் சென்னை OMR பகுதிகளுக்கான சிறுதானிய வீட்டு உணவுகள்.',
    kitchenArea: 'Sholinganallur (OMR), Chennai 600119',
    lat: 12.901,
    lng: 80.2279,
    openTiming: '08:00 AM – 09:00 PM',
    fssaiNumber: '12424002001851',
    ratingAvg: 4.7,
    experienceYears: 9,
    available: true,
  },
];

export const INITIAL_DELIVERY_PARTNERS: Omit<DeliveryPartnerProfile, 'updatedAt'>[] = [
  {
    id: 'dp_karthik_kilpauk',
    uid: 'dp_karthik_kilpauk',
    name: 'Karthik Rajan',
    phone: '+91 98841 11204',
    vehicleType: 'scooter',
    vehicleNumber: 'TN-01-AK-4821',
    isAvailable: true,
    currentLat: 13.0835,
    currentLng: 80.2442,
  },
  {
    id: 'dp_suresh_annanagar',
    uid: 'dp_suresh_annanagar',
    name: 'Suresh Kumar M',
    phone: '+91 98409 33812',
    vehicleType: 'bike',
    vehicleNumber: 'TN-02-BZ-7190',
    isAvailable: true,
    currentLat: 13.0811,
    currentLng: 80.2389,
  },
];

export const INITIAL_CATEGORIES: FoodCategory[] = [
  { id: 'cat_biryani', nameEn: 'Seeraga Samba Biryanis', nameTa: 'சீரக சம்பா பிரியாணி', sortOrder: 1, active: true },
  { id: 'cat_tiffin', nameEn: 'Homestyle Tiffin & Dosa', nameTa: 'வீட்டு டிபன் & தோசை', sortOrder: 2, active: true },
  { id: 'cat_chettinad', nameEn: 'Chettinad & Madurai Mains', nameTa: 'செட்டிநாடு & மதுரை உணவுகள்', sortOrder: 3, active: true },
  { id: 'cat_meals', nameEn: 'Traditional Meals', nameTa: 'பாரம்பரிய சாப்பாடு', sortOrder: 4, active: true },
  { id: 'cat_sweets', nameEn: 'Sweets & Filter Coffee', nameTa: 'இனிப்பு & பில்டர் காபி', sortOrder: 5, active: true },
];

export const INITIAL_INGREDIENTS: Omit<IngredientItem, 'updatedAt'>[] = [
  { id: 'ing_seeraga_rice', nameEn: 'Seeraga Samba Rice', nameTa: 'சீரக சம்பா அரிசி', category: 'rice', unit: 'kg', currentStock: 48, reorderLevel: 15, unitCost: 135, supplierName: 'Cauvery Heritage Grains', expiryDate: '2027-06-30' },
  { id: 'ing_ponni_rice', nameEn: 'Raw Ponni Rice', nameTa: 'பச்சரிசி (பொன்னி)', category: 'rice', unit: 'kg', currentStock: 65, reorderLevel: 20, unitCost: 68, supplierName: 'Cauvery Heritage Grains', expiryDate: '2027-08-15' },
  { id: 'ing_idli_batter', nameEn: 'Stone-Ground Idli Batter', nameTa: 'இட்லி தோசை மாவு', category: 'rice', unit: 'kg', currentStock: 26, reorderLevel: 10, unitCost: 52, supplierName: 'AKZ In-House Mill', expiryDate: '2026-12-10' },
  { id: 'ing_country_chicken', nameEn: 'Farm Fresh Chicken', nameTa: 'நாட்டுக் கோழி / சிக்கன்', category: 'meat', unit: 'kg', currentStock: 22, reorderLevel: 8, unitCost: 260, supplierName: 'Kongu Fresh Meats', expiryDate: '2026-12-09' },
  { id: 'ing_ghee', nameEn: 'Agmark Cow Ghee', nameTa: 'சுத்தமான பசு நெய்', category: 'dairy', unit: 'L', currentStock: 9.5, reorderLevel: 4, unitCost: 680, supplierName: 'Erode Farm Dairy', expiryDate: '2027-03-01' },
  { id: 'ing_gingelly_oil', nameEn: 'Cold-Pressed Gingelly Oil', nameTa: 'செக்கு நல்லெண்ணெய்', category: 'oil', unit: 'L', currentStock: 14, reorderLevel: 5, unitCost: 340, supplierName: 'Madurai Chekku Oils', expiryDate: '2027-05-01' },
  { id: 'ing_chettinad_masala', nameEn: 'Hand-Roasted Chettinad Masala', nameTa: 'செட்டிநாடு மசாலா பொடி', category: 'spices', unit: 'kg', currentStock: 5.5, reorderLevel: 3, unitCost: 480, supplierName: 'Karaikudi Spice Guild', expiryDate: '2027-04-15' },
  { id: 'ing_shallots', nameEn: 'Sambar Shallots (Chinna Vengayam)', nameTa: 'சின்ன வெங்காயம்', category: 'vegetables', unit: 'kg', currentStock: 18, reorderLevel: 10, unitCost: 75, supplierName: 'Koyambedu Fresh Direct', expiryDate: '2026-12-18' },
  { id: 'ing_tender_coconut', nameEn: 'Tender Coconut Pulp & Milk', nameTa: 'இளநீர் வழுக்கை & பால்', category: 'fruits', unit: 'L', currentStock: 7.5, reorderLevel: 4, unitCost: 190, supplierName: 'Pollachi Coconut Co-op', expiryDate: '2026-12-11' },
  { id: 'ing_eco_boxes', nameEn: 'Biodegradable Meal Boxes (750ml)', nameTa: 'இயற்கை உணவுப் பெட்டிகள்', category: 'packaging', unit: 'pcs', currentStock: 180, reorderLevel: 100, unitCost: 9, supplierName: 'GreenLeaf Eco Pack', expiryDate: '2028-12-31' },
];

export const INITIAL_FOOD_ITEMS: Omit<FoodItem, 'updatedAt'>[] = [
  {
    id: 'item_chettinad_biryani',
    categoryId: 'cat_biryani',
    nameEn: 'Dindigul Seeraga Samba Chicken Biryani',
    nameTa: 'திண்டுக்கல் சீரக சம்பா சிக்கன் பிரியாணி',
    descEn: 'Slow-cooked aromatic Seeraga Samba rice layered with tender chicken, hand-ground shallots, mint, boiled egg, and cooling onion pachadi.',
    descTa: 'சின்ன வெங்காயம், புதினா, கைத்தூள் மசாலாவுடன் மெதுவாக தம் போடப்பட்ட மணமணக்கும் சீரக சம்பா சிக்கன் பிரியாணி, முட்டை மற்றும் தயிர் பச்சடியுடன்.',
    price: 265,
    imageUrl: '/src/assets/images/dish_chettinad_biryani_1796661007172.jpg',
    isVeg: false,
    spiceLevel: 'medium',
    prepTimeMins: 25,
    available: true,
    featured: true,
    ratingAvg: 4.8,
    ratingCount: 142,
    dailyQuantity: 35,
    portionLabel: '550g Box (Serves 1–2)',
    orderTiming: '11:30 AM – 09:30 PM',
    chefId: 'chef_kilpauk_mumtaz',
    chefName: 'Chef Mumtaz Begum',
    approvalStatus: 'approved',
    approvedBy: 'AKZ Admin',
    variants: [
      { id: 'v_reg', nameEn: 'Regular (550g)', nameTa: 'சாதாரண அளவு (550g)', priceDelta: 0 },
      { id: 'v_fam', nameEn: 'Family Handi (1.1kg)', nameTa: 'குடும்ப அளவு (1.1kg)', priceDelta: 220 },
    ],
    addons: [
      { id: 'a_egg', nameEn: 'Extra Boiled Egg', nameTa: 'கூடுதல் அவித்த முட்டை', price: 25 },
      { id: 'a_salna', nameEn: 'Extra Chicken Salna', nameTa: 'கூடுதல் சிக்கன் சால்னா', price: 45 },
    ],
    recipeStepsEn: [
      'Wash and soak 200g Seeraga Samba rice for 20 minutes.',
      'Saute crushed shallots, green chillies, ginger-garlic paste, and mint in cow ghee.',
      'Add marinated chicken and 15g hand-roasted Chettinad masala; simmer 10 minutes.',
      'Fold soaked rice with 1:1.75 warm water ratio, seal lid for 12 minutes dum.',
      'Rest 5 minutes, garnish with fried shallots, pack with boiled egg and raita.',
    ],
    recipeStepsTa: [
      '200 கிராம் சீரக சம்பா அரிசியை கழுவி 20 நிமிடம் ஊறவைக்கவும்.',
      'பசு நெய்யில் சின்ன வெங்காயம், பச்சை மிளகாய், இஞ்சி பூண்டு மற்றும் புதினாவை வதக்கவும்.',
      'சிக்கன் மற்றும் 15 கிராம் செட்டிநாடு மசாலா சேர்த்து 10 நிமிடம் வேகவிடவும்.',
      'ஊறவைத்த அரிசியும் சூடான தண்ணீரும் சேர்த்து 12 நிமிடம் தம் போடவும்.',
      '5 நிமிடம் ஆறவிட்டு, அவித்த முட்டை மற்றும் தயிர் பச்சடியுடன் பேக் செய்யவும்.',
    ],
    recipeIngredients: [
      { ingredientId: 'ing_seeraga_rice', ingredientNameEn: 'Seeraga Samba Rice', ingredientNameTa: 'சீரக சம்பா அரிசி', quantityPerOrder: 0.2, unit: 'kg' },
      { ingredientId: 'ing_country_chicken', ingredientNameEn: 'Farm Fresh Chicken', ingredientNameTa: 'சிக்கன்', quantityPerOrder: 0.22, unit: 'kg' },
      { ingredientId: 'ing_ghee', ingredientNameEn: 'Agmark Cow Ghee', ingredientNameTa: 'பசு நெய்', quantityPerOrder: 0.03, unit: 'L' },
      { ingredientId: 'ing_eco_boxes', ingredientNameEn: 'Biodegradable Meal Boxes', ingredientNameTa: 'உணவுப் பெட்டி', quantityPerOrder: 1, unit: 'pcs' },
    ],
  },
  {
    id: 'item_ghee_roast_dosa',
    categoryId: 'cat_tiffin',
    nameEn: 'Madurai Nei (Ghee) Roast Dosa',
    nameTa: 'மதுரை நெய் ரோஸ்ட் தோசை',
    descEn: 'Paper-crisp stone-ground fermented dosa roasted generously with Agmark cow ghee, served with sambar, coconut chutney, and tomato kara chutney.',
    descTa: 'சுத்தமான பசு நெய்யில் மொறுமொறுப்பாக சுட்டெடுத்த தோசை, டிபன் சாம்பார், தேங்காய் சட்னி மற்றும் காரச் சட்னியுடன்.',
    price: 135,
    imageUrl: '/src/assets/images/dish_ghee_roast_dosa_1796661008282.jpg',
    isVeg: true,
    spiceLevel: 'mild',
    prepTimeMins: 14,
    available: true,
    featured: true,
    ratingAvg: 4.9,
    ratingCount: 215,
    dailyQuantity: 50,
    portionLabel: '1 Giant Roast + 3 Sides',
    orderTiming: '07:00 AM – 10:00 PM',
    chefId: 'chef_annanagar_sindhuja',
    chefName: 'Chef Sindhuja Natarajan',
    approvalStatus: 'approved',
    approvedBy: 'AKZ Admin',
    variants: [
      { id: 'v_classic', nameEn: 'Classic Ghee Roast', nameTa: 'சாதாரண நெய் ரோஸ்ட்', priceDelta: 0 },
      { id: 'v_podi', nameEn: 'Idli Podi Ghee Roast', nameTa: 'இட்லி பொடி நெய் ரோஸ்ட்', priceDelta: 25 },
    ],
    addons: [
      { id: 'a_ghee', nameEn: 'Extra Cow Ghee', nameTa: 'கூடுதல் பசு நெய்', price: 30 },
      { id: 'a_vada', nameEn: 'Add 1 Medu Vada', nameTa: '1 மெது வடை', price: 35 },
    ],
    recipeStepsEn: [
      'Preheat seasoned cast-iron tawa to medium-high; wipe with gingelly oil.',
      'Spread 140g fermented batter thinly in concentric circles.',
      'Drizzle 20ml cow ghee around edges and center until golden brown.',
      'Fold into crisp triangle; pack separately from hot sambar & 2 fresh chutneys.',
    ],
    recipeStepsTa: [
      'இரும்பு தோசைக்கல்லை மிதமான சூட்டில் காயவைத்து நல்லெண்ணெய் தடவவும்.',
      '140 கிராம் மாவை மெல்லியதாக வட்டமாக ஊற்றவும்.',
      '20 மி.லி பசு நெய் ஊற்றி பொன்னிறமாகும் வரை சுடவும்.',
      'முக்கோணமாக மடித்து, சூடான சாம்பார் மற்றும் 2 சட்னிகளுடன் தனியாக பேக் செய்யவும்.',
    ],
    recipeIngredients: [
      { ingredientId: 'ing_idli_batter', ingredientNameEn: 'Stone-Ground Idli Batter', ingredientNameTa: 'தோசை மாவு', quantityPerOrder: 0.15, unit: 'kg' },
      { ingredientId: 'ing_ghee', ingredientNameEn: 'Agmark Cow Ghee', ingredientNameTa: 'பசு நெய்', quantityPerOrder: 0.02, unit: 'L' },
      { ingredientId: 'ing_eco_boxes', ingredientNameEn: 'Biodegradable Meal Boxes', ingredientNameTa: 'உணவுப் பெட்டி', quantityPerOrder: 1, unit: 'pcs' },
    ],
  },
  {
    id: 'item_mini_tiffin',
    categoryId: 'cat_tiffin',
    nameEn: 'AKZ Homemaker Morning Mini Tiffin',
    nameTa: 'AKZ காலை மினி டிபன் காம்போ',
    descEn: 'Three soft mallipoo idlis, cashew-tempered ven pongal, one golden medu vada, drumstick sambar, coconut chutney, and idli podi with gingelly oil.',
    descTa: '3 மல்லிப்பூ இட்லி, முந்திரி வெண் பொங்கல், 1 மெது வடை, முருங்கைக்காய் சாம்பார், சட்னி மற்றும் நல்லெண்ணெய் இட்லி பொடி.',
    price: 175,
    imageUrl: '/src/assets/images/dish_mini_tiffin_combo_1796661010936.jpg',
    isVeg: true,
    spiceLevel: 'mild',
    prepTimeMins: 16,
    available: true,
    featured: true,
    ratingAvg: 4.9,
    ratingCount: 188,
    dailyQuantity: 40,
    portionLabel: 'Full Combo Box',
    orderTiming: '07:00 AM – 11:30 AM',
    chefId: 'chef_annanagar_sindhuja',
    chefName: 'Chef Sindhuja Natarajan',
    approvalStatus: 'approved',
    approvedBy: 'AKZ Admin',
    variants: [
      { id: 'v_std', nameEn: 'Standard Tiffin', nameTa: 'சாதாரண டிபன்', priceDelta: 0 },
      { id: 'v_coffee', nameEn: 'With Kumbakonam Filter Coffee', nameTa: 'கும்பகோணம் பில்டர் காபியுடன்', priceDelta: 45 },
    ],
    addons: [
      { id: 'a_kesari', nameEn: 'Pineapple Rava Kesari', nameTa: 'அன்னாசி ரவா கேசரி', price: 45 },
    ],
    recipeStepsEn: [
      'Steam 3 fresh mallipoo idlis for 9 minutes on cloth-lined moulds.',
      'Scoop hot ghee ven pongal topped with roasted cashews and crushed pepper.',
      'Fry crisp medu vada to order so outer crust stays crunchy.',
      'Seal sambar and chutney cups tightly inside leak-proof compartmentalized box.',
    ],
    recipeStepsTa: [
      '3 மல்லிப்பூ இட்லிகளை 9 நிமிடம் ஆவியில் வேகவைக்கவும்.',
      'சூடான வெண் பொங்கலில் வறுத்த முந்திரி மற்றும் மிளகு தாளித்து வைக்கவும்.',
      'மொறுமொறுப்பான மெது வடையை சூடாக பொரித்து எடுக்கவும்.',
      'சாம்பார் மற்றும் சட்னியை சிந்தாமல் கப்-களில் அடைத்து பேக் செய்யவும்.',
    ],
    recipeIngredients: [
      { ingredientId: 'ing_idli_batter', ingredientNameEn: 'Stone-Ground Idli Batter', ingredientNameTa: 'இட்லி மாவு', quantityPerOrder: 0.18, unit: 'kg' },
      { ingredientId: 'ing_ponni_rice', ingredientNameEn: 'Raw Ponni Rice', ingredientNameTa: 'பச்சரிசி', quantityPerOrder: 0.08, unit: 'kg' },
      { ingredientId: 'ing_ghee', ingredientNameEn: 'Agmark Cow Ghee', ingredientNameTa: 'பசு நெய்', quantityPerOrder: 0.02, unit: 'L' },
      { ingredientId: 'ing_eco_boxes', ingredientNameEn: 'Biodegradable Meal Boxes', ingredientNameTa: 'உணவுப் பெட்டி', quantityPerOrder: 1, unit: 'pcs' },
    ],
  },
  {
    id: 'item_chettinad_parotta',
    categoryId: 'cat_chettinad',
    nameEn: 'Karaikudi Pepper Chicken & Flaky Parotta',
    nameTa: 'காரைக்குடி மிளகு சிக்கன் & வீச்சு பரோட்டா',
    descEn: 'Two hand-flaked golden parottas paired with slow-roasted Karaikudi black pepper chicken tossed in shallots, fennel, and fresh curry leaves.',
    descTa: 'சின்ன வெங்காயம், சோம்பு, கருமிளகு மற்றும் கறிவேப்பிலை சேர்த்து வறுத்த காரைக்குடி மிளகு சிக்கன் மற்றும் 2 மொறுமொறு பரோட்டா.',
    price: 255,
    imageUrl: '/src/assets/images/dish_madurai_kari_dosa_1796661009188.jpg',
    isVeg: false,
    spiceLevel: 'spicy',
    prepTimeMins: 22,
    available: true,
    featured: true,
    ratingAvg: 4.8,
    ratingCount: 164,
    dailyQuantity: 30,
    portionLabel: '2 Parottas + 250g Chicken',
    orderTiming: '12:00 PM – 10:15 PM',
    chefId: 'chef_tnagar_selvi',
    chefName: 'Chef Selvi Murugan',
    approvalStatus: 'approved',
    approvedBy: 'AKZ Admin',
    variants: [
      { id: 'v_2p', nameEn: '2 Parottas + Pepper Chicken', nameTa: '2 பரோட்டா + மிளகு சிக்கன்', priceDelta: 0 },
      { id: 'v_3p', nameEn: '3 Parottas + Extra Gravy', nameTa: '3 பரோட்டா + கூடுதல் குழம்பு', priceDelta: 55 },
    ],
    addons: [
      { id: 'a_kalaki', nameEn: 'Madurai Egg Kalakki', nameTa: 'மதுரை முட்டை கலக்கி', price: 45 },
    ],
    recipeStepsEn: [
      'Sear chicken pieces with cold-pressed gingelly oil, turmeric, and shallots.',
      'Add freshly crushed black pepper, fennel, and Chettinad spice blend; reduce to semi-dry.',
      'Griddle two flaky parottas until layered and crisp; beat gently for fluffiness.',
      'Garnish chicken with crisp fried curry leaves; pack hot.',
    ],
    recipeStepsTa: [
      'செக்கு நல்லெண்ணெயில் சின்ன வெங்காயம், மஞ்சள் மற்றும் சிக்கனை வதக்கவும்.',
      'புதிதாக இடித்த மிளகு, சோம்பு மற்றும் செட்டிநாடு மசாலா சேர்த்து சுண்ட விடவும்.',
      '2 பரோட்டாக்களை பொன்னிறமாக சுட்டு தட்டி எடுக்கவும்.',
      'கறிவேப்பிலை தூவி சூடாக பேக் செய்யவும்.',
    ],
    recipeIngredients: [
      { ingredientId: 'ing_country_chicken', ingredientNameEn: 'Farm Fresh Chicken', ingredientNameTa: 'சிக்கன்', quantityPerOrder: 0.25, unit: 'kg' },
      { ingredientId: 'ing_chettinad_masala', ingredientNameEn: 'Hand-Roasted Chettinad Masala', ingredientNameTa: 'செட்டிநாடு மசாலா', quantityPerOrder: 0.02, unit: 'kg' },
      { ingredientId: 'ing_gingelly_oil', ingredientNameEn: 'Cold-Pressed Gingelly Oil', ingredientNameTa: 'நல்லெண்ணெய்', quantityPerOrder: 0.03, unit: 'L' },
      { ingredientId: 'ing_eco_boxes', ingredientNameEn: 'Biodegradable Meal Boxes', ingredientNameTa: 'உணவுப் பெட்டி', quantityPerOrder: 1, unit: 'pcs' },
    ],
  },
  {
    id: 'item_elaneer_payasam',
    categoryId: 'cat_sweets',
    nameEn: 'Pollachi Elaneer (Tender Coconut) Payasam',
    nameTa: 'பொள்ளாச்சி இளநீர் பாயசம்',
    descEn: 'Chilled artisanal tender coconut pulp folded into slow-reduced cardamom milk, topped with ghee-toasted cashews and crushed pistachios.',
    descTa: 'குளிர்ச்சியான இளநீர் வழுக்கை, ஏலக்காய் பால், நெய்யில் வறுத்த முந்திரி மற்றும் பிஸ்தாவுடன் தயாரிக்கப்பட்ட பாரம்பரிய இளநீர் பாயசம்.',
    price: 125,
    imageUrl: '/src/assets/images/dish_elaneer_payasam_1796661010331.jpg',
    isVeg: true,
    spiceLevel: 'mild',
    prepTimeMins: 10,
    available: true,
    featured: true,
    ratingAvg: 4.9,
    ratingCount: 129,
    dailyQuantity: 45,
    portionLabel: '250ml Chilled Cup',
    orderTiming: '10:00 AM – 09:00 PM',
    chefId: 'chef_nungambakkam_lakshmi',
    chefName: 'Chef Lakshmi Sundaram',
    approvalStatus: 'approved',
    approvedBy: 'AKZ Admin',
    variants: [
      { id: 'v_250', nameEn: '250ml Chilled Cup', nameTa: '250 மி.லி கப்', priceDelta: 0 },
      { id: 'v_500', nameEn: '500ml Family Tub', nameTa: '500 மி.லி குடும்ப பேக்', priceDelta: 110 },
    ],
    addons: [
      { id: 'a_nuts', nameEn: 'Extra Roasted Cashews', nameTa: 'கூடுதல் வறுத்த முந்திரி', price: 25 },
    ],
    recipeStepsEn: [
      'Blend chilled tender coconut pulp lightly leaving soft bite-sized ribbons.',
      'Combine with reduced cardamom-infused coconut milk and palm sugar.',
      'Top with ghee-roasted cashews and pistachios; chill at 4°C before dispatch.',
    ],
    recipeStepsTa: [
      'இளநீர் வழுக்கையை மென்மையாக அரைத்து சிறு துண்டுகளுடன் கலக்கவும்.',
      'ஏலக்காய் சேர்த்த காய்ச்சிய பாலில் கலந்து குளிரவைக்கவும்.',
      'நெய்யில் வறுத்த முந்திரி மற்றும் பிஸ்தா தூவி 4°C குளிரில் பேக் செய்யவும்.',
    ],
    recipeIngredients: [
      { ingredientId: 'ing_tender_coconut', ingredientNameEn: 'Tender Coconut Pulp & Milk', ingredientNameTa: 'இளநீர் பால்', quantityPerOrder: 0.2, unit: 'L' },
      { ingredientId: 'ing_eco_boxes', ingredientNameEn: 'Biodegradable Meal Boxes', ingredientNameTa: 'உணவுப் பெட்டி', quantityPerOrder: 1, unit: 'pcs' },
    ],
  },
  {
    id: 'item_homestyle_virundhu',
    categoryId: 'cat_meals',
    nameEn: 'Traditional Tamil Virundhu Lunch Box',
    nameTa: 'பாரம்பரிய தமிழ் வீட்டு விருந்து சாப்பாடு',
    descEn: 'Steamed Ponni rice, drumstick arachuvitta sambar, pepper rasam, kara kuzhambu, seasonal vegetable poriyal, kootu, curd, appalam, and mango pickle.',
    descTa: 'பொன்னி சாதம், அரைத்துவிட்ட முருங்கைக்காய் சாம்பார், மிளகு ரசம், காரக் குழம்பு, பொரியல், கூட்டு, தயிர், அப்பளம் மற்றும் மாங்காய் ஊறுகாய்.',
    price: 195,
    imageUrl: '',
    isVeg: true,
    spiceLevel: 'mild',
    prepTimeMins: 18,
    available: true,
    featured: false,
    ratingAvg: 4.7,
    ratingCount: 98,
    dailyQuantity: 30,
    portionLabel: '8-Course Meal Box',
    orderTiming: '12:00 PM – 03:30 PM',
    chefId: 'chef_kilpauk_mumtaz',
    chefName: 'Chef Mumtaz Begum',
    approvalStatus: 'approved',
    approvedBy: 'AKZ Admin',
    variants: [
      { id: 'v_lunch', nameEn: 'Classic Full Meal', nameTa: 'முழு சாப்பாடு', priceDelta: 0 },
      { id: 'v_sweet', nameEn: 'With Elaneer Payasam', nameTa: 'இளநீர் பாயசத்துடன்', priceDelta: 85 },
    ],
    addons: [
      { id: 'a_ghee_rice', nameEn: 'Paruppu Podi + Cow Ghee', nameTa: 'பருப்பு பொடி + பசு நெய்', price: 35 },
    ],
    recipeStepsEn: [
      'Pack 300g steaming Ponni rice in the primary compartment.',
      'Portion hot sambar, kara kuzhambu, and pepper rasam into spill-proof cups.',
      'Add fresh seasonal poriyal, kootu, thick set curd, appalam, and pickle.',
    ],
    recipeStepsTa: [
      '300 கிராம் சூடான பொன்னி சாதத்தை முதன்மை பகுதியில் வைக்கவும்.',
      'சாம்பார், காரக் குழம்பு மற்றும் மிளகு ரசத்தை தனிக் கப்-களில் நிரப்பவும்.',
      'பொரியல், கூட்டு, கெட்டி தயிர், அப்பளம் மற்றும் ஊறுகாய் சேர்த்து பேக் செய்யவும்.',
    ],
    recipeIngredients: [
      { ingredientId: 'ing_ponni_rice', ingredientNameEn: 'Raw Ponni Rice', ingredientNameTa: 'பொன்னி அரிசி', quantityPerOrder: 0.16, unit: 'kg' },
      { ingredientId: 'ing_shallots', ingredientNameEn: 'Sambar Shallots', ingredientNameTa: 'சின்ன வெங்காயம்', quantityPerOrder: 0.05, unit: 'kg' },
      { ingredientId: 'ing_eco_boxes', ingredientNameEn: 'Biodegradable Meal Boxes', ingredientNameTa: 'உணவுப் பெட்டி', quantityPerOrder: 1, unit: 'pcs' },
    ],
  },
];

export const INITIAL_COUPONS: CouponRecord[] = [
  { id: 'cpn_vanakkam', code: 'VANAKKAM15', discountType: 'percent', discountValue: 15, minOrderValue: 250, maxDiscount: 100, active: true, validUntil: '2027-12-31' },
  { id: 'cpn_akz50', code: 'AKZ50', discountType: 'flat', discountValue: 50, minOrderValue: 300, maxDiscount: 50, active: true, validUntil: '2027-12-31' },
];

export const INITIAL_SUPPLIERS: Omit<SupplierRecord, 'createdAt'>[] = [
  { id: 'sup_cauvery', name: 'Cauvery Heritage Grains', contactPerson: 'Senthil Nathan', phone: '+91 98401 22310', email: 'orders@cauverygrains.in', category: 'Rice & Millets', gstNumber: '33ABCCS4512P1Z2', active: true },
  { id: 'sup_kongu', name: 'Kongu Fresh Meats', contactPerson: 'Muruganandam K', phone: '+91 98402 44190', email: 'supply@kongufresh.in', category: 'Meat & Poultry', gstNumber: '33AADCK8821M1Z9', active: true },
  { id: 'sup_karaikudi', name: 'Karaikudi Spice Guild', contactPerson: 'Meenakshi Sundaram', phone: '+91 94440 77812', email: 'spices@karaikudiguild.in', category: 'Spices & Oils', gstNumber: '33AABCK9102R1Z1', active: true },
];

export const INITIAL_ANNOUNCEMENTS: Omit<AnnouncementRecord, 'createdAt'>[] = [
  {
    id: 'ann_morning_prep',
    titleEn: 'Daily Quality & Hygiene Checklist',
    titleTa: 'தினசரி தரம் மற்றும் சுகாதார சரிபார்ப்பு',
    bodyEn: 'Please verify temperature logs for all biryani handis and seal sambar cups double-tight before handing off to delivery partners.',
    bodyTa: 'அனைத்து பிரியாணி பாத்திரங்களின் சூட்டை சரிபார்த்து, சாம்பார் கப்-களை சிந்தாமல் இறுக்கமாக மூடி டெலிவரி ஊழியரிடம் வழங்கவும்.',
    priority: 'normal',
    createdBy: 'AKZ Admin Operations',
  },
];

export async function seedInitialKitchenData(): Promise<void> {
  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();

    batch.set(doc(db, 'kitchens', INITIAL_KITCHEN.id), {
      ...INITIAL_KITCHEN,
      updatedAt: now,
    });

    batch.set(doc(db, 'app_settings', INITIAL_SETTINGS.id), {
      ...INITIAL_SETTINGS,
      updatedAt: now,
    });

    for (const chef of INITIAL_CHEFS) {
      const { id, ...rest } = chef;
      batch.set(doc(db, 'chefs', id), {
        ...rest,
        updatedAt: now,
      });
    }

    for (const dp of INITIAL_DELIVERY_PARTNERS) {
      const { id, ...rest } = dp;
      batch.set(doc(db, 'delivery_partners', id), {
        ...rest,
        updatedAt: now,
      });
    }

    for (const cat of INITIAL_CATEGORIES) {
      batch.set(doc(db, 'food_categories', cat.id), {
        nameEn: cat.nameEn,
        nameTa: cat.nameTa,
        sortOrder: cat.sortOrder,
        active: cat.active,
      });
    }

    for (const ing of INITIAL_INGREDIENTS) {
      const { id, ...rest } = ing;
      batch.set(doc(db, 'ingredients', id), {
        ...rest,
        updatedAt: now,
      });
    }

    for (const item of INITIAL_FOOD_ITEMS) {
      const { id, ...rest } = item;
      batch.set(doc(db, 'food_items', id), {
        ...rest,
        updatedAt: now,
      });
    }

    for (const coupon of INITIAL_COUPONS) {
      const { id, ...rest } = coupon;
      batch.set(doc(db, 'coupons', id), rest);
    }

    for (const sup of INITIAL_SUPPLIERS) {
      const { id, ...rest } = sup;
      batch.set(doc(db, 'suppliers', id), {
        ...rest,
        createdAt: now,
      });
    }

    for (const ann of INITIAL_ANNOUNCEMENTS) {
      const { id, ...rest } = ann;
      batch.set(doc(db, 'announcements', id), {
        ...rest,
        createdAt: now,
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_initial_kitchen_data');
  }
}
