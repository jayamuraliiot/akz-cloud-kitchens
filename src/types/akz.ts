export type UserRole =
  | 'super_admin'
  | 'kitchen_manager'
  | 'chef'
  | 'customer'
  | 'delivery_staff';

export type AccountStatus = 'active' | 'suspended' | 'pending';
export type AppLanguage = 'en' | 'ta';

export type OrderStatus =
  | 'placed'
  | 'confirmed'
  | 'assigned'
  | 'preparing'
  | 'quality_check'
  | 'packed'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'collected'
  | 'completed'
  | 'cancelled';

export type FulfillmentType = 'delivery' | 'pickup';
export type PaymentMethod = 'razorpay' | 'cod';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';

export type IngredientCategory =
  | 'rice'
  | 'vegetables'
  | 'fruits'
  | 'oil'
  | 'spices'
  | 'meat'
  | 'dairy'
  | 'packaging'
  | 'other';

export type IngredientUnit = 'kg' | 'g' | 'L' | 'ml' | 'pcs' | 'pack';

export interface UserProfile {
  uid: string;
  email: string;
  username?: string;
  displayName: string;
  phone?: string;
  photoURL?: string;
  role: UserRole;
  status: AccountStatus;
  preferredLanguage: AppLanguage;
  kitchenId?: string;
  wishlist?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomerAddress {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  phone: string;
  addressLine: string;
  landmark?: string;
  pincode: string;
  lat: number;
  lng: number;
  isDefault: boolean;
  createdAt?: unknown;
}

export interface KitchenBranch {
  id: string;
  nameEn: string;
  nameTa: string;
  address: string;
  city: string;
  phone?: string;
  lat: number;
  lng: number;
  serviceableRadiusKm: number;
  baseDeliveryFee: number;
  perKmFee: number;
  freeDeliveryAbove?: number;
  isOpen: boolean;
  openHours?: string;
  pickupSlots?: string[];
  updatedAt?: unknown;
}

export interface ChefProfile {
  id: string;
  nameEn: string;
  nameTa: string;
  specialtyEn: string;
  specialtyTa: string;
  bioEn: string;
  bioTa: string;
  kitchenArea: string;
  lat: number;
  lng: number;
  openTiming: string;
  fssaiNumber: string;
  ratingAvg: number;
  experienceYears: number;
  available: boolean;
  photoUrl?: string;
  userId?: string;
  updatedAt?: unknown;
}

export interface DeliveryPartnerProfile {
  id: string;
  uid: string;
  name: string;
  phone: string;
  vehicleType: 'bike' | 'scooter' | 'ev_scooter' | 'cycle';
  vehicleNumber: string;
  isAvailable: boolean;
  currentLat?: number;
  currentLng?: number;
  activeOrderId?: string;
  updatedAt?: unknown;
}

export interface FoodCategory {
  id: string;
  nameEn: string;
  nameTa: string;
  sortOrder: number;
  active: boolean;
}

export interface FoodVariant {
  id: string;
  nameEn: string;
  nameTa: string;
  priceDelta: number;
}

export interface FoodAddon {
  id: string;
  nameEn: string;
  nameTa: string;
  price: number;
}

export interface RecipeIngredientLink {
  ingredientId: string;
  ingredientNameEn: string;
  ingredientNameTa: string;
  quantityPerOrder: number;
  unit: IngredientUnit;
}

export interface FoodItem {
  id: string;
  categoryId: string;
  nameEn: string;
  nameTa: string;
  descEn: string;
  descTa: string;
  price: number;
  imageUrl?: string;
  isVeg: boolean;
  spiceLevel: 'mild' | 'medium' | 'spicy';
  prepTimeMins: number;
  available: boolean;
  featured?: boolean;
  ratingAvg?: number;
  ratingCount?: number;
  dailyQuantity?: number;
  portionLabel?: string;
  orderTiming?: string;
  chefId?: string;
  chefName?: string;
  approvalStatus?: 'approved' | 'pending' | 'rejected';
  approvedBy?: string;
  variants?: FoodVariant[];
  addons?: FoodAddon[];
  recipeStepsEn?: string[];
  recipeStepsTa?: string[];
  recipeIngredients?: RecipeIngredientLink[];
  updatedAt?: unknown;
}

export interface ProposedFoodChange {
  categoryId: string;
  nameEn: string;
  nameTa: string;
  descEn: string;
  descTa: string;
  price: number;
  imageUrl: string;
  isVeg: boolean;
  spiceLevel: 'mild' | 'medium' | 'spicy';
  prepTimeMins: number;
  dailyQuantity: number;
  portionLabel: string;
  orderTiming: string;
  available: boolean;
}

export interface MenuChangeRequest {
  id: string;
  actionType: 'create' | 'update';
  targetItemId?: string;
  chefId: string;
  chefName: string;
  status: 'pending' | 'approved' | 'rejected';
  proposedData: ProposedFoodChange;
  chefNote?: string;
  reviewNote?: string;
  reviewedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CartItem {
  cartKey: string;
  foodItemId: string;
  nameEn: string;
  nameTa: string;
  unitPrice: number;
  quantity: number;
  variant?: FoodVariant;
  addons: FoodAddon[];
  imageUrl?: string;
  isVeg: boolean;
  prepTimeMins: number;
  recipeIngredients?: RecipeIngredientLink[];
}

export interface OrderItemSnapshot {
  foodItemId: string;
  nameEn: string;
  nameTa: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  variantLabel?: string;
  addonLabels?: string[];
  recipeIngredients?: RecipeIngredientLink[];
}

export interface StatusHistoryEntry {
  status: OrderStatus;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  note?: string;
}

export interface LiveTrackingSnapshot {
  lat: number;
  lng: number;
  etaMins?: number;
  statusNote?: string;
  updatedAt: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  kitchenId: string;
  fulfillmentType: FulfillmentType;
  pickupSlot?: string;
  addressSnapshot?: {
    label: string;
    addressLine: string;
    landmark?: string;
    pincode: string;
    lat: number;
    lng: number;
  };
  distanceKm?: number;
  deliveryFee: number;
  items: OrderItemSnapshot[];
  subtotal: number;
  gstAmount: number;
  discountAmount: number;
  couponCode?: string;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  status: OrderStatus;
  assignedChefId?: string;
  assignedChefName?: string;
  assignedDeliveryId?: string;
  assignedDeliveryName?: string;
  assignedDeliveryPhone?: string;
  assignedDeliveryVehicle?: string;
  liveTracking?: LiveTrackingSnapshot;
  partnerChannel?: 'direct' | 'swiggy' | 'zomato';
  specialInstructions?: string;
  qualityChecked?: boolean;
  packingVerified?: boolean;
  inventoryDeducted: boolean;
  refundReason?: string;
  statusHistory?: StatusHistoryEntry[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IngredientItem {
  id: string;
  nameEn: string;
  nameTa: string;
  category: IngredientCategory;
  unit: IngredientUnit;
  currentStock: number;
  reorderLevel: number;
  unitCost: number;
  supplierName?: string;
  expiryDate?: string;
  updatedAt?: unknown;
}

export interface InventoryTransaction {
  id: string;
  ingredientId: string;
  ingredientName: string;
  type: 'stock_in' | 'order_deduction' | 'adjustment' | 'wastage';
  quantityDelta: number;
  orderId?: string;
  notes?: string;
  performedBy: string;
  createdAt?: unknown;
}

export interface SupplierRecord {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  email?: string;
  category: string;
  gstNumber?: string;
  active: boolean;
  createdAt?: unknown;
}

export interface PurchaseOrderRecord {
  id: string;
  supplierId: string;
  supplierName: string;
  items: Array<{
    ingredientId: string;
    ingredientName: string;
    quantity: number;
    unit: string;
    unitCost: number;
  }>;
  totalAmount: number;
  status: 'draft' | 'ordered' | 'received' | 'cancelled';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExpenseRecord {
  id: string;
  category: string;
  description: string;
  amount: number;
  date: string;
  paymentMode: 'upi' | 'bank_transfer' | 'cash' | 'card';
  recordedBy: string;
  createdAt?: unknown;
}

export interface CouponRecord {
  id: string;
  code: string;
  discountType: 'percent' | 'flat';
  discountValue: number;
  minOrderValue: number;
  maxDiscount: number;
  active: boolean;
  validUntil?: string;
}

export interface ReviewRecord {
  id: string;
  orderId: string;
  itemId: string;
  itemName?: string;
  customerId: string;
  customerName: string;
  rating: number;
  tasteRating?: number;
  packingRating?: number;
  deliveryRating?: number;
  title?: string;
  comment: string;
  verifiedOrder?: boolean;
  createdAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  staffId: string;
  staffName: string;
  staffRole: UserRole;
  date: string;
  checkInTime: string;
  checkOutTime?: string;
  status: 'present' | 'checked_out' | 'absent';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AnnouncementRecord {
  id: string;
  titleEn: string;
  titleTa: string;
  bodyEn: string;
  bodyTa: string;
  priority: 'normal' | 'urgent';
  createdBy: string;
  createdAt?: unknown;
}

export interface NotificationRecord {
  id: string;
  recipientId: string;
  titleEn: string;
  titleTa: string;
  bodyEn: string;
  bodyTa: string;
  type: 'order' | 'inventory' | 'payment' | 'support' | 'kitchen';
  read: boolean;
  orderId?: string;
  createdAt?: unknown;
}

export interface SupportTicketRecord {
  id: string;
  customerId: string;
  customerName: string;
  orderId?: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  adminReply?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActivityLogRecord {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt?: unknown;
}

export interface AppSettingsRecord {
  id: string;
  gstPercent: number;
  inventoryAutoDeduct: boolean;
  codEnabled: boolean;
  onlinePaymentEnabled: boolean;
  businessName: string;
  gstin?: string;
  fssaiNumber?: string;
  supportPhone?: string;
  supportEmail?: string;
  swiggyEnabled?: boolean;
  swiggyPartnerUrl?: string;
  swiggyPartnerId?: string;
  zomatoEnabled?: boolean;
  zomatoPartnerUrl?: string;
  zomatoPartnerId?: string;
  updatedAt?: unknown;
}

export const ORDER_STATUS_SEQUENCE: OrderStatus[] = [
  'placed',
  'confirmed',
  'assigned',
  'preparing',
  'quality_check',
  'packed',
  'ready',
  'out_for_delivery',
  'delivered',
  'completed',
];

export const PICKUP_STATUS_SEQUENCE: OrderStatus[] = [
  'placed',
  'confirmed',
  'assigned',
  'preparing',
  'quality_check',
  'packed',
  'ready',
  'collected',
  'completed',
];

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

export function formatFirestoreDate(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'string') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? ts : d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  }
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  }
  return 'Just now';
}

export function calculateDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  // 1.2x urban Chennai road factor
  return Math.round(R * c * 1.2 * 10) / 10;
}
