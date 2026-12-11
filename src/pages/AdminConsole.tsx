import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Bike,
  BookOpen,
  Camera,
  CheckCircle2,
  ChefHat,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Database,
  ExternalLink,
  Globe,
  IndianRupee,
  MapPin,
  MessageSquare,
  Package,
  Pencil,
  Phone,
  Plus,
  Settings,
  ShieldCheck,
  Trash2,
  Truck,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { LiveOrderTrackingMap } from '../components/maps/LiveOrderTrackingMap';
import { Button, Input, Modal, Select, Textarea } from '../components/ui/primitives';
import { useAuth } from '../contexts/AuthContext';
import { useKitchenData } from '../contexts/KitchenDataContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressDishImage, isSafeImageUrl } from '../lib/imageUtils';
import { generateDocId } from '../lib/utils';
import {
  formatFirestoreDate,
  formatINR,
  type DeliveryPartnerProfile,
  type FoodItem,
  type IngredientCategory,
  type IngredientItem,
  type IngredientUnit,
  type MenuChangeRequest,
  type OrderRecord,
  type SupportTicketRecord,
  type UserProfile,
  type UserRole,
} from '../types/akz';

type AdminTab = 'orders' | 'approvals' | 'menu' | 'staff' | 'settings';

export const AdminConsole: React.FC = () => {
  const { firebaseUser, profile, authReady, activeLanguage, setLanguage, openAuthModal, hasRole } =
    useAuth();
  const {
    kitchen,
    settings,
    categories,
    allFoodItems,
    chefs,
    catalogSeeded,
    refreshCatalog,
    initializeKitchenCatalog,
    confirmOrderWithStockDeduction,
    transitionOrderStatus,
    approveMenuChangeRequest,
    rejectMenuChangeRequest,
    logActivity,
  } = useKitchenData();

  const [tab, setTab] = useState<AdminTab>('orders');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [changeRequests, setChangeRequests] = useState<MenuChangeRequest[]>([]);
  const [deliveryPartners, setDeliveryPartners] = useState<DeliveryPartnerProfile[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [ingredients, setIngredients] = useState<IngredientItem[]>([]);
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);

  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Add / Edit Dish Modal
  const [dishModalOpen, setDishModalOpen] = useState(false);
  const [editingDishId, setEditingDishId] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [dishForm, setDishForm] = useState({
    categoryId: 'cat_meals',
    nameEn: '',
    nameTa: '',
    descEn: '',
    descTa: '',
    price: '160',
    imageUrl: '',
    isVeg: true,
    spiceLevel: 'medium' as 'mild' | 'medium' | 'spicy',
    prepTimeMins: '20',
    dailyQuantity: '25',
    portionLabel: '1 Meal Box',
    orderTiming: '08:00 AM - 09:30 PM',
    chefId: 'chef_meena',
  });

  // Add Delivery Partner Modal
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [partnerForm, setPartnerForm] = useState({
    name: '',
    phone: '+91 ',
    vehicleType: 'scooter' as DeliveryPartnerProfile['vehicleType'],
    vehicleNumber: 'TN 01 ',
  });

  // Add Chef Modal
  const [chefModalOpen, setChefModalOpen] = useState(false);
  const [chefForm, setChefForm] = useState({
    nameEn: '',
    nameTa: '',
    specialtyEn: '',
    specialtyTa: '',
    bioEn: '',
    kitchenArea: 'Kilpauk, Chennai',
    lat: '13.0815',
    lng: '80.2412',
    openTiming: '08:00 AM - 09:00 PM',
    fssaiNumber: settings.fssaiNumber || '12424002001847',
    experienceYears: '6',
  });

  // Stock Update Modal
  const [stockModalIng, setStockModalIng] = useState<IngredientItem | null>(null);
  const [stockTxType, setStockTxType] = useState<'stock_in' | 'wastage'>('stock_in');
  const [stockQty, setStockQty] = useState('');
  const [stockNotes, setStockNotes] = useState('');

  // Add Ingredient Modal
  const [newIngOpen, setNewIngOpen] = useState(false);
  const [newIng, setNewIng] = useState({
    nameEn: '',
    nameTa: '',
    category: 'vegetables' as IngredientCategory,
    unit: 'kg' as IngredientUnit,
    currentStock: '5',
    reorderLevel: '2',
    unitCost: '80',
  });

  // Kitchen settings form
  const [kitchenForm, setKitchenForm] = useState({
    isOpen: kitchen.isOpen,
    address: kitchen.address,
    phone: kitchen.phone || '+91 98845 27447',
    openHours: kitchen.openHours || '07:00 AM - 10:00 PM',
    serviceableRadiusKm: String(kitchen.serviceableRadiusKm),
    baseDeliveryFee: String(kitchen.baseDeliveryFee),
    freeDeliveryAbove: String(kitchen.freeDeliveryAbove ?? 499),
  });

  // Compliance & Swiggy/Zomato settings form
  const [complianceForm, setComplianceForm] = useState({
    businessName: settings.businessName || 'AKZ Cloud Kitchens',
    fssaiNumber: settings.fssaiNumber || '12424002001847',
    gstin: settings.gstin || '33AAICA9821K1Z5',
    gstPercent: String(settings.gstPercent ?? 5),
    supportPhone: settings.supportPhone || '+91 98845 27447',
    supportEmail: settings.supportEmail || 'care@akzcloudkitchens.in',
    swiggyEnabled: settings.swiggyEnabled ?? true,
    swiggyPartnerId: settings.swiggyPartnerId || 'SWG-AKZ-600010',
    swiggyPartnerUrl: settings.swiggyPartnerUrl || 'https://www.swiggy.com/city/chennai',
    zomatoEnabled: settings.zomatoEnabled ?? true,
    zomatoPartnerId: settings.zomatoPartnerId || 'ZMT-AKZ-600010',
    zomatoPartnerUrl: settings.zomatoPartnerUrl || 'https://www.zomato.com/chennai',
  });

  const [replyMap, setReplyMap] = useState<Record<string, string>>({});

  useEffect(() => {
    setKitchenForm({
      isOpen: kitchen.isOpen,
      address: kitchen.address,
      phone: kitchen.phone || '+91 98845 27447',
      openHours: kitchen.openHours || '07:00 AM - 10:00 PM',
      serviceableRadiusKm: String(kitchen.serviceableRadiusKm),
      baseDeliveryFee: String(kitchen.baseDeliveryFee),
      freeDeliveryAbove: String(kitchen.freeDeliveryAbove ?? 499),
    });
  }, [kitchen]);

  useEffect(() => {
    setComplianceForm({
      businessName: settings.businessName || 'AKZ Cloud Kitchens',
      fssaiNumber: settings.fssaiNumber || '12424002001847',
      gstin: settings.gstin || '33AAICA9821K1Z5',
      gstPercent: String(settings.gstPercent ?? 5),
      supportPhone: settings.supportPhone || '+91 98845 27447',
      supportEmail: settings.supportEmail || 'care@akzcloudkitchens.in',
      swiggyEnabled: settings.swiggyEnabled ?? true,
      swiggyPartnerId: settings.swiggyPartnerId || 'SWG-AKZ-600010',
      swiggyPartnerUrl: settings.swiggyPartnerUrl || 'https://www.swiggy.com/city/chennai',
      zomatoEnabled: settings.zomatoEnabled ?? true,
      zomatoPartnerId: settings.zomatoPartnerId || 'ZMT-AKZ-600010',
      zomatoPartnerUrl: settings.zomatoPartnerUrl || 'https://www.zomato.com/chennai',
    });
  }, [settings]);

  const canAccess = hasRole(['super_admin', 'kitchen_manager']);

  useEffect(() => {
    if (!authReady || !firebaseUser || !canAccess) return;

    const sortDesc = <T extends { createdAt?: unknown }>(rows: T[]) =>
      rows.sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        return tb - ta;
      });

    const unsubs = [
      onSnapshot(
        query(collection(db, 'orders'), limit(100)),
        (snap) =>
          setOrders(sortDesc(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) })))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
      ),
      onSnapshot(
        query(collection(db, 'menu_change_requests'), limit(100)),
        (snap) =>
          setChangeRequests(
            sortDesc(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MenuChangeRequest, 'id'>) })))
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'menu_change_requests')
      ),
      onSnapshot(
        query(collection(db, 'delivery_partners'), limit(50)),
        (snap) =>
          setDeliveryPartners(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryPartnerProfile, 'id'>) }))
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'delivery_partners')
      ),
      onSnapshot(
        query(collection(db, 'users'), limit(100)),
        (snap) => setUsersList(snap.docs.map((d) => ({ ...(d.data() as UserProfile), uid: d.id }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      ),
      onSnapshot(
        query(collection(db, 'ingredients'), limit(100)),
        (snap) => setIngredients(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<IngredientItem, 'id'>) }))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'ingredients')
      ),
      onSnapshot(
        query(collection(db, 'support_tickets'), limit(50)),
        (snap) =>
          setTickets(
            sortDesc(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicketRecord, 'id'>) })))
          ),
        (err) => handleFirestoreError(err, OperationType.LIST, 'support_tickets')
      ),
    ];

    return () => unsubs.forEach((u) => u());
  }, [authReady, firebaseUser, canAccess]);

  const activeOrders = useMemo(
    () => orders.filter((o) => !['completed', 'delivered', 'collected', 'cancelled'].includes(o.status)),
    [orders]
  );

  const completedOrders = useMemo(
    () => orders.filter((o) => ['completed', 'delivered', 'collected'].includes(o.status)),
    [orders]
  );

  const pendingRequests = useMemo(
    () => changeRequests.filter((r) => r.status === 'pending'),
    [changeRequests]
  );

  const reviewedRequests = useMemo(
    () => changeRequests.filter((r) => r.status !== 'pending'),
    [changeRequests]
  );

  const summary = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const nonCancelled = orders.filter((o) => o.status !== 'cancelled');
    const todayCount = orders.filter((o) => {
      const sec = (o.createdAt as { seconds?: number } | undefined)?.seconds;
      return sec ? new Date(sec * 1000).toISOString().slice(0, 10) === todayIso : false;
    }).length;
    const revenue = nonCancelled.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
    const gstCollected = nonCancelled.reduce((s, o) => s + Number(o.gstAmount || 0), 0);
    const lowStock = ingredients.filter((i) => i.currentStock <= i.reorderLevel);
    return { todayCount, revenue, gstCollected, lowStock };
  }, [orders, ingredients]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await initializeKitchenCatalog();
    } finally {
      setSeeding(false);
    }
  };

  const runOrderAction = async (order: OrderRecord, action: () => Promise<void>) => {
    setBusyOrderId(order.id);
    try {
      await action();
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleAssignDeliveryPartner = async (order: OrderRecord, partnerId: string) => {
    const partner = deliveryPartners.find((p) => p.id === partnerId);
    if (!partner) return;
    await runOrderAction(order, async () => {
      await transitionOrderStatus(order, order.status, {
        assignedDeliveryId: partner.uid,
        assignedDeliveryName: partner.name,
        assignedDeliveryPhone: partner.phone,
        assignedDeliveryVehicle: `${partner.vehicleType.replace('_', ' ')} (${partner.vehicleNumber})`,
        note: `Delivery partner ${partner.name} (${partner.phone}) assigned by Admin`,
      });
    });
  };

  const handleApproveRequest = async (req: MenuChangeRequest) => {
    setBusyRequestId(req.id);
    try {
      await approveMenuChangeRequest(req, reviewNotes[req.id]);
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleRejectRequest = async (req: MenuChangeRequest) => {
    setBusyRequestId(req.id);
    try {
      await rejectMenuChangeRequest(req, reviewNotes[req.id] || 'Please adjust pricing/details and resubmit.');
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleToggleDish = async (dish: FoodItem) => {
    try {
      await updateDoc(doc(db, 'food_items', dish.id), {
        available: !dish.available,
        updatedAt: serverTimestamp(),
      });
      await refreshCatalog();
      toast.success(
        `${activeLanguage === 'ta' ? dish.nameTa : dish.nameEn} — ${!dish.available ? 'Available' : 'Sold Out'}`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `food_items/${dish.id}`);
    }
  };

  const openAddDishModal = () => {
    setEditingDishId(null);
    setDishForm({
      categoryId: categories[0]?.id || 'cat_meals',
      nameEn: '',
      nameTa: '',
      descEn: '',
      descTa: '',
      price: '160',
      imageUrl: '',
      isVeg: true,
      spiceLevel: 'medium',
      prepTimeMins: '20',
      dailyQuantity: '25',
      portionLabel: '1 Meal Box',
      orderTiming: '08:00 AM - 09:30 PM',
      chefId: chefs[0]?.id || 'chef_meena',
    });
    setDishModalOpen(true);
  };

  const openEditDishModal = (dish: FoodItem) => {
    setEditingDishId(dish.id);
    setDishForm({
      categoryId: dish.categoryId || categories[0]?.id || 'cat_meals',
      nameEn: dish.nameEn,
      nameTa: dish.nameTa,
      descEn: dish.descEn,
      descTa: dish.descTa,
      price: String(dish.price),
      imageUrl: dish.imageUrl || '',
      isVeg: dish.isVeg,
      spiceLevel: dish.spiceLevel,
      prepTimeMins: String(dish.prepTimeMins),
      dailyQuantity: String(dish.dailyQuantity ?? 25),
      portionLabel: dish.portionLabel || '1 Serving',
      orderTiming: dish.orderTiming || '08:00 AM - 09:30 PM',
      chefId: dish.chefId || chefs[0]?.id || 'chef_meena',
    });
    setDishModalOpen(true);
  };

  const handleDishImageFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please select a JPG, PNG, or WebP image file.');
      return;
    }
    setUploadingImage(true);
    try {
      const compressed = await compressDishImage(file);
      setDishForm((prev) => ({ ...prev, imageUrl: compressed }));
      toast.success('Photo ready! Click Save to publish.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to process image.');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleSaveDish = async (e: React.FormEvent) => {
    e.preventDefault();
    const price = Number(dishForm.price);
    const prepTimeMins = Number(dishForm.prepTimeMins);
    const dailyQuantity = Number(dishForm.dailyQuantity);
    if (!dishForm.nameEn.trim() || !dishForm.nameTa.trim() || !dishForm.descEn.trim() || Number.isNaN(price)) {
      toast.error('Please enter dish name (English & Tamil), description, and price.');
      return;
    }
    const trimmedUrl = dishForm.imageUrl.trim();
    if (trimmedUrl && !isSafeImageUrl(trimmedUrl)) {
      toast.error('Use an uploaded photo or a valid https:// image URL.');
      return;
    }
    const finalImageUrl = trimmedUrl || '/src/assets/images/dish_mini_tiffin_combo_1796661010936.jpg';
    const selectedChef = chefs.find((c) => c.id === dishForm.chefId);

    const commonPayload = {
      categoryId: dishForm.categoryId || categories[0]?.id || 'cat_meals',
      nameEn: dishForm.nameEn.trim(),
      nameTa: dishForm.nameTa.trim(),
      descEn: dishForm.descEn.trim(),
      descTa: dishForm.descTa.trim() || dishForm.descEn.trim(),
      price: Math.max(0, price),
      imageUrl: finalImageUrl,
      isVeg: dishForm.isVeg,
      spiceLevel: dishForm.spiceLevel,
      prepTimeMins: Math.max(5, Math.min(240, prepTimeMins || 20)),
      dailyQuantity: Math.max(0, Math.min(5000, dailyQuantity || 25)),
      portionLabel: dishForm.portionLabel.trim() || '1 Serving',
      orderTiming: dishForm.orderTiming.trim() || '08:00 AM - 09:30 PM',
      chefId: selectedChef?.id || dishForm.chefId,
      chefName: selectedChef?.nameEn || 'AKZ Chef',
      approvalStatus: 'approved' as const,
      approvedBy: profile?.displayName || 'Admin',
      updatedAt: serverTimestamp(),
    };

    if (editingDishId) {
      try {
        await updateDoc(doc(db, 'food_items', editingDishId), commonPayload);
        await refreshCatalog();
        setDishModalOpen(false);
        setEditingDishId(null);
        toast.success('Dish updated and live in Customer Console.');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `food_items/${editingDishId}`);
      }
      return;
    }

    const id = generateDocId('dish');
    try {
      await setDoc(doc(db, 'food_items', id), {
        ...commonPayload,
        available: true,
        featured: false,
        ratingAvg: 4.8,
        ratingCount: 1,
        variants: [],
        addons: [],
        recipeStepsEn: ['Prepare fresh spices and cook to order in AKZ Cloud Kitchen.'],
        recipeStepsTa: ['புதிய மசாலாவுடன் AKZ சமையலறையில் சுடச்சுட தயாரிக்கவும்.'],
        recipeIngredients: [],
      });
      await refreshCatalog();
      setDishModalOpen(false);
      toast.success('New dish published to Customer Console.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `food_items/${id}`);
    }
  };

  const handleDeleteDish = async (dish: FoodItem) => {
    try {
      await deleteDoc(doc(db, 'food_items', dish.id));
      await refreshCatalog();
      toast.success(`Removed ${dish.nameEn}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `food_items/${dish.id}`);
    }
  };

  const handleUpdateUserRole = async (userRow: UserProfile, nextRole: UserRole) => {
    try {
      await updateDoc(doc(db, 'users', userRow.uid), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      await logActivity('admin_role_updated', 'user', userRow.uid, `Set ${userRow.email} role to ${nextRole}`);
      toast.success(`${userRow.displayName} is now ${nextRole.replace('_', ' ')}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${userRow.uid}`);
    }
  };

  const handleAddDeliveryPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partnerForm.name.trim() || partnerForm.phone.trim().length < 7) {
      toast.error('Enter partner name and valid phone number.');
      return;
    }
    const id = generateDocId('dp');
    try {
      await setDoc(doc(db, 'delivery_partners', id), {
        uid: id,
        name: partnerForm.name.trim(),
        phone: partnerForm.phone.trim(),
        vehicleType: partnerForm.vehicleType,
        vehicleNumber: partnerForm.vehicleNumber.trim() || 'TN 01 AK 0001',
        isAvailable: true,
        currentLat: kitchen.lat,
        currentLng: kitchen.lng,
        updatedAt: serverTimestamp(),
      });
      setPartnerModalOpen(false);
      setPartnerForm({ name: '', phone: '+91 ', vehicleType: 'scooter', vehicleNumber: 'TN 01 ' });
      toast.success('Delivery partner added and shared with Chef & Admin Consoles.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `delivery_partners/${id}`);
    }
  };

  const handleToggleChefAvailability = async (chefId: string, current: boolean) => {
    try {
      await updateDoc(doc(db, 'chefs', chefId), {
        available: !current,
        updatedAt: serverTimestamp(),
      });
      await refreshCatalog();
      toast.success(!current ? 'Chef marked available within 12 km' : 'Chef marked offline');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `chefs/${chefId}`);
    }
  };

  const handleAddChef = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chefForm.nameEn.trim() || !chefForm.kitchenArea.trim()) {
      toast.error('Enter chef name and Chennai area.');
      return;
    }
    const id = generateDocId('chef');
    try {
      await setDoc(doc(db, 'chefs', id), {
        nameEn: chefForm.nameEn.trim(),
        nameTa: chefForm.nameTa.trim() || chefForm.nameEn.trim(),
        specialtyEn: chefForm.specialtyEn.trim() || 'Traditional Tamil Meals',
        specialtyTa: chefForm.specialtyTa.trim() || chefForm.specialtyEn.trim() || 'தமிழ் வீட்டு உணவுகள்',
        bioEn: chefForm.bioEn.trim() || 'Verified AKZ Cloud Kitchen homestyle chef.',
        bioTa: chefForm.bioEn.trim() || 'அங்கீகரிக்கப்பட்ட AKZ சமையல்காரர்.',
        kitchenArea: chefForm.kitchenArea.trim(),
        lat: Number(chefForm.lat) || kitchen.lat,
        lng: Number(chefForm.lng) || kitchen.lng,
        openTiming: chefForm.openTiming.trim() || '08:00 AM - 09:00 PM',
        fssaiNumber: chefForm.fssaiNumber.trim() || settings.fssaiNumber || '12424002001847',
        ratingAvg: 4.8,
        experienceYears: Math.max(1, Number(chefForm.experienceYears) || 5),
        available: true,
        updatedAt: serverTimestamp(),
      });
      await refreshCatalog();
      setChefModalOpen(false);
      toast.success('Chef added to 12 km radius directory.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `chefs/${id}`);
    }
  };

  const handleRecordStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockModalIng || !profile) return;
    const rawQty = Number(stockQty);
    if (Number.isNaN(rawQty) || rawQty <= 0) {
      toast.error('Enter a valid quantity greater than 0.');
      return;
    }
    const delta = stockTxType === 'wastage' ? -rawQty : rawQty;
    const ingRef = doc(db, 'ingredients', stockModalIng.id);
    const txId = generateDocId('invtx');

    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ingRef);
        if (!snap.exists()) throw new Error('Ingredient not found');
        const current = Number(snap.data().currentStock || 0);
        const nextStock = Math.max(0, Number((current + delta).toFixed(3)));
        tx.update(ingRef, { currentStock: nextStock, updatedAt: serverTimestamp() });
        tx.set(doc(db, 'inventory_transactions', txId), {
          ingredientId: stockModalIng.id,
          ingredientName: stockModalIng.nameEn,
          type: stockTxType,
          quantityDelta: delta,
          notes: stockNotes.trim() || `${stockTxType} updated by Admin`,
          performedBy: profile.displayName,
          createdAt: serverTimestamp(),
        });
      });
      setStockModalIng(null);
      setStockQty('');
      setStockNotes('');
      toast.success('Kitchen stock updated.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `ingredients/${stockModalIng.id}`);
    }
  };

  const handleAddIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = generateDocId('ing');
    try {
      await setDoc(doc(db, 'ingredients', id), {
        nameEn: newIng.nameEn.trim(),
        nameTa: newIng.nameTa.trim() || newIng.nameEn.trim(),
        category: newIng.category,
        unit: newIng.unit,
        currentStock: Math.max(0, Number(newIng.currentStock) || 0),
        reorderLevel: Math.max(0, Number(newIng.reorderLevel) || 0),
        unitCost: Math.max(0, Number(newIng.unitCost) || 0),
        updatedAt: serverTimestamp(),
      });
      setNewIngOpen(false);
      toast.success('Ingredient added.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `ingredients/${id}`);
    }
  };

  const handleSaveKitchen = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateDoc(doc(db, 'kitchens', kitchen.id), {
        isOpen: kitchenForm.isOpen,
        address: kitchenForm.address.trim() || kitchen.address,
        phone: kitchenForm.phone.trim(),
        openHours: kitchenForm.openHours.trim(),
        serviceableRadiusKm: Math.min(50, Math.max(1, Number(kitchenForm.serviceableRadiusKm) || 12)),
        baseDeliveryFee: Math.max(0, Number(kitchenForm.baseDeliveryFee) || 0),
        freeDeliveryAbove: Math.max(0, Number(kitchenForm.freeDeliveryAbove) || 0),
        updatedAt: serverTimestamp(),
      });
      await logActivity('admin_kitchen_updated', 'kitchen', kitchen.id, 'Updated kitchen open status and delivery fees');
      await refreshCatalog();
      toast.success('Kitchen settings saved.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `kitchens/${kitchen.id}`);
    }
  };

  const handleSaveComplianceAndPartners = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await setDoc(
        doc(db, 'app_settings', settings.id || 'global'),
        {
          businessName: complianceForm.businessName.trim() || 'AKZ Cloud Kitchens',
          fssaiNumber: complianceForm.fssaiNumber.trim(),
          gstin: complianceForm.gstin.trim(),
          gstPercent: Math.min(28, Math.max(0, Number(complianceForm.gstPercent) || 5)),
          inventoryAutoDeduct: settings.inventoryAutoDeduct ?? true,
          codEnabled: settings.codEnabled ?? true,
          onlinePaymentEnabled: settings.onlinePaymentEnabled ?? true,
          supportPhone: complianceForm.supportPhone.trim(),
          supportEmail: complianceForm.supportEmail.trim(),
          swiggyEnabled: complianceForm.swiggyEnabled,
          swiggyPartnerId: complianceForm.swiggyPartnerId.trim(),
          swiggyPartnerUrl: complianceForm.swiggyPartnerUrl.trim(),
          zomatoEnabled: complianceForm.zomatoEnabled,
          zomatoPartnerId: complianceForm.zomatoPartnerId.trim(),
          zomatoPartnerUrl: complianceForm.zomatoPartnerUrl.trim(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await logActivity('admin_compliance_updated', 'app_settings', settings.id || 'global', 'Updated FSSAI, GST, Swiggy & Zomato settings');
      await refreshCatalog();
      toast.success('FSSAI, GST, and Swiggy/Zomato partnership settings saved!');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `app_settings/${settings.id || 'global'}`);
    }
  };

  const handleResolveTicket = async (tk: SupportTicketRecord) => {
    const reply = (replyMap[tk.id] || '').trim();
    if (!reply) {
      toast.error('Please write a short reply to the customer.');
      return;
    }
    try {
      await updateDoc(doc(db, 'support_tickets', tk.id), {
        status: 'resolved',
        adminReply: reply,
        updatedAt: serverTimestamp(),
      });
      toast.success('Reply sent and ticket marked resolved.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `support_tickets/${tk.id}`);
    }
  };

  if (!authReady) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-20 text-center text-sm text-slate-500">
        Loading Admin Console...
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center space-y-4">
        <img
          src="/assets/aistudio/AKZ_Cloud_Kitchens_Chef_Logo_67d24027.png"
          alt="AKZ Cloud Kitchens Logo"
          className="mx-auto h-28 w-auto object-contain rounded-2xl bg-white p-3 border border-sky-200 shadow-xs"
        />
        <h1 className="font-editorial text-2xl font-bold text-slate-900">
          {activeLanguage === 'ta' ? 'AKZ நிர்வாகப் பிரிவு' : 'AKZ Admin Console'}
        </h1>
        <p className="text-sm text-slate-600">
          Sign in with your authorized AKZ Admin account (Username/Password or Google) to approve chef menu changes, assign delivery partners, and manage FSSAI, GST, Swiggy & Zomato settings.
        </p>
        <Button onClick={() => openAuthModal('signin')} size="lg">
          Sign In (Password / Google)
        </Button>
      </div>
    );
  }

  if (!canAccess) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center space-y-3">
        <ShieldCheck className="mx-auto h-10 w-10 text-slate-400" />
        <h1 className="font-editorial text-2xl font-bold text-slate-900">
          {activeLanguage === 'ta' ? 'நிர்வாகி அனுமதி தேவை' : 'Admin Access Only'}
        </h1>
        <p className="text-sm text-slate-600">
          You are signed in as {profile?.role.replace('_', ' ')} ({profile?.email}). Only authorized AKZ Admins can access the Admin Console.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-6">
      {/* Top Admin Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-sky-200 pb-5">
        <div className="flex items-center gap-3.5">
          <img
            src="/assets/aistudio/AKZ_Cloud_Kitchens_Chef_Logo_67d24027.png"
            alt="AKZ Cloud Kitchens Logo"
            className="h-16 w-auto object-contain rounded-xl bg-white p-1.5 border border-sky-200 shrink-0 shadow-xs"
          />
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#DB2777]">
              {activeLanguage === 'ta' ? kitchen.nameTa : kitchen.nameEn} · FSSAI {settings.fssaiNumber || '12424002001847'}
            </p>
            <h1 className="mt-0.5 font-editorial text-2xl sm:text-3xl font-bold text-slate-900">
              {activeLanguage === 'ta' ? 'AKZ நிர்வாகப் பிரிவு' : 'Admin Console'}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              {profile?.displayName} · {kitchen.isOpen ? 'Kitchen Open' : 'Kitchen Closed'} ·{' '}
              {activeOrders.length} active orders · {pendingRequests.length} chef approvals pending
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!catalogSeeded && (
            <Button variant="amber" size="sm" onClick={handleSeed} disabled={seeding}>
              <Database className="h-4 w-4" />
              {seeding ? 'Loading...' : 'Initialize Starter Catalog'}
            </Button>
          )}
          <div className="inline-flex items-center rounded-lg border border-sky-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                activeLanguage === 'en' ? 'bg-[#0284C7] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              English
            </button>
            <button
              type="button"
              onClick={() => setLanguage('ta')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                activeLanguage === 'ta' ? 'bg-[#0284C7] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              தமிழ்
            </button>
          </div>
        </div>
      </div>

      {/* 5 Clean Navigation Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {[
          { id: 'orders' as const, label: `Live Orders (${activeOrders.length})`, icon: ClipboardList },
          { id: 'approvals' as const, label: `Chef Approvals (${pendingRequests.length})`, icon: ClipboardCheck },
          { id: 'menu' as const, label: `Approved Menu (${allFoodItems.length})`, icon: BookOpen },
          { id: 'staff' as const, label: `Chefs & Delivery (${deliveryPartners.length})`, icon: Users },
          { id: 'settings' as const, label: 'FSSAI, GST & Partners', icon: Settings },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              tab === id
                ? 'border-[#0284C7] bg-[#0284C7] text-white shadow-xs'
                : id === 'approvals' && pendingRequests.length > 0
                  ? 'border-[#DB2777]/50 bg-pink-50 text-[#9D174D] hover:bg-pink-100'
                  : 'border-sky-200 bg-white text-slate-700 hover:bg-[#F0F9FF]'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: LIVE ORDERS + DELIVERY PARTNER ASSIGNMENT + LIVE TRACKING */}
      {tab === 'orders' && (
        <div className="space-y-6">
          {activeOrders.length === 0 ? (
            <div className="rounded-xl border border-sky-200 bg-white p-12 text-center space-y-2">
              <ChefHat className="mx-auto h-9 w-9 text-sky-300" />
              <p className="text-base font-semibold text-slate-800">No active orders right now</p>
              <p className="text-xs text-slate-500">Customer orders appear here in real time.</p>
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              {activeOrders.map((order) => {
                const busy = busyOrderId === order.id;
                const mapOpen = trackingOrderId === order.id;
                const mapsNavUrl = order.addressSnapshot
                  ? `https://www.google.com/maps/dir/?api=1&destination=${order.addressSnapshot.lat},${order.addressSnapshot.lng}`
                  : null;

                return (
                  <article
                    key={order.id}
                    className="rounded-xl border border-sky-200/80 bg-white p-5 flex flex-col justify-between space-y-4 shadow-xs"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3 border-b border-sky-100 pb-3">
                        <div>
                          <p className="font-mono text-base font-bold text-slate-900">{order.orderNumber}</p>
                          <p className="text-xs text-slate-500">
                            {formatFirestoreDate(order.createdAt)} · Channel: {(order.partnerChannel || 'direct').toUpperCase()}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold text-slate-900 tabular-nums">{formatINR(order.totalAmount)}</p>
                          <p className="text-xs font-semibold text-[#15803D] capitalize">
                            {order.status.replace(/_/g, ' ')} ·{' '}
                            {order.paymentMethod === 'cod'
                              ? order.paymentStatus === 'paid'
                                ? 'COD Paid'
                                : 'Collect Cash'
                              : 'Paid Online'}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {order.items.map((line, idx) => (
                          <div key={`${line.foodItemId}-${idx}`} className="flex items-baseline justify-between text-sm">
                            <span className="font-semibold text-slate-900">
                              {line.quantity} × {activeLanguage === 'ta' ? line.nameTa : line.nameEn}
                              {line.variantLabel ? <span className="font-normal text-slate-500"> ({line.variantLabel})</span> : null}
                            </span>
                            <span className="text-xs text-slate-600 tabular-nums">{formatINR(line.lineTotal)}</span>
                          </div>
                        ))}
                      </div>

                      {order.specialInstructions && (
                        <p className="rounded-lg bg-pink-50 border border-pink-200 px-3 py-2 text-xs text-pink-950">
                          <strong>Customer Note:</strong> {order.specialInstructions}
                        </p>
                      )}

                      {/* Customer Contact & Address */}
                      <div className="rounded-lg bg-[#F0F9FF] border border-sky-200 p-3 text-xs text-slate-700 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">Customer: {order.customerName}</span>
                          <a
                            href={`tel:${order.customerPhone.replace(/\s+/g, '')}`}
                            className="inline-flex items-center gap-1 font-semibold text-[#0284C7] hover:underline"
                          >
                            <Phone className="h-3.5 w-3.5" />
                            {order.customerPhone}
                          </a>
                        </div>
                        {order.fulfillmentType === 'delivery' && order.addressSnapshot ? (
                          <div className="flex items-start justify-between gap-2 pt-1">
                            <p className="flex items-start gap-1.5 text-slate-600">
                              <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#0284C7]" />
                              <span>
                                {order.addressSnapshot.addressLine} ({order.addressSnapshot.pincode})
                                {order.distanceKm ? ` · ${order.distanceKm} km` : ''}
                              </span>
                            </p>
                            {mapsNavUrl && (
                              <a
                                href={mapsNavUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 shrink-0 font-semibold text-[#0284C7] hover:underline"
                              >
                                Maps <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        ) : (
                          <p className="text-slate-600">
                            <strong>Self-Pickup Slot:</strong> {order.pickupSlot || 'Walk-in pickup'}
                          </p>
                        )}
                      </div>

                      {/* Shared Delivery Partner Details & Assignment */}
                      {order.fulfillmentType === 'delivery' && (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 space-y-2 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-[#14532D]">
                              <Bike className="h-3.5 w-3.5" />
                              Delivery Partner (Shared with Chef Console)
                            </span>
                            <button
                              type="button"
                              onClick={() => setTrackingOrderId(mapOpen ? null : order.id)}
                              className="font-semibold text-[#0284C7] hover:underline cursor-pointer"
                            >
                              {mapOpen ? 'Hide Live Map' : 'Open Live Tracking Map'}
                            </button>
                          </div>

                          {order.assignedDeliveryName ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-white px-2.5 py-2 border border-emerald-200">
                              <div>
                                <p className="font-semibold text-slate-900">{order.assignedDeliveryName}</p>
                                <p className="text-[11px] text-slate-600">
                                  {order.assignedDeliveryVehicle || 'Two-Wheeler'}
                                </p>
                              </div>
                              {order.assignedDeliveryPhone && (
                                <a
                                  href={`tel:${order.assignedDeliveryPhone.replace(/\s+/g, '')}`}
                                  className="inline-flex items-center gap-1 font-semibold text-[#15803D] hover:underline"
                                >
                                  <Phone className="h-3.5 w-3.5" />
                                  {order.assignedDeliveryPhone}
                                </a>
                              )}
                            </div>
                          ) : (
                            <p className="text-slate-600">No delivery partner assigned yet.</p>
                          )}

                          {deliveryPartners.length > 0 && (
                            <Select
                              value={
                                deliveryPartners.find((p) => p.uid === order.assignedDeliveryId)?.id || ''
                              }
                              onChange={(e) => handleAssignDeliveryPartner(order, e.target.value)}
                              disabled={busy}
                            >
                              <option value="">Assign / Change Delivery Partner...</option>
                              {deliveryPartners.map((dp) => (
                                <option key={dp.id} value={dp.id}>
                                  {dp.name} · {dp.phone} · {dp.vehicleNumber} ({dp.isAvailable ? 'Available' : 'Busy'})
                                </option>
                              ))}
                            </Select>
                          )}
                        </div>
                      )}

                      {mapOpen && order.fulfillmentType === 'delivery' && (
                        <LiveOrderTrackingMap
                          order={order}
                          kitchenCoords={{ lat: kitchen.lat, lng: kitchen.lng }}
                          kitchenName={kitchen.nameEn}
                          language={activeLanguage}
                          heightClass="h-[220px]"
                        />
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-sky-100">
                      {order.status === 'placed' && (
                        <Button
                          size="md"
                          className="flex-1"
                          disabled={busy}
                          onClick={() => runOrderAction(order, () => confirmOrderWithStockDeduction(order))}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Confirm Order
                        </Button>
                      )}
                      {(order.status === 'confirmed' || order.status === 'assigned') && (
                        <Button
                          size="md"
                          className="flex-1"
                          disabled={busy}
                          onClick={() =>
                            runOrderAction(order, () =>
                              transitionOrderStatus(order, 'preparing', {
                                assignedChefId: firebaseUser.uid,
                                assignedChefName: profile?.displayName || 'Admin',
                                note: 'Cooking started',
                              })
                            )
                          }
                        >
                          <ChefHat className="h-4 w-4" />
                          Start Cooking
                        </Button>
                      )}
                      {(order.status === 'preparing' || order.status === 'quality_check') && (
                        <Button
                          size="md"
                          className="flex-1"
                          disabled={busy}
                          onClick={() =>
                            runOrderAction(order, () =>
                              transitionOrderStatus(order, 'ready', {
                                qualityChecked: true,
                                packingVerified: true,
                                note: 'Cooked & packed ready for pickup/delivery',
                              })
                            )
                          }
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Mark Ready
                        </Button>
                      )}
                      {(order.status === 'packed' || order.status === 'ready') &&
                        order.fulfillmentType === 'delivery' && (
                          <Button
                            size="md"
                            className="flex-1"
                            disabled={busy}
                            onClick={() =>
                              runOrderAction(order, () =>
                                transitionOrderStatus(order, 'out_for_delivery', {
                                  liveTracking: {
                                    lat: kitchen.lat,
                                    lng: kitchen.lng,
                                    etaMins: 22,
                                    statusNote: 'Dispatched from AKZ Kilpauk Kitchen',
                                    updatedAt: new Date().toISOString(),
                                  },
                                  note: 'Dispatched for live home delivery',
                                })
                              )
                            }
                          >
                            <Truck className="h-4 w-4" />
                            Dispatch Delivery
                          </Button>
                        )}
                      {(order.status === 'packed' || order.status === 'ready') &&
                        order.fulfillmentType === 'pickup' && (
                          <Button
                            size="md"
                            className="flex-1"
                            disabled={busy}
                            onClick={() =>
                              runOrderAction(order, () =>
                                transitionOrderStatus(order, 'collected', {
                                  paymentStatus: 'paid',
                                  note: 'Customer collected self-pickup order',
                                })
                              )
                            }
                          >
                            Mark Collected
                          </Button>
                        )}
                      {order.status === 'out_for_delivery' && (
                        <Button
                          size="md"
                          className="flex-1"
                          disabled={busy}
                          onClick={() =>
                            runOrderAction(order, () =>
                              transitionOrderStatus(order, 'delivered', {
                                paymentStatus: 'paid',
                                note: 'Delivered to customer',
                              })
                            )
                          }
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Mark Delivered
                        </Button>
                      )}
                      <Button
                        size="md"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          runOrderAction(order, () =>
                            transitionOrderStatus(order, 'cancelled', { note: 'Cancelled by Admin' })
                          )
                        }
                      >
                        Cancel
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {completedOrders.length > 0 && (
            <div className="rounded-xl border border-sky-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-slate-900">Recently Completed Orders</h2>
              <div className="mt-3 divide-y divide-sky-100 text-sm">
                {completedOrders.slice(0, 10).map((o) => (
                  <div key={o.id} className="flex flex-wrap items-center justify-between py-2.5 gap-3">
                    <div>
                      <span className="font-mono font-semibold text-slate-900">{o.orderNumber}</span>
                      <span className="ml-2 text-slate-700">{o.customerName}</span>
                      <span className="ml-2 text-xs text-slate-500">({o.customerPhone})</span>
                      {o.assignedDeliveryName && (
                        <span className="ml-2 text-xs text-[#0284C7]">· Rider: {o.assignedDeliveryName}</span>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-semibold text-slate-900 tabular-nums">{formatINR(o.totalAmount)}</span>
                      <span className="ml-2 text-xs text-[#15803D] capitalize">{o.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CHEF MENU CHANGE APPROVALS (STRICT ADMIN GATE) */}
      {tab === 'approvals' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-sky-200 bg-[#F0F9FF] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#0C4A6E]">
                Final Approval Gate for Chef Menu Changes
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Chefs can propose changes to picture, menu, rate, quantity, and order timing in Chef Console. Customers only see changes after Admin approves them here.
              </p>
            </div>
            <span className="font-mono text-xs font-bold text-[#DB2777]">
              {pendingRequests.length} Pending Approval
            </span>
          </div>

          {pendingRequests.length === 0 ? (
            <div className="rounded-xl border border-sky-200 bg-white p-10 text-center space-y-2">
              <ClipboardCheck className="mx-auto h-8 w-8 text-emerald-500" />
              <p className="text-sm font-semibold text-slate-800">All chef menu proposals are reviewed</p>
              <p className="text-xs text-slate-500">
                When a chef proposes a picture, menu, rate, quantity, or timing update from Chef Console, it will appear here for your approval.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {pendingRequests.map((req) => {
                const liveDish = req.targetItemId
                  ? allFoodItems.find((f) => f.id === req.targetItemId)
                  : undefined;
                const p = req.proposedData;
                const busy = busyRequestId === req.id;

                return (
                  <div
                    key={req.id}
                    className="rounded-xl border border-pink-200 bg-white p-5 shadow-xs space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-100 pb-3">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-[#DB2777]">
                          {req.actionType === 'create' ? 'New Dish Proposal' : 'Dish Update Proposal'} · Submitted by {req.chefName}
                        </p>
                        <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                          {p.nameEn} <span className="text-sm font-normal text-slate-500">/ {p.nameTa}</span>
                        </h3>
                      </div>
                      <span className="text-xs text-slate-500">{formatFirestoreDate(req.createdAt)}</span>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      {/* Current Live Dish (if update) */}
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 text-xs">
                        <p className="font-bold uppercase tracking-wider text-slate-500">
                          {liveDish ? 'Currently Live in Customer Console' : 'Not Yet in Customer Console'}
                        </p>
                        {liveDish ? (
                          <>
                            <div className="flex gap-3">
                              {liveDish.imageUrl && (
                                <img
                                  src={liveDish.imageUrl}
                                  alt={liveDish.nameEn}
                                  className="h-16 w-20 rounded-lg object-cover border border-slate-200 shrink-0"
                                />
                              )}
                              <div className="space-y-0.5">
                                <p className="font-semibold text-slate-900">{liveDish.nameEn}</p>
                                <p className="text-slate-600 line-clamp-2">{liveDish.descEn}</p>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 text-slate-700 font-mono">
                              <span>Rate: {formatINR(liveDish.price)}</span>
                              <span>Prep: {liveDish.prepTimeMins} mins</span>
                              <span>Qty: {liveDish.dailyQuantity ?? 25} / day ({liveDish.portionLabel || '1 Box'})</span>
                              <span>Timing: {liveDish.orderTiming || '08:00 AM - 09:30 PM'}</span>
                            </div>
                          </>
                        ) : (
                          <p className="text-slate-500 py-4">Brand-new menu item awaiting your first approval.</p>
                        )}
                      </div>

                      {/* Chef Proposed Changes */}
                      <div className="rounded-lg border border-sky-200 bg-[#F0F9FF] p-3.5 space-y-2 text-xs">
                        <p className="font-bold uppercase tracking-wider text-[#0284C7]">
                          Chef Proposed Changes
                        </p>
                        <div className="flex gap-3">
                          {p.imageUrl && (
                            <img
                              src={p.imageUrl}
                              alt={p.nameEn}
                              className="h-16 w-20 rounded-lg object-cover border border-sky-200 shrink-0"
                            />
                          )}
                          <div className="space-y-0.5">
                            <p className="font-semibold text-slate-900">
                              {p.nameEn} · {p.isVeg ? 'Veg' : 'Non-Veg'} · {p.spiceLevel}
                            </p>
                            <p className="text-slate-700 line-clamp-2">{p.descEn}</p>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-sky-200 text-[#0C4A6E] font-mono font-semibold">
                          <span>Rate: {formatINR(p.price)}</span>
                          <span>Prep: {p.prepTimeMins} mins</span>
                          <span>Qty: {p.dailyQuantity} / day ({p.portionLabel})</span>
                          <span>Timing: {p.orderTiming}</span>
                        </div>
                        {req.chefNote && (
                          <p className="pt-1 text-slate-700">
                            <strong>Chef Note:</strong> {req.chefNote}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-sky-100">
                      <Input
                        value={reviewNotes[req.id] || ''}
                        onChange={(e) => setReviewNotes((prev) => ({ ...prev, [req.id]: e.target.value }))}
                        placeholder="Optional Admin approval / rejection note for Chef..."
                        className="flex-1 min-w-[220px]"
                      />
                      <Button
                        variant="primary"
                        disabled={busy}
                        onClick={() => handleApproveRequest(req)}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Approve & Publish Live
                      </Button>
                      <Button
                        variant="destructive"
                        disabled={busy}
                        onClick={() => handleRejectRequest(req)}
                      >
                        <XCircle className="h-4 w-4" />
                        Reject
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {reviewedRequests.length > 0 && (
            <div className="rounded-xl border border-sky-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Recent Approval Decisions</h3>
              <div className="divide-y divide-sky-100 text-xs">
                {reviewedRequests.slice(0, 10).map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <span className="font-semibold text-slate-900">{r.proposedData.nameEn}</span>
                      <span className="ml-2 text-slate-500">by {r.chefName}</span>
                      <span className="ml-2 font-mono text-slate-700">{formatINR(r.proposedData.price)}</span>
                      {r.reviewNote && <p className="text-slate-500 mt-0.5">Note: {r.reviewNote}</p>}
                    </div>
                    <span
                      className={`font-semibold uppercase ${
                        r.status === 'approved' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {r.status} {r.reviewedBy ? `by ${r.reviewedBy}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: APPROVED LIVE MENU */}
      {tab === 'menu' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              All items below are approved and visible to customers in the Customer Console.
            </p>
            <Button size="md" onClick={openAddDishModal}>
              <Plus className="h-4 w-4" />
              Add Dish Directly
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {allFoodItems.map((dish) => (
              <div
                key={dish.id}
                className="overflow-hidden rounded-xl border border-sky-200/80 bg-white flex flex-col justify-between shadow-xs"
              >
                <div className="relative aspect-[16/10] w-full bg-[#F0F9FF] overflow-hidden">
                  {dish.imageUrl ? (
                    <img src={dish.imageUrl} alt={dish.nameEn} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-sky-400">
                      <Camera className="h-8 w-8" />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditDishModal(dish)}
                    className="absolute right-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-2.5 py-1.5 text-xs font-semibold text-[#0284C7] shadow-sm hover:bg-white cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Edit
                  </button>
                </div>

                <div className="p-4 flex flex-1 flex-col justify-between space-y-3">
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-semibold text-slate-900">{dish.nameEn}</p>
                      <span className="font-mono font-bold text-slate-900 tabular-nums shrink-0">
                        {formatINR(dish.price)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">{dish.nameTa}</p>
                    <p className="text-[11px] text-slate-600 flex flex-wrap gap-x-2 gap-y-0.5 pt-1">
                      <span>{dish.portionLabel || '1 Serving'}</span>
                      <span>·</span>
                      <span>Qty: {dish.dailyQuantity ?? 25}/day</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-0.5">
                        <Clock className="h-3 w-3 text-[#0284C7]" />
                        {dish.orderTiming || '08:00 AM - 09:30 PM'}
                      </span>
                    </p>
                    {dish.chefName && (
                      <p className="text-[11px] font-medium text-[#15803D]">Chef: {dish.chefName}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-sky-100">
                    <Button
                      size="sm"
                      variant={dish.available ? 'primary' : 'outline'}
                      onClick={() => handleToggleDish(dish)}
                      className="flex-1"
                    >
                      {dish.available ? 'Available Today' : 'Marked Sold Out'}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openEditDishModal(dish)} aria-label="Edit dish">
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => handleDeleteDish(dish)} aria-label="Delete dish">
                      <Trash2 className="h-3.5 w-3.5 text-red-600" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: CHEFS (12KM), DELIVERY PARTNERS (SHARED), RBAC USERS & STOCK */}
      {tab === 'staff' && (
        <div className="space-y-6">
          {/* Delivery Partners Directory */}
          <div className="rounded-xl border border-sky-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Bike className="h-4 w-4 text-[#0284C7]" />
                  Delivery Partners (Shared with Chef Console & Admin Console)
                </h2>
                <p className="text-xs text-slate-500">
                  Delivery partners who register in Delivery Partner Console appear here automatically.
                </p>
              </div>
              <Button size="sm" onClick={() => setPartnerModalOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Delivery Partner
              </Button>
            </div>

            {deliveryPartners.length === 0 ? (
              <p className="text-xs text-slate-500">No delivery partners yet. Click Initialize Starter Catalog or add one above.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {deliveryPartners.map((dp) => (
                  <div key={dp.id} className="rounded-lg border border-sky-200 bg-[#F0F9FF]/50 p-3.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-slate-900">{dp.name}</p>
                      <span className={`font-semibold ${dp.isAvailable ? 'text-[#15803D]' : 'text-slate-500'}`}>
                        {dp.isAvailable ? 'On Duty' : 'Offline'}
                      </span>
                    </div>
                    <p className="text-slate-600 capitalize">
                      {dp.vehicleType.replace('_', ' ')} · <span className="font-mono">{dp.vehicleNumber}</span>
                    </p>
                    <a
                      href={`tel:${dp.phone.replace(/\s+/g, '')}`}
                      className="inline-flex items-center gap-1 font-semibold text-[#0284C7] hover:underline"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      {dp.phone}
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 12 km Chefs Directory */}
          <div className="rounded-xl border border-sky-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <ChefHat className="h-4 w-4 text-[#15803D]" />
                  Registered Chefs (Shown to Customers Within 12 km Radius)
                </h2>
                <p className="text-xs text-slate-500">
                  Customers see available chefs within 12 km of their location on the Customer Console.
                </p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setChefModalOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Chef Profile
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {chefs.map((chef) => (
                <div key={chef.id} className="rounded-lg border border-sky-200 p-3.5 text-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900">{chef.nameEn}</p>
                      <p className="text-slate-500">{chef.specialtyEn}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleChefAvailability(chef.id, chef.available)}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                        chef.available ? 'bg-emerald-100 text-[#15803D]' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {chef.available ? 'Available' : 'Offline'}
                    </button>
                  </div>
                  <p className="text-slate-600">
                    {chef.kitchenArea} · {chef.openTiming}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500">
                    FSSAI: {chef.fssaiNumber} · ({chef.lat.toFixed(3)}, {chef.lng.toFixed(3)})
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* RBAC User Role Assignment */}
          <div className="rounded-xl border border-sky-200 bg-white p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">User Accounts & Console Access Roles</h2>
              <p className="text-xs text-slate-500">
                Assign signed-in Username/Password or Google accounts as Admin, Chef, Delivery Partner, or Customer.
              </p>
            </div>
            <div className="divide-y divide-sky-100 text-xs">
              {usersList.map((u) => (
                <div key={u.uid} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div>
                    <p className="font-semibold text-slate-900">{u.displayName}</p>
                    <p className="text-slate-500">
                      {u.username ? `@${u.username}` : u.email} {u.phone ? `· ${u.phone}` : ''}
                    </p>
                  </div>
                  <div className="w-48">
                    <Select
                      value={u.role}
                      onChange={(e) => handleUpdateUserRole(u, e.target.value as UserRole)}
                    >
                      <option value="customer">Customer</option>
                      <option value="chef">Chef (Chef Console)</option>
                      <option value="delivery_staff">Delivery Partner</option>
                      <option value="super_admin">Admin (Admin Console)</option>
                    </Select>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Kitchen Stock Quick Section */}
          <div className="rounded-xl border border-sky-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Package className="h-4 w-4 text-[#0284C7]" />
                Kitchen Ingredients Stock ({summary.lowStock.length} low)
              </h2>
              <Button size="sm" variant="outline" onClick={() => setNewIngOpen(true)}>
                <Plus className="h-4 w-4" />
                Add Ingredient
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ingredients.map((ing) => {
                const isLow = ing.currentStock <= ing.reorderLevel;
                return (
                  <div
                    key={ing.id}
                    className={`rounded-lg border p-3 text-xs flex items-center justify-between gap-2 ${
                      isLow ? 'border-pink-300 bg-pink-50/40' : 'border-sky-200 bg-white'
                    }`}
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{ing.nameEn}</p>
                      <p className="font-mono text-slate-600 tabular-nums">
                        {ing.currentStock} {ing.unit} (min {ing.reorderLevel})
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setStockModalIng(ing);
                        setStockTxType('stock_in');
                      }}
                    >
                      Update
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: FSSAI, GST, SWIGGY/ZOMATO PARTNERSHIP, KITCHEN SETTINGS & SUPPORT */}
      {tab === 'settings' && (
        <div className="space-y-6">
          {/* Revenue & Tax Summary */}
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-sky-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Total Revenue</p>
              <p className="mt-1 font-mono text-xl font-bold text-[#15803D] tabular-nums">
                {formatINR(summary.revenue)}
              </p>
            </div>
            <div className="rounded-xl border border-sky-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">GST Collected</p>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
                {formatINR(summary.gstCollected)}
              </p>
            </div>
            <div className="rounded-xl border border-sky-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Today Orders</p>
              <p className="mt-1 font-mono text-xl font-bold text-[#0284C7] tabular-nums">
                {summary.todayCount}
              </p>
            </div>
            <div className="rounded-xl border border-sky-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">Pending Approvals</p>
              <p className="mt-1 font-mono text-xl font-bold text-[#DB2777] tabular-nums">
                {pendingRequests.length}
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* FSSAI, GST & Swiggy/Zomato Partnership Form */}
            <form
              onSubmit={handleSaveComplianceAndPartners}
              className="rounded-xl border border-sky-200 bg-white p-5 space-y-4"
            >
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <IndianRupee className="h-4 w-4 text-[#15803D]" />
                FSSAI, GST & Swiggy / Zomato Partnership
              </h2>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700">FSSAI License Number</label>
                  <Input
                    value={complianceForm.fssaiNumber}
                    onChange={(e) => setComplianceForm({ ...complianceForm, fssaiNumber: e.target.value })}
                    placeholder="14-digit FSSAI License No."
                    className="mt-1 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">GSTIN Number</label>
                  <Input
                    value={complianceForm.gstin}
                    onChange={(e) => setComplianceForm({ ...complianceForm, gstin: e.target.value })}
                    placeholder="33AAICA9821K1Z5"
                    className="mt-1 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">GST Rate (%)</label>
                  <Input
                    type="number"
                    min="0"
                    max="28"
                    value={complianceForm.gstPercent}
                    onChange={(e) => setComplianceForm({ ...complianceForm, gstPercent: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">Customer Care Phone</label>
                  <Input
                    value={complianceForm.supportPhone}
                    onChange={(e) => setComplianceForm({ ...complianceForm, supportPhone: e.target.value })}
                    className="mt-1"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-orange-200 bg-orange-50/40 p-3.5 space-y-2.5">
                <label className="flex items-center justify-between text-xs font-bold text-orange-900">
                  <span>Swiggy Official Delivery Partnership</span>
                  <input
                    type="checkbox"
                    checked={complianceForm.swiggyEnabled}
                    onChange={(e) => setComplianceForm({ ...complianceForm, swiggyEnabled: e.target.checked })}
                    className="h-4 w-4 accent-orange-600"
                  />
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    value={complianceForm.swiggyPartnerId}
                    onChange={(e) => setComplianceForm({ ...complianceForm, swiggyPartnerId: e.target.value })}
                    placeholder="Swiggy Restaurant ID"
                  />
                  <Input
                    value={complianceForm.swiggyPartnerUrl}
                    onChange={(e) => setComplianceForm({ ...complianceForm, swiggyPartnerUrl: e.target.value })}
                    placeholder="https://www.swiggy.com/..."
                  />
                </div>
              </div>

              <div className="rounded-lg border border-rose-200 bg-rose-50/40 p-3.5 space-y-2.5">
                <label className="flex items-center justify-between text-xs font-bold text-rose-900">
                  <span>Zomato Official Delivery Partnership</span>
                  <input
                    type="checkbox"
                    checked={complianceForm.zomatoEnabled}
                    onChange={(e) => setComplianceForm({ ...complianceForm, zomatoEnabled: e.target.checked })}
                    className="h-4 w-4 accent-rose-600"
                  />
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    value={complianceForm.zomatoPartnerId}
                    onChange={(e) => setComplianceForm({ ...complianceForm, zomatoPartnerId: e.target.value })}
                    placeholder="Zomato Partner ID"
                  />
                  <Input
                    value={complianceForm.zomatoPartnerUrl}
                    onChange={(e) => setComplianceForm({ ...complianceForm, zomatoPartnerUrl: e.target.value })}
                    placeholder="https://www.zomato.com/..."
                  />
                </div>
              </div>

              <Button type="submit" size="md" className="w-full">
                Save FSSAI, GST & Partner Settings
              </Button>
            </form>

            {/* Kitchen Operations Settings */}
            <form onSubmit={handleSaveKitchen} className="rounded-xl border border-sky-200 bg-white p-5 space-y-4">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Settings className="h-4 w-4 text-[#0284C7]" />
                Kilpauk Kitchen Location & Delivery Fees
              </h2>

              <label className="flex items-center justify-between rounded-lg border border-sky-200 bg-[#F0F9FF] px-4 py-3 text-sm font-semibold text-slate-900">
                <span>Accepting Customer Orders</span>
                <input
                  type="checkbox"
                  checked={kitchenForm.isOpen}
                  onChange={(e) => setKitchenForm({ ...kitchenForm, isOpen: e.target.checked })}
                  className="h-4 w-4 accent-[#15803D]"
                />
              </label>

              <div>
                <label className="text-xs font-semibold text-slate-700">Kitchen Address</label>
                <Input
                  value={kitchenForm.address}
                  onChange={(e) => setKitchenForm({ ...kitchenForm, address: e.target.value })}
                  className="mt-1"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700">Kitchen Phone</label>
                  <Input
                    value={kitchenForm.phone}
                    onChange={(e) => setKitchenForm({ ...kitchenForm, phone: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">Operating Hours</label>
                  <Input
                    value={kitchenForm.openHours}
                    onChange={(e) => setKitchenForm({ ...kitchenForm, openHours: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">Delivery Radius (km)</label>
                  <Input
                    type="number"
                    min="1"
                    max="50"
                    value={kitchenForm.serviceableRadiusKm}
                    onChange={(e) => setKitchenForm({ ...kitchenForm, serviceableRadiusKm: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700">Base Delivery Fee (₹)</label>
                  <Input
                    type="number"
                    min="0"
                    value={kitchenForm.baseDeliveryFee}
                    onChange={(e) => setKitchenForm({ ...kitchenForm, baseDeliveryFee: e.target.value })}
                    className="mt-1"
                  />
                </div>
              </div>

              <Button type="submit" size="md" variant="secondary" className="w-full">
                Save Kitchen Settings
              </Button>
            </form>
          </div>

          {/* Support Tickets */}
          {tickets.length > 0 && (
            <div className="rounded-xl border border-sky-200 bg-white p-5 space-y-3">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[#0284C7]" />
                Customer Support Messages
              </h2>
              <div className="space-y-3">
                {tickets.map((tk) => (
                  <div key={tk.id} className="rounded-lg border border-sky-200 p-3.5 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-slate-900">
                        {tk.subject} · <span className="font-normal text-slate-600">{tk.customerName}</span>
                      </p>
                      <span className="capitalize font-semibold text-[#0284C7]">{tk.status}</span>
                    </div>
                    <p className="text-slate-700">{tk.message}</p>
                    {tk.status !== 'resolved' ? (
                      <div className="flex gap-2">
                        <Input
                          value={replyMap[tk.id] || ''}
                          onChange={(e) => setReplyMap((p) => ({ ...p, [tk.id]: e.target.value }))}
                          placeholder="Write reply to customer..."
                        />
                        <Button size="sm" onClick={() => handleResolveTicket(tk)}>
                          Resolve
                        </Button>
                      </div>
                    ) : (
                      tk.adminReply && <p className="text-[#15803D]">Reply: {tk.adminReply}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ADD / EDIT DISH MODAL */}
      <Modal
        open={dishModalOpen}
        onClose={() => setDishModalOpen(false)}
        title={editingDishId ? 'Edit Approved Dish' : 'Add Dish Directly (Admin Approved)'}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveDish} className="space-y-4">
          <div className="rounded-xl border border-sky-200 bg-[#F0F9FF] p-3.5 space-y-2.5">
            <div className="flex items-center gap-3">
              {dishForm.imageUrl ? (
                <img
                  src={dishForm.imageUrl}
                  alt="Preview"
                  className="h-16 w-20 rounded-lg object-cover border border-sky-200"
                />
              ) : (
                <div className="flex h-16 w-20 items-center justify-center rounded-lg border border-dashed border-sky-300 bg-white text-sky-400">
                  <Camera className="h-6 w-6" />
                </div>
              )}
              <div className="flex-1 space-y-1.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0284C7] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0369A1]">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingImage ? 'Compressing...' : 'Upload Dish Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleDishImageFileChange}
                    className="hidden"
                  />
                </label>
                <Input
                  value={dishForm.imageUrl}
                  onChange={(e) => setDishForm({ ...dishForm, imageUrl: e.target.value })}
                  placeholder="Or paste https:// image URL"
                />
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-slate-700">Dish Name (English)</label>
              <Input
                value={dishForm.nameEn}
                onChange={(e) => setDishForm({ ...dishForm, nameEn: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Dish Name (Tamil)</label>
              <Input
                value={dishForm.nameTa}
                onChange={(e) => setDishForm({ ...dishForm, nameTa: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Rate (₹)</label>
              <Input
                type="number"
                value={dishForm.price}
                onChange={(e) => setDishForm({ ...dishForm, price: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Category</label>
              <Select
                value={dishForm.categoryId}
                onChange={(e) => setDishForm({ ...dishForm, categoryId: e.target.value })}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameEn}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Daily Quantity Limit</label>
              <Input
                type="number"
                value={dishForm.dailyQuantity}
                onChange={(e) => setDishForm({ ...dishForm, dailyQuantity: e.target.value })}
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Portion / Pack Size</label>
              <Input
                value={dishForm.portionLabel}
                onChange={(e) => setDishForm({ ...dishForm, portionLabel: e.target.value })}
                placeholder="e.g. 500g Box / 3 pcs"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Order Timing Window</label>
              <Input
                value={dishForm.orderTiming}
                onChange={(e) => setDishForm({ ...dishForm, orderTiming: e.target.value })}
                placeholder="11:30 AM - 09:30 PM"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Assigned Chef</label>
              <Select
                value={dishForm.chefId}
                onChange={(e) => setDishForm({ ...dishForm, chefId: e.target.value })}
              >
                {chefs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameEn} ({c.kitchenArea})
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">Description (English)</label>
            <Textarea
              value={dishForm.descEn}
              onChange={(e) => setDishForm({ ...dishForm, descEn: e.target.value })}
              required
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={dishForm.isVeg}
                onChange={(e) => setDishForm({ ...dishForm, isVeg: e.target.checked })}
              />
              Pure Vegetarian
            </label>
            <Select
              value={dishForm.spiceLevel}
              onChange={(e) =>
                setDishForm({ ...dishForm, spiceLevel: e.target.value as 'mild' | 'medium' | 'spicy' })
              }
              className="w-36"
            >
              <option value="mild">Mild</option>
              <option value="medium">Medium</option>
              <option value="spicy">Spicy</option>
            </Select>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDishModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save & Publish</Button>
          </div>
        </form>
      </Modal>

      {/* ADD DELIVERY PARTNER MODAL */}
      <Modal
        open={partnerModalOpen}
        onClose={() => setPartnerModalOpen(false)}
        title="Add Delivery Partner"
      >
        <form onSubmit={handleAddDeliveryPartner} className="space-y-3">
          <Input
            placeholder="Partner Full Name"
            value={partnerForm.name}
            onChange={(e) => setPartnerForm({ ...partnerForm, name: e.target.value })}
            required
          />
          <Input
            placeholder="Phone Number (+91 98...)"
            value={partnerForm.phone}
            onChange={(e) => setPartnerForm({ ...partnerForm, phone: e.target.value })}
            required
          />
          <Select
            value={partnerForm.vehicleType}
            onChange={(e) =>
              setPartnerForm({
                ...partnerForm,
                vehicleType: e.target.value as DeliveryPartnerProfile['vehicleType'],
              })
            }
          >
            <option value="scooter">Scooter</option>
            <option value="bike">Bike</option>
            <option value="ev_scooter">EV Scooter</option>
            <option value="cycle">Cycle</option>
          </Select>
          <Input
            placeholder="Vehicle Number (e.g. TN 01 AK 4821)"
            value={partnerForm.vehicleNumber}
            onChange={(e) => setPartnerForm({ ...partnerForm, vehicleNumber: e.target.value })}
            required
          />
          <Button type="submit" className="w-full">
            Save Delivery Partner
          </Button>
        </form>
      </Modal>

      {/* ADD CHEF MODAL */}
      <Modal open={chefModalOpen} onClose={() => setChefModalOpen(false)} title="Add Chef to 12 km Directory">
        <form onSubmit={handleAddChef} className="space-y-3">
          <Input
            placeholder="Chef Name (English)"
            value={chefForm.nameEn}
            onChange={(e) => setChefForm({ ...chefForm, nameEn: e.target.value })}
            required
          />
          <Input
            placeholder="Specialty (e.g. Chettinad Meals & Biryani)"
            value={chefForm.specialtyEn}
            onChange={(e) => setChefForm({ ...chefForm, specialtyEn: e.target.value })}
            required
          />
          <Input
            placeholder="Chennai Area (e.g. Kilpauk, Chennai)"
            value={chefForm.kitchenArea}
            onChange={(e) => setChefForm({ ...chefForm, kitchenArea: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-2">
            <Input
              placeholder="Latitude (e.g. 13.0815)"
              value={chefForm.lat}
              onChange={(e) => setChefForm({ ...chefForm, lat: e.target.value })}
            />
            <Input
              placeholder="Longitude (e.g. 80.2412)"
              value={chefForm.lng}
              onChange={(e) => setChefForm({ ...chefForm, lng: e.target.value })}
            />
          </div>
          <Input
            placeholder="Order Timing (08:00 AM - 09:00 PM)"
            value={chefForm.openTiming}
            onChange={(e) => setChefForm({ ...chefForm, openTiming: e.target.value })}
          />
          <Input
            placeholder="FSSAI Number"
            value={chefForm.fssaiNumber}
            onChange={(e) => setChefForm({ ...chefForm, fssaiNumber: e.target.value })}
          />
          <Button type="submit" className="w-full">
            Add Chef
          </Button>
        </form>
      </Modal>

      {/* STOCK UPDATE MODAL */}
      <Modal
        open={Boolean(stockModalIng)}
        onClose={() => setStockModalIng(null)}
        title={`Update Stock: ${stockModalIng?.nameEn || ''}`}
      >
        <form onSubmit={handleRecordStock} className="space-y-3">
          <Select
            value={stockTxType}
            onChange={(e) => setStockTxType(e.target.value as 'stock_in' | 'wastage')}
          >
            <option value="stock_in">Stock Added (+)</option>
            <option value="wastage">Wastage / Used (-)</option>
          </Select>
          <Input
            type="number"
            step="0.1"
            placeholder={`Quantity (${stockModalIng?.unit || 'kg'})`}
            value={stockQty}
            onChange={(e) => setStockQty(e.target.value)}
            required
          />
          <Input
            placeholder="Notes (optional)"
            value={stockNotes}
            onChange={(e) => setStockNotes(e.target.value)}
          />
          <Button type="submit" className="w-full">
            Save Stock Update
          </Button>
        </form>
      </Modal>

      {/* ADD INGREDIENT MODAL */}
      <Modal open={newIngOpen} onClose={() => setNewIngOpen(false)} title="Add Kitchen Ingredient">
        <form onSubmit={handleAddIngredient} className="space-y-3">
          <Input
            placeholder="Ingredient Name"
            value={newIng.nameEn}
            onChange={(e) => setNewIng({ ...newIng, nameEn: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-2">
            <Input
              type="number"
              placeholder="Current Stock"
              value={newIng.currentStock}
              onChange={(e) => setNewIng({ ...newIng, currentStock: e.target.value })}
            />
            <Input
              type="number"
              placeholder="Reorder Level"
              value={newIng.reorderLevel}
              onChange={(e) => setNewIng({ ...newIng, reorderLevel: e.target.value })}
            />
          </div>
          <Button type="submit" className="w-full">
            Add Ingredient
          </Button>
        </form>
      </Modal>
    </div>
  );
};
