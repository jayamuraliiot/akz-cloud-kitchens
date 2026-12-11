import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  Bike,
  Camera,
  CheckCircle2,
  ChefHat,
  Clock,
  Edit3,
  FileCheck2,
  Phone,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, Input, Select, Textarea } from '../components/ui/primitives';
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
  type MenuChangeRequest,
  type OrderRecord,
} from '../types/akz';

type ChefTab = 'cooking' | 'propose' | 'requests' | 'delivery';

export const ChefConsole: React.FC = () => {
  const { firebaseUser, profile, authReady, activeLanguage, openAuthModal, hasRole } = useAuth();
  const { kitchen, categories, allFoodItems, transitionOrderStatus, logActivity } = useKitchenData();

  const [tab, setTab] = useState<ChefTab>('cooking');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [myRequests, setMyRequests] = useState<MenuChangeRequest[]>([]);
  const [deliveryPartners, setDeliveryPartners] = useState<DeliveryPartnerProfile[]>([]);
  const [expandedRecipeOrderId, setExpandedRecipeOrderId] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  // Chef Menu Change Proposal State
  const [actionType, setActionType] = useState<'update' | 'create'>('update');
  const [selectedDishId, setSelectedDishId] = useState<string>('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submittingProposal, setSubmittingProposal] = useState(false);
  const [form, setForm] = useState({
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
    available: true,
    chefNote: '',
  });

  const canAccess = hasRole(['chef', 'kitchen_manager', 'super_admin']);

  const populateFromDish = (dish: FoodItem) => {
    setSelectedDishId(dish.id);
    setActionType('update');
    setForm({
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
      available: dish.available,
      chefNote: '',
    });
  };

  useEffect(() => {
    if (!selectedDishId && allFoodItems.length > 0 && actionType === 'update') {
      populateFromDish(allFoodItems[0]);
    }
  }, [allFoodItems, selectedDishId, actionType]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !canAccess) return;

    const sortDesc = <T extends { createdAt?: unknown }>(rows: T[]) =>
      rows.sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        return tb - ta;
      });

    const reqQuery = hasRole(['super_admin'])
      ? query(collection(db, 'menu_change_requests'), limit(60))
      : query(collection(db, 'menu_change_requests'), where('chefId', '==', firebaseUser.uid), limit(60));

    const unsubs = [
      onSnapshot(
        query(collection(db, 'orders'), limit(80)),
        (snap) =>
          setOrders(sortDesc(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) })))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
      ),
      onSnapshot(
        reqQuery,
        (snap) =>
          setMyRequests(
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
    ];

    return () => unsubs.forEach((u) => u());
  }, [authReady, firebaseUser, canAccess, hasRole]);

  const activeKitchenOrders = useMemo(
    () => orders.filter((o) => !['completed', 'delivered', 'collected', 'cancelled'].includes(o.status)),
    [orders]
  );

  const pendingCount = useMemo(
    () => myRequests.filter((r) => r.status === 'pending').length,
    [myRequests]
  );

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Select a JPG, PNG, or WebP photo.');
      return;
    }
    setUploadingImage(true);
    try {
      const compressed = await compressDishImage(file);
      setForm((prev) => ({ ...prev, imageUrl: compressed }));
      toast.success('Photo attached! Submit for Admin approval.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Photo compression failed.');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleSubmitMenuChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;

    const price = Number(form.price);
    const prepTimeMins = Number(form.prepTimeMins);
    const dailyQuantity = Number(form.dailyQuantity);

    if (!form.nameEn.trim() || !form.descEn.trim() || Number.isNaN(price) || price < 0) {
      toast.error('Please enter dish name, description, and valid rate (₹).');
      return;
    }
    if (form.imageUrl.trim() && !isSafeImageUrl(form.imageUrl)) {
      toast.error('Use an uploaded photo or a valid https:// image URL.');
      return;
    }

    setSubmittingProposal(true);
    const reqId = generateDocId('mreq');
    try {
      const payload: Record<string, unknown> = {
        actionType,
        ...(actionType === 'update' && selectedDishId ? { targetItemId: selectedDishId } : {}),
        chefId: firebaseUser.uid,
        chefName: profile.displayName || 'AKZ Chef',
        status: 'pending',
        proposedData: {
          categoryId: form.categoryId || categories[0]?.id || 'cat_meals',
          nameEn: form.nameEn.trim(),
          nameTa: form.nameTa.trim() || form.nameEn.trim(),
          descEn: form.descEn.trim(),
          descTa: form.descTa.trim() || form.descEn.trim(),
          price: Math.max(0, price),
          imageUrl: form.imageUrl.trim() || '/src/assets/images/dish_mini_tiffin_combo_1796661010936.jpg',
          isVeg: Boolean(form.isVeg),
          spiceLevel: form.spiceLevel,
          prepTimeMins: Math.max(5, Math.min(240, prepTimeMins || 20)),
          dailyQuantity: Math.max(0, Math.min(5000, dailyQuantity || 20)),
          portionLabel: form.portionLabel.trim() || '1 Serving',
          orderTiming: form.orderTiming.trim() || '08:00 AM - 09:30 PM',
          available: Boolean(form.available),
        },
        ...(form.chefNote.trim() ? { chefNote: form.chefNote.trim().slice(0, 400) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'menu_change_requests', reqId), payload);
      await logActivity(
        'chef_menu_change_proposed',
        'menu_change_request',
        reqId,
        `Proposed ${actionType} for ${form.nameEn.trim()} (awaiting Admin approval)`
      );
      toast.success('Submitted to Admin Console! Customers will see this only after Admin approves.');
      setForm((prev) => ({ ...prev, chefNote: '' }));
      setTab('requests');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `menu_change_requests/${reqId}`);
    } finally {
      setSubmittingProposal(false);
    }
  };

  const handleWithdrawRequest = async (reqId: string) => {
    try {
      await deleteDoc(doc(db, 'menu_change_requests', reqId));
      toast.success('Pending change request withdrawn.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `menu_change_requests/${reqId}`);
    }
  };

  const runCookingAction = async (order: OrderRecord, action: () => Promise<void>) => {
    setBusyOrderId(order.id);
    try {
      await action();
    } finally {
      setBusyOrderId(null);
    }
  };

  if (!authReady) {
    return <div className="mx-auto max-w-5xl px-4 py-20 text-center text-sm text-slate-500">Loading Chef Console...</div>;
  }

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center space-y-4">
        <ChefHat className="mx-auto h-12 w-12 text-[#15803D]" />
        <h1 className="font-editorial text-2xl font-bold text-slate-900">AKZ Chef Console</h1>
        <p className="text-sm text-slate-600">
          Sign in with your Chef or Admin Username/Password or Google account to cook orders, coordinate with Delivery Partners, and submit menu/price/photo updates for Admin approval.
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
        <h1 className="font-editorial text-2xl font-bold text-slate-900">Chef Console Access Required</h1>
        <p className="text-sm text-slate-600">
          Your account ({profile?.email}) is registered as a Customer. Ask Admin in Admin Console → Chefs & Delivery to grant you the Chef role.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-sky-200 pb-5">
        <div className="flex items-center gap-3.5">
          <img
            src="/assets/aistudio/AKZ_Cloud_Kitchens_Chef_Logo_67d24027.png"
            alt="AKZ Cloud Kitchens Logo"
            className="h-14 w-auto object-contain rounded-xl bg-white p-1.5 border border-sky-200 shrink-0 shadow-xs"
          />
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#15803D]">
              {kitchen.nameEn} · Chef Station
            </p>
            <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-slate-900">
              {activeLanguage === 'ta' ? 'சமையல்காரர் பிரிவு' : 'Chef Console'}
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">
              {profile?.displayName} · {activeKitchenOrders.length} active orders · {pendingCount} awaiting Admin approval
            </p>
          </div>
        </div>
      </div>

      {/* 4 Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { id: 'cooking' as const, label: `Cooking Queue (${activeKitchenOrders.length})`, icon: ChefHat },
          { id: 'propose' as const, label: 'Edit Menu / Rate / Timing', icon: Edit3 },
          { id: 'requests' as const, label: `My Proposals (${pendingCount} pending)`, icon: FileCheck2 },
          { id: 'delivery' as const, label: `Delivery Partners (${deliveryPartners.length})`, icon: Bike },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              tab === id
                ? 'border-[#15803D] bg-[#15803D] text-white shadow-xs'
                : 'border-sky-200 bg-white text-slate-700 hover:bg-[#F0F9FF]'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: ACTIVE COOKING QUEUE + SHARED DELIVERY PARTNER DETAILS */}
      {tab === 'cooking' && (
        <div className="space-y-5">
          {activeKitchenOrders.length === 0 ? (
            <div className="rounded-xl border border-sky-200 bg-white p-12 text-center space-y-2">
              <ChefHat className="mx-auto h-9 w-9 text-sky-300" />
              <p className="text-base font-semibold text-slate-800">No active cooking orders right now</p>
              <p className="text-xs text-slate-500">Orders confirmed by Admin appear here immediately.</p>
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              {activeKitchenOrders.map((order) => {
                const busy = busyOrderId === order.id;
                const recipeOpen = expandedRecipeOrderId === order.id;
                return (
                  <article
                    key={order.id}
                    className="rounded-xl border border-sky-200 bg-white p-5 flex flex-col justify-between space-y-4 shadow-xs"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2 border-b border-sky-100 pb-3">
                        <div>
                          <p className="font-mono text-base font-bold text-slate-900">{order.orderNumber}</p>
                          <p className="text-xs text-slate-500">{formatFirestoreDate(order.createdAt)}</p>
                        </div>
                        <span className="text-xs font-bold uppercase text-[#0284C7]">
                          {order.status.replace(/_/g, ' ')}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {order.items.map((line, idx) => (
                          <div key={`${line.foodItemId}-${idx}`} className="flex justify-between text-sm">
                            <span className="font-semibold text-slate-900">
                              {line.quantity} × {activeLanguage === 'ta' ? line.nameTa : line.nameEn}
                            </span>
                            <span className="font-mono text-xs text-slate-600">{formatINR(line.lineTotal)}</span>
                          </div>
                        ))}
                      </div>

                      {order.specialInstructions && (
                        <p className="rounded-lg bg-pink-50 border border-pink-200 px-3 py-2 text-xs text-pink-950">
                          <strong>Customer Note:</strong> {order.specialInstructions}
                        </p>
                      )}

                      {/* Customer Contact */}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs">
                        <span className="font-semibold text-slate-800">Customer: {order.customerName}</span>
                        <a
                          href={`tel:${order.customerPhone.replace(/\s+/g, '')}`}
                          className="inline-flex items-center gap-1 font-semibold text-[#0284C7] hover:underline"
                        >
                          <Phone className="h-3.5 w-3.5" />
                          {order.customerPhone}
                        </a>
                      </div>

                      {/* Shared Delivery Partner Details Card (Requirement #8) */}
                      {order.fulfillmentType === 'delivery' && (
                        <div className="rounded-lg border border-sky-200 bg-[#F0F9FF] p-3 text-xs space-y-1">
                          <p className="font-bold text-[#0C4A6E] flex items-center gap-1.5">
                            <Bike className="h-3.5 w-3.5 text-[#0284C7]" />
                            Delivery Partner Details
                          </p>
                          {order.assignedDeliveryName ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div>
                                <p className="font-semibold text-slate-900">{order.assignedDeliveryName}</p>
                                <p className="text-[11px] text-slate-600">
                                  {order.assignedDeliveryVehicle || 'Assigned Rider'} ·{' '}
                                  {order.liveTracking?.statusNote || order.status.replace(/_/g, ' ')}
                                </p>
                              </div>
                              {order.assignedDeliveryPhone && (
                                <a
                                  href={`tel:${order.assignedDeliveryPhone.replace(/\s+/g, '')}`}
                                  className="inline-flex items-center gap-1 rounded-md bg-[#15803D] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#166534]"
                                >
                                  <Phone className="h-3 w-3" />
                                  {order.assignedDeliveryPhone}
                                </a>
                              )}
                            </div>
                          ) : (
                            <p className="text-slate-600">
                              Awaiting Delivery Partner assignment from Admin / Delivery Console.
                            </p>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => setExpandedRecipeOrderId(recipeOpen ? null : order.id)}
                        className="text-xs font-semibold text-[#0284C7] hover:underline cursor-pointer"
                      >
                        {recipeOpen ? 'Hide Recipe Steps' : 'View Bilingual Recipe Steps'}
                      </button>

                      {recipeOpen && (
                        <div className="rounded-lg border border-sky-200 bg-sky-50/40 p-3 space-y-2 text-xs">
                          {order.items.map((line, idx) => {
                            const dish = allFoodItems.find((f) => f.id === line.foodItemId);
                            const steps =
                              activeLanguage === 'ta'
                                ? dish?.recipeStepsTa || dish?.recipeStepsEn || []
                                : dish?.recipeStepsEn || [];
                            return (
                              <div key={idx}>
                                <p className="font-semibold text-slate-900">{line.nameEn}</p>
                                <ol className="list-decimal pl-4 text-slate-700 space-y-0.5">
                                  {(steps.length > 0 ? steps : ['Cook fresh to AKZ homestyle standard.']).map((s, si) => (
                                    <li key={si}>{s}</li>
                                  ))}
                                </ol>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2 border-t border-sky-100">
                      {(order.status === 'placed' || order.status === 'confirmed' || order.status === 'assigned') && (
                        <Button
                          size="md"
                          className="flex-1"
                          disabled={busy}
                          onClick={() =>
                            runCookingAction(order, () =>
                              transitionOrderStatus(order, 'preparing', {
                                assignedChefId: firebaseUser.uid,
                                assignedChefName: profile?.displayName || 'Chef',
                                note: 'Chef started cooking',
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
                            runCookingAction(order, () =>
                              transitionOrderStatus(order, 'ready', {
                                qualityChecked: true,
                                packingVerified: true,
                                note: 'Packed & Ready for Delivery Partner pickup',
                              })
                            )
                          }
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Packed & Ready for Pickup
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PROPOSE MENU CHANGES (PICTURE, MENU, RATE, QUANTITY, ORDER TIMING) */}
      {tab === 'propose' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-950 space-y-1">
              <p className="font-bold text-sm">Admin Final Approval Required</p>
              <p>
                Changes made here to <strong>Picture, Menu Name/Description, Rate (₹), Daily Quantity/Portion, and Order Timing</strong> are submitted to the <strong>Admin Console</strong>. Customers can view these updates in the Customer Console only after Admin approves them.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={actionType === 'update' ? 'primary' : 'outline'}
              onClick={() => {
                setActionType('update');
                if (allFoodItems[0]) populateFromDish(allFoodItems[0]);
              }}
            >
              <Edit3 className="h-4 w-4" />
              Edit Existing Dish
            </Button>
            <Button
              type="button"
              size="sm"
              variant={actionType === 'create' ? 'primary' : 'outline'}
              onClick={() => {
                setActionType('create');
                setSelectedDishId('');
                setForm({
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
                  orderTiming: '11:30 AM - 09:30 PM',
                  available: true,
                  chefNote: '',
                });
              }}
            >
              <Plus className="h-4 w-4" />
              Propose New Dish
            </Button>
          </div>

          <form
            onSubmit={handleSubmitMenuChange}
            className="rounded-xl border border-sky-200 bg-white p-5 space-y-4 shadow-xs"
          >
            {actionType === 'update' && (
              <div>
                <label className="text-xs font-semibold text-slate-700">Select Dish to Modify</label>
                <Select
                  value={selectedDishId}
                  onChange={(e) => {
                    const dish = allFoodItems.find((f) => f.id === e.target.value);
                    if (dish) populateFromDish(dish);
                  }}
                  className="mt-1"
                >
                  {allFoodItems.map((dish) => (
                    <option key={dish.id} value={dish.id}>
                      {dish.nameEn} — {formatINR(dish.price)} ({dish.orderTiming || '08:00 AM - 09:30 PM'})
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {/* 1. Dish Picture */}
            <div className="rounded-xl border border-sky-200 bg-[#F0F9FF] p-4 space-y-2.5">
              <p className="text-xs font-bold text-[#0C4A6E]">1. Dish Picture</p>
              <div className="flex flex-wrap items-center gap-4">
                {form.imageUrl ? (
                  <img
                    src={form.imageUrl}
                    alt="Proposed dish preview"
                    className="h-20 w-28 rounded-lg object-cover border border-sky-200 bg-white"
                  />
                ) : (
                  <div className="flex h-20 w-28 items-center justify-center rounded-lg border border-dashed border-sky-300 bg-white text-sky-400">
                    <Camera className="h-6 w-6" />
                  </div>
                )}
                <div className="flex-1 space-y-2 min-w-[200px]">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0284C7] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0369A1]">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingImage ? 'Compressing photo...' : 'Upload New Photo'}
                    <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                  </label>
                  <Input
                    value={form.imageUrl}
                    onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                    placeholder="Or paste https:// dish photo URL"
                  />
                </div>
              </div>
            </div>

            {/* 2. Menu Details */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-slate-700">2. Dish Name (English)</label>
                <Input
                  value={form.nameEn}
                  onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                  placeholder="e.g. Chettinad Chicken Biryani"
                  className="mt-1"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Dish Name (Tamil)</label>
                <Input
                  value={form.nameTa}
                  onChange={(e) => setForm({ ...form, nameTa: e.target.value })}
                  placeholder="செட்டிநாடு சிக்கன் பிரியாணி"
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Menu Category</label>
                <Select
                  value={form.categoryId}
                  onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                  className="mt-1"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameEn}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Spice Level & Veg Type</label>
                <div className="mt-1 flex items-center gap-3">
                  <Select
                    value={form.spiceLevel}
                    onChange={(e) =>
                      setForm({ ...form, spiceLevel: e.target.value as 'mild' | 'medium' | 'spicy' })
                    }
                  >
                    <option value="mild">Mild</option>
                    <option value="medium">Medium</option>
                    <option value="spicy">Spicy</option>
                  </Select>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={form.isVeg}
                      onChange={(e) => setForm({ ...form, isVeg: e.target.checked })}
                    />
                    Pure Veg
                  </label>
                </div>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Menu Description</label>
              <Textarea
                value={form.descEn}
                onChange={(e) => setForm({ ...form, descEn: e.target.value })}
                placeholder="Describe ingredients, cooking style, accompaniments..."
                className="mt-1"
                required
              />
            </div>

            {/* 3. Rate, 4. Quantity, 5. Timing of Order */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="text-xs font-semibold text-slate-700">3. Rate (₹ INR)</label>
                <Input
                  type="number"
                  min="1"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  className="mt-1 font-mono"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">4. Daily Quantity (Plates)</label>
                <Input
                  type="number"
                  min="0"
                  max="5000"
                  value={form.dailyQuantity}
                  onChange={(e) => setForm({ ...form, dailyQuantity: e.target.value })}
                  className="mt-1 font-mono"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Portion / Quantity Label</label>
                <Input
                  value={form.portionLabel}
                  onChange={(e) => setForm({ ...form, portionLabel: e.target.value })}
                  placeholder="e.g. 500g Box / 3 pcs"
                  className="mt-1"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Prep Time (mins)</label>
                <Input
                  type="number"
                  min="5"
                  max="240"
                  value={form.prepTimeMins}
                  onChange={(e) => setForm({ ...form, prepTimeMins: e.target.value })}
                  className="mt-1 font-mono"
                  required
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-[#0284C7]" />
                  5. Timing of Order (Available Window)
                </label>
                <Input
                  value={form.orderTiming}
                  onChange={(e) => setForm({ ...form, orderTiming: e.target.value })}
                  placeholder="e.g. 11:30 AM - 03:30 PM, 07:00 PM - 10:00 PM"
                  className="mt-1"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Note for Admin Reviewer</label>
                <Input
                  value={form.chefNote}
                  onChange={(e) => setForm({ ...form, chefNote: e.target.value })}
                  placeholder="e.g. Updated fresh photo & weekend batch quantity"
                  className="mt-1"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-sky-100">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.available}
                  onChange={(e) => setForm({ ...form, available: e.target.checked })}
                />
                Mark dish Available once approved
              </label>
              <Button type="submit" size="lg" disabled={submittingProposal}>
                <Send className="h-4 w-4" />
                {submittingProposal ? 'Submitting...' : 'Submit for Admin Approval'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: MY SUBMITTED MENU CHANGE PROPOSALS */}
      {tab === 'requests' && (
        <div className="space-y-4">
          {myRequests.length === 0 ? (
            <div className="rounded-xl border border-sky-200 bg-white p-10 text-center space-y-2">
              <FileCheck2 className="mx-auto h-8 w-8 text-sky-300" />
              <p className="text-sm font-semibold text-slate-800">No menu change requests submitted yet</p>
              <p className="text-xs text-slate-500">
                Use the Edit Menu / Rate / Timing tab to propose updates for Admin approval.
              </p>
            </div>
          ) : (
            myRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-xl border border-sky-200 bg-white p-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5">
                  {req.proposedData.imageUrl && (
                    <img
                      src={req.proposedData.imageUrl}
                      alt={req.proposedData.nameEn}
                      className="h-16 w-20 rounded-lg object-cover border border-sky-200 shrink-0"
                    />
                  )}
                  <div className="space-y-1">
                    <p className="font-bold text-slate-900">
                      {req.proposedData.nameEn}{' '}
                      <span className="font-mono text-[#15803D]">{formatINR(req.proposedData.price)}</span>
                    </p>
                    <p className="text-xs text-slate-600">
                      Qty: {req.proposedData.dailyQuantity}/day ({req.proposedData.portionLabel}) · Timing:{' '}
                      {req.proposedData.orderTiming}
                    </p>
                    {req.reviewNote && (
                      <p className="text-xs text-slate-700">
                        <strong>Admin Review:</strong> {req.reviewNote}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs font-bold uppercase ${
                      req.status === 'approved'
                        ? 'text-[#15803D]'
                        : req.status === 'rejected'
                          ? 'text-[#B91C1C]'
                          : 'text-amber-700'
                    }`}
                  >
                    {req.status === 'pending'
                      ? 'Pending Admin Approval'
                      : req.status === 'approved'
                        ? 'Approved & Live'
                        : 'Rejected'}
                  </span>
                  {req.status === 'pending' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleWithdrawRequest(req.id)}
                      aria-label="Withdraw request"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-600" />
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 4: SHARED DELIVERY PARTNERS DIRECTORY */}
      {tab === 'delivery' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-sky-200 bg-[#F0F9FF] p-4">
            <h2 className="text-base font-bold text-[#0C4A6E]">
              Active Delivery Partners Directory (Shared with Chef Console)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Contact assigned or on-duty AKZ delivery partners directly when food is packed and ready for pickup.
            </p>
          </div>

          {deliveryPartners.length === 0 ? (
            <div className="rounded-xl border border-sky-200 bg-white p-8 text-center text-sm text-slate-500">
              No delivery partners registered yet.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {deliveryPartners.map((dp) => (
                <div
                  key={dp.id}
                  className="rounded-xl border border-sky-200 bg-white p-4 space-y-2.5 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-100 text-[#0284C7]">
                        <Bike className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="font-bold text-slate-900 text-sm">{dp.name}</p>
                        <p className="text-xs text-slate-500 capitalize">
                          {dp.vehicleType.replace('_', ' ')} · <span className="font-mono">{dp.vehicleNumber}</span>
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold ${dp.isAvailable ? 'text-[#15803D]' : 'text-slate-400'}`}
                    >
                      {dp.isAvailable ? 'On Duty' : 'Offline'}
                    </span>
                  </div>
                  <a
                    href={`tel:${dp.phone.replace(/\s+/g, '')}`}
                    className="flex items-center justify-center gap-2 rounded-lg bg-[#15803D] px-3 py-2 text-xs font-semibold text-white hover:bg-[#166534] transition"
                  >
                    <Phone className="h-3.5 w-3.5" />
                    Call Partner ({dp.phone})
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
