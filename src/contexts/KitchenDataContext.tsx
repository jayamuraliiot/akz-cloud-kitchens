import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { toast } from 'sonner';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  INITIAL_CATEGORIES,
  INITIAL_CHEFS,
  INITIAL_COUPONS,
  INITIAL_FOOD_ITEMS,
  INITIAL_KITCHEN,
  INITIAL_SETTINGS,
  seedInitialKitchenData,
} from '../lib/seedData';
import { generateDocId } from '../lib/utils';
import type {
  AppSettingsRecord,
  CartItem,
  ChefProfile,
  CouponRecord,
  FoodCategory,
  FoodItem,
  KitchenBranch,
  LiveTrackingSnapshot,
  MenuChangeRequest,
  OrderRecord,
  OrderStatus,
  ReviewRecord,
  StatusHistoryEntry,
  UserRole,
} from '../types/akz';
import { useAuth } from './AuthContext';

interface KitchenDataContextValue {
  kitchen: KitchenBranch;
  settings: AppSettingsRecord;
  categories: FoodCategory[];
  /** Admin-approved food items only (safe for Customer Console display) */
  foodItems: FoodItem[];
  /** All food items in Firestore (for Admin & Chef consoles) */
  allFoodItems: FoodItem[];
  chefs: ChefProfile[];
  coupons: CouponRecord[];
  reviews: ReviewRecord[];
  catalogSeeded: boolean;
  loadingCatalog: boolean;
  cart: CartItem[];
  addToCart: (item: CartItem) => void;
  updateCartQty: (cartKey: string, delta: number) => void;
  removeFromCart: (cartKey: string) => void;
  clearCart: () => void;
  refreshCatalog: () => Promise<void>;
  initializeKitchenCatalog: () => Promise<void>;
  confirmOrderWithStockDeduction: (order: OrderRecord) => Promise<void>;
  transitionOrderStatus: (
    order: OrderRecord,
    nextStatus: OrderStatus,
    options?: {
      note?: string;
      assignedChefId?: string;
      assignedChefName?: string;
      assignedDeliveryId?: string;
      assignedDeliveryName?: string;
      assignedDeliveryPhone?: string;
      assignedDeliveryVehicle?: string;
      liveTracking?: LiveTrackingSnapshot;
      qualityChecked?: boolean;
      packingVerified?: boolean;
      paymentStatus?: OrderRecord['paymentStatus'];
      refundReason?: string;
    }
  ) => Promise<void>;
  updateOrderLiveLocation: (orderId: string, snapshot: LiveTrackingSnapshot) => Promise<void>;
  approveMenuChangeRequest: (req: MenuChangeRequest, reviewNote?: string) => Promise<void>;
  rejectMenuChangeRequest: (req: MenuChangeRequest, reviewNote: string) => Promise<void>;
  logActivity: (action: string, targetType: string, targetId: string, details: string) => Promise<void>;
  sendNotification: (params: {
    recipientId: string;
    titleEn: string;
    titleTa: string;
    bodyEn: string;
    bodyTa: string;
    type: 'order' | 'inventory' | 'payment' | 'support' | 'kitchen';
    orderId?: string;
  }) => Promise<void>;
}

const KitchenDataContext = createContext<KitchenDataContextValue | null>(null);

export const KitchenDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { profile, firebaseUser } = useAuth();
  const [kitchen, setKitchen] = useState<KitchenBranch>(INITIAL_KITCHEN);
  const [settings, setSettings] = useState<AppSettingsRecord>(INITIAL_SETTINGS);
  const [categories, setCategories] = useState<FoodCategory[]>(INITIAL_CATEGORIES);
  const [allFoodItems, setAllFoodItems] = useState<FoodItem[]>(INITIAL_FOOD_ITEMS);
  const [chefs, setChefs] = useState<ChefProfile[]>(INITIAL_CHEFS);
  const [coupons, setCoupons] = useState<CouponRecord[]>(INITIAL_COUPONS);
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [catalogSeeded, setCatalogSeeded] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [cart, setCart] = useState<CartItem[]>([]);

  // Strict Customer Console filter: only Admin-approved dishes appear to customers
  const foodItems = useMemo(
    () => allFoodItems.filter((item) => !item.approvalStatus || item.approvalStatus === 'approved'),
    [allFoodItems]
  );

  const refreshCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const [kSnap, cSnap, fSnap, chSnap, cpSnap, sSnap, rSnap] = await Promise.all([
        getDocs(query(collection(db, 'kitchens'), limit(10))),
        getDocs(query(collection(db, 'food_categories'), orderBy('sortOrder', 'asc'), limit(30))),
        getDocs(query(collection(db, 'food_items'), limit(100))),
        getDocs(query(collection(db, 'chefs'), limit(50))),
        getDocs(query(collection(db, 'coupons'), limit(30))),
        getDocs(query(collection(db, 'app_settings'), limit(5))),
        getDocs(query(collection(db, 'reviews'), orderBy('createdAt', 'desc'), limit(80))),
      ]);

      if (!kSnap.empty) {
        const first = kSnap.docs[0];
        const loaded = { id: first.id, ...(first.data() as Omit<KitchenBranch, 'id'>) };
        if (loaded.address?.includes('Anna Nagar')) {
          const updatedKitchen: KitchenBranch = {
            ...loaded,
            nameEn: INITIAL_KITCHEN.nameEn,
            nameTa: INITIAL_KITCHEN.nameTa,
            address: INITIAL_KITCHEN.address,
            phone: INITIAL_KITCHEN.phone,
            lat: INITIAL_KITCHEN.lat,
            lng: INITIAL_KITCHEN.lng,
          };
          setKitchen(updatedKitchen);
          if (profile?.role === 'super_admin') {
            updateDoc(doc(db, 'kitchens', first.id), {
              nameEn: INITIAL_KITCHEN.nameEn,
              nameTa: INITIAL_KITCHEN.nameTa,
              address: INITIAL_KITCHEN.address,
              phone: INITIAL_KITCHEN.phone,
              lat: INITIAL_KITCHEN.lat,
              lng: INITIAL_KITCHEN.lng,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        } else {
          setKitchen(loaded);
        }
        setCatalogSeeded(true);
      } else {
        setCatalogSeeded(false);
      }

      if (!cSnap.empty) {
        setCategories(cSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FoodCategory, 'id'>) })));
      }
      if (!fSnap.empty) {
        setAllFoodItems(fSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FoodItem, 'id'>) })));
      }
      if (!chSnap.empty) {
        setChefs(chSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChefProfile, 'id'>) })));
      } else {
        setChefs(INITIAL_CHEFS);
      }
      if (!cpSnap.empty) {
        setCoupons(cpSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CouponRecord, 'id'>) })));
      }
      if (!sSnap.empty) {
        const first = sSnap.docs[0];
        const loadedSettings = first.data() as Omit<AppSettingsRecord, 'id'>;
        setSettings({
          ...INITIAL_SETTINGS,
          ...loadedSettings,
          id: first.id,
        });
      }
      setReviews(rSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReviewRecord, 'id'>) })));
    } catch (error) {
      console.error('Catalog read error:', error);
    } finally {
      setLoadingCatalog(false);
    }
  }, [profile?.role]);

  useEffect(() => {
    refreshCatalog();
  }, [refreshCatalog]);

  const initializeKitchenCatalog = useCallback(async () => {
    await seedInitialKitchenData();
    await refreshCatalog();
    toast.success('AKZ Cloud Kitchens catalog, chefs, delivery partners, and FSSAI/GST settings initialized.');
  }, [refreshCatalog]);

  const addToCart = useCallback((item: CartItem) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.cartKey === item.cartKey);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + item.quantity };
        return copy;
      }
      return [...prev, item];
    });
  }, []);

  const updateCartQty = useCallback((cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.cartKey === cartKey ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  }, []);

  const removeFromCart = useCallback((cartKey: string) => {
    setCart((prev) => prev.filter((c) => c.cartKey !== cartKey));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const logActivity = useCallback(
    async (action: string, targetType: string, targetId: string, details: string) => {
      if (!firebaseUser || !profile) return;
      if (profile.role === 'customer') return;
      const logId = generateDocId('log');
      try {
        await setDoc(doc(db, 'activity_logs', logId), {
          actorId: firebaseUser.uid,
          actorEmail: profile.email,
          actorRole: profile.role,
          action: action.slice(0, 120),
          targetType: targetType.slice(0, 60),
          targetId: targetId.slice(0, 128),
          details: details.slice(0, 500),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Failed to write activity log:', err);
      }
    },
    [firebaseUser, profile]
  );

  const sendNotification = useCallback(
    async (params: {
      recipientId: string;
      titleEn: string;
      titleTa: string;
      bodyEn: string;
      bodyTa: string;
      type: 'order' | 'inventory' | 'payment' | 'support' | 'kitchen';
      orderId?: string;
    }) => {
      const notifId = generateDocId('ntf');
      try {
        await setDoc(doc(db, 'notifications', notifId), {
          recipientId: params.recipientId,
          titleEn: params.titleEn.slice(0, 140),
          titleTa: params.titleTa.slice(0, 180),
          bodyEn: params.bodyEn.slice(0, 400),
          bodyTa: params.bodyTa.slice(0, 500),
          type: params.type,
          read: false,
          ...(params.orderId ? { orderId: params.orderId } : {}),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Notification write skipped:', err);
      }
    },
    []
  );

  // Transaction-safe order confirmation & duplicate-proof recipe ingredient deduction
  const confirmOrderWithStockDeduction = useCallback(
    async (order: OrderRecord) => {
      if (!profile) return;
      const orderRef = doc(db, 'orders', order.id);

      const consumption: Record<string, { qty: number; name: string }> = {};
      for (const line of order.items) {
        const recipe = line.recipeIngredients || [];
        for (const req of recipe) {
          const prev = consumption[req.ingredientId]?.qty || 0;
          consumption[req.ingredientId] = {
            qty: Number((prev + req.quantityPerOrder * line.quantity).toFixed(3)),
            name: req.ingredientNameEn,
          };
        }
      }

      const ingIds = Object.keys(consumption);
      const historyEntry: StatusHistoryEntry = {
        status: 'confirmed',
        timestamp: new Date().toISOString(),
        actorName: profile.displayName,
        actorRole: profile.role as UserRole,
        note: settings.inventoryAutoDeduct
          ? 'Order confirmed and linked recipe ingredients deducted atomically.'
          : 'Order confirmed by kitchen.',
      };

      try {
        await runTransaction(db, async (tx) => {
          const orderSnap = await tx.get(orderRef);
          if (!orderSnap.exists()) throw new Error('Order no longer exists.');
          const latest = orderSnap.data() as OrderRecord;

          const shouldDeduct = settings.inventoryAutoDeduct && !latest.inventoryDeducted && ingIds.length > 0;
          const ingSnaps = shouldDeduct
            ? await Promise.all(ingIds.map((id) => tx.get(doc(db, 'ingredients', id))))
            : [];

          if (shouldDeduct) {
            ingSnaps.forEach((snap, idx) => {
              if (!snap.exists()) return;
              const ingId = ingIds[idx];
              const current = Number(snap.data().currentStock || 0);
              const deduct = consumption[ingId].qty;
              const nextStock = Math.max(0, Number((current - deduct).toFixed(3)));
              tx.update(doc(db, 'ingredients', ingId), {
                currentStock: nextStock,
                updatedAt: serverTimestamp(),
              });
              const txLogId = generateDocId('invtx');
              tx.set(doc(db, 'inventory_transactions', txLogId), {
                ingredientId: ingId,
                ingredientName: consumption[ingId].name,
                type: 'order_deduction',
                quantityDelta: -deduct,
                orderId: order.id,
                notes: `Auto-deducted for ${order.orderNumber}`,
                performedBy: profile.displayName,
                createdAt: serverTimestamp(),
              });
            });
          }

          const existingHistory = Array.isArray(latest.statusHistory) ? latest.statusHistory : [];
          tx.update(orderRef, {
            status: 'confirmed',
            inventoryDeducted: shouldDeduct ? true : latest.inventoryDeducted,
            statusHistory: [...existingHistory, historyEntry].slice(-30),
            updatedAt: serverTimestamp(),
          });
        });

        await sendNotification({
          recipientId: order.customerId,
          titleEn: `Order ${order.orderNumber} Confirmed`,
          titleTa: `ஆர்டர் ${order.orderNumber} உறுதிசெய்யப்பட்டது`,
          bodyEn: 'AKZ Cloud Kitchen has confirmed your order and reserved fresh ingredients.',
          bodyTa: 'AKZ கிளவுட் கிச்சன் உங்கள் ஆர்டரை உறுதிசெய்து சமையலுக்கு தயாராகி வருகிறது.',
          type: 'order',
          orderId: order.id,
        });

        await logActivity(
          'order_confirmed_stock_deducted',
          'order',
          order.id,
          `Confirmed ${order.orderNumber} with atomic recipe deduction`
        );
        toast.success(`Order ${order.orderNumber} confirmed.`);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
      }
    },
    [profile, settings.inventoryAutoDeduct, sendNotification, logActivity]
  );

  const transitionOrderStatus = useCallback(
    async (
      order: OrderRecord,
      nextStatus: OrderStatus,
      options?: {
        note?: string;
        assignedChefId?: string;
        assignedChefName?: string;
        assignedDeliveryId?: string;
        assignedDeliveryName?: string;
        assignedDeliveryPhone?: string;
        assignedDeliveryVehicle?: string;
        liveTracking?: LiveTrackingSnapshot;
        qualityChecked?: boolean;
        packingVerified?: boolean;
        paymentStatus?: OrderRecord['paymentStatus'];
        refundReason?: string;
      }
    ) => {
      if (!profile) return;
      const historyEntry: StatusHistoryEntry = {
        status: nextStatus,
        timestamp: new Date().toISOString(),
        actorName: profile.displayName,
        actorRole: profile.role,
        ...(options?.note ? { note: options.note } : {}),
      };
      const existingHistory = Array.isArray(order.statusHistory) ? order.statusHistory : [];
      const payload: Record<string, unknown> = {
        status: nextStatus,
        statusHistory: [...existingHistory, historyEntry].slice(-30),
        updatedAt: serverTimestamp(),
      };
      if (options?.assignedChefId !== undefined) payload.assignedChefId = options.assignedChefId;
      if (options?.assignedChefName !== undefined) payload.assignedChefName = options.assignedChefName;
      if (options?.assignedDeliveryId !== undefined) payload.assignedDeliveryId = options.assignedDeliveryId;
      if (options?.assignedDeliveryName !== undefined) payload.assignedDeliveryName = options.assignedDeliveryName;
      if (options?.assignedDeliveryPhone !== undefined) payload.assignedDeliveryPhone = options.assignedDeliveryPhone;
      if (options?.assignedDeliveryVehicle !== undefined) payload.assignedDeliveryVehicle = options.assignedDeliveryVehicle;
      if (options?.liveTracking !== undefined) payload.liveTracking = options.liveTracking;
      if (options?.qualityChecked !== undefined) payload.qualityChecked = options.qualityChecked;
      if (options?.packingVerified !== undefined) payload.packingVerified = options.packingVerified;
      if (options?.paymentStatus !== undefined) payload.paymentStatus = options.paymentStatus;
      if (options?.refundReason !== undefined) payload.refundReason = options.refundReason;

      try {
        await updateDoc(doc(db, 'orders', order.id), payload);

        await sendNotification({
          recipientId: order.customerId,
          titleEn: `Order ${order.orderNumber}: ${nextStatus.replace(/_/g, ' ')}`,
          titleTa: `ஆர்டர் ${order.orderNumber}: நிலை புதுப்பிப்பு`,
          bodyEn: options?.note || `Your order status is now ${nextStatus.replace(/_/g, ' ')}.`,
          bodyTa: options?.note || `உங்கள் ஆர்டர் நிலை இப்போது புதுப்பிக்கப்பட்டுள்ளது.`,
          type: 'order',
          orderId: order.id,
        });

        await logActivity(
          `order_status_${nextStatus}`,
          'order',
          order.id,
          `${order.orderNumber} moved from ${order.status} to ${nextStatus}`
        );

        toast.success(`Order ${order.orderNumber} updated to ${nextStatus.replace(/_/g, ' ')}`);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
      }
    },
    [profile, sendNotification, logActivity]
  );

  const updateOrderLiveLocation = useCallback(async (orderId: string, snapshot: LiveTrackingSnapshot) => {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        liveTracking: snapshot,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
    }
  }, []);

  // Admin-only final approval gate: publishes chef's proposed dish changes to live customer food_items
  const approveMenuChangeRequest = useCallback(
    async (req: MenuChangeRequest, reviewNote?: string) => {
      if (!profile) return;
      const batch = writeBatch(db);
      const targetId = req.actionType === 'update' && req.targetItemId ? req.targetItemId : generateDocId('item');
      const existingItem = allFoodItems.find((f) => f.id === targetId);
      const p = req.proposedData;

      const foodPayload: Record<string, unknown> = {
        categoryId: p.categoryId,
        nameEn: p.nameEn,
        nameTa: p.nameTa,
        descEn: p.descEn,
        descTa: p.descTa,
        price: Number(p.price),
        imageUrl: p.imageUrl || existingItem?.imageUrl || '',
        isVeg: Boolean(p.isVeg),
        spiceLevel: p.spiceLevel,
        prepTimeMins: Number(p.prepTimeMins),
        dailyQuantity: Number(p.dailyQuantity),
        portionLabel: p.portionLabel,
        orderTiming: p.orderTiming,
        available: Boolean(p.available),
        chefId: existingItem?.chefId || req.chefId,
        chefName: existingItem?.chefName || req.chefName,
        approvalStatus: 'approved',
        approvedBy: profile.displayName,
        featured: existingItem?.featured ?? false,
        ratingAvg: existingItem?.ratingAvg ?? 4.8,
        ratingCount: existingItem?.ratingCount ?? 0,
        updatedAt: serverTimestamp(),
      };
      if (existingItem?.variants) foodPayload.variants = existingItem.variants;
      if (existingItem?.addons) foodPayload.addons = existingItem.addons;
      if (existingItem?.recipeStepsEn) foodPayload.recipeStepsEn = existingItem.recipeStepsEn;
      if (existingItem?.recipeStepsTa) foodPayload.recipeStepsTa = existingItem.recipeStepsTa;
      if (existingItem?.recipeIngredients) foodPayload.recipeIngredients = existingItem.recipeIngredients;

      batch.set(doc(db, 'food_items', targetId), foodPayload);
      batch.update(doc(db, 'menu_change_requests', req.id), {
        status: 'approved',
        targetItemId: targetId,
        reviewedBy: profile.displayName,
        reviewNote: (reviewNote || 'Approved and published to Customer Console.').slice(0, 400),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        await sendNotification({
          recipientId: req.chefId,
          titleEn: `Menu Change Approved: ${p.nameEn}`,
          titleTa: `உணவு மாற்றம் அங்கீகரிக்கப்பட்டது: ${p.nameTa}`,
          bodyEn: `Admin approved your change for ${p.nameEn}. Customers can now view it live.`,
          bodyTa: `நிர்வாகி உங்கள் மாற்றத்தை அங்கீகரித்துள்ளார். வாடிக்கையாளர்கள் இப்போது காணலாம்.`,
          type: 'kitchen',
        });
        await logActivity('chef_menu_approved', 'menu_change_request', req.id, `Approved ${p.nameEn} from ${req.chefName}`);
        await refreshCatalog();
        toast.success(`Approved "${p.nameEn}" — now live in Customer Console!`);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `menu_change_requests/${req.id}`);
      }
    },
    [profile, allFoodItems, sendNotification, logActivity, refreshCatalog]
  );

  const rejectMenuChangeRequest = useCallback(
    async (req: MenuChangeRequest, reviewNote: string) => {
      if (!profile) return;
      try {
        await updateDoc(doc(db, 'menu_change_requests', req.id), {
          status: 'rejected',
          reviewedBy: profile.displayName,
          reviewNote: (reviewNote || 'Revision requested by Admin.').slice(0, 400),
          updatedAt: serverTimestamp(),
        });
        await sendNotification({
          recipientId: req.chefId,
          titleEn: `Menu Change Rejected: ${req.proposedData.nameEn}`,
          titleTa: `உணவு மாற்றம் நிராகரிக்கப்பட்டது: ${req.proposedData.nameTa}`,
          bodyEn: reviewNote || 'Please review Admin feedback and resubmit.',
          bodyTa: reviewNote || 'நிர்வாகி குறிப்பை பார்த்து மீண்டும் அனுப்பவும்.',
          type: 'kitchen',
        });
        await logActivity('chef_menu_rejected', 'menu_change_request', req.id, `Rejected ${req.proposedData.nameEn}`);
        toast.info(`Rejected "${req.proposedData.nameEn}". Customer menu unchanged.`);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `menu_change_requests/${req.id}`);
      }
    },
    [profile, sendNotification, logActivity]
  );

  return (
    <KitchenDataContext.Provider
      value={{
        kitchen,
        settings,
        categories,
        foodItems,
        allFoodItems,
        chefs,
        coupons,
        reviews,
        catalogSeeded,
        loadingCatalog,
        cart,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        refreshCatalog,
        initializeKitchenCatalog,
        confirmOrderWithStockDeduction,
        transitionOrderStatus,
        updateOrderLiveLocation,
        approveMenuChangeRequest,
        rejectMenuChangeRequest,
        logActivity,
        sendNotification,
      }}
    >
      {children}
    </KitchenDataContext.Provider>
  );
};

export function useKitchenData() {
  const ctx = useContext(KitchenDataContext);
  if (!ctx) throw new Error('useKitchenData must be used inside KitchenDataProvider');
  return ctx;
}

export async function fetchOrdersByCustomer(uid: string): Promise<OrderRecord[]> {
  try {
    const q = query(
      collection(db, 'orders'),
      where('customerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }));
  } catch (error) {
    try {
      const qFallback = query(collection(db, 'orders'), where('customerId', '==', uid), limit(50));
      const snap = await getDocs(qFallback);
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }));
    } catch (innerErr) {
      handleFirestoreError(innerErr, OperationType.LIST, 'orders');
    }
  }
}
