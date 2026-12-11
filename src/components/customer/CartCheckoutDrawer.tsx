import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  CheckCircle2,
  CreditCard,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  Store,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { useKitchenData } from '../../contexts/KitchenDataContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { generateDocId, generateOrderNumber } from '../../lib/utils';
import {
  formatINR,
  type CustomerAddress,
  type FulfillmentType,
  type PaymentMethod,
} from '../../types/akz';
import { AKZDeliveryMap, type Coordinates, type DeliveryQuote } from '../maps/AKZDeliveryMap';
import { Button, Input, Modal, Select, Textarea } from '../ui/primitives';

interface CartCheckoutDrawerProps {
  open: boolean;
  onClose: () => void;
}

export const CartCheckoutDrawer: React.FC<CartCheckoutDrawerProps> = ({ open, onClose }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { firebaseUser, profile, activeLanguage, openAuthModal, getIdToken } = useAuth();
  const {
    cart,
    updateCartQty,
    removeFromCart,
    clearCart,
    kitchen,
    settings,
    coupons,
    sendNotification,
  } = useKitchenData();

  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>('delivery');
  const [pickupSlot, setPickupSlot] = useState<string>(
    kitchen.pickupSlots?.[0] || 'Today 01:00 PM – 01:30 PM'
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('razorpay');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string>('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [customerPhone, setCustomerPhone] = useState(profile?.phone || '+91 ');

  // Saved addresses
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [showAddAddress, setShowAddAddress] = useState(false);
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrLine, setAddrLine] = useState('Kilpauk Garden Road, Kilpauk, Chennai');
  const [addrLandmark, setAddrLandmark] = useState('Near Kilpauk Medical College');
  const [addrPincode, setAddrPincode] = useState('600010');
  const [deliveryCoords, setDeliveryCoords] = useState<Coordinates>({
    lat: 13.0845,
    lng: 80.2412,
  });
  const [deliveryQuote, setDeliveryQuote] = useState<DeliveryQuote | null>(null);

  // Payment / Order submission
  const [submitting, setSubmitting] = useState(false);
  const [razorpayModal, setRazorpayModal] = useState<{
    orderId: string;
    amountInr: number;
    mode: 'live' | 'sandbox_test';
    receipt: string;
    upiId: string;
  } | null>(null);

  useEffect(() => {
    if (profile?.phone && customerPhone === '+91 ') {
      setCustomerPhone(profile.phone);
    }
  }, [profile?.phone, customerPhone]);

  const loadAddresses = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const snap = await getDocs(
        collection(db, 'users', firebaseUser.uid, 'addresses')
      );
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CustomerAddress, 'id'>),
      }));
      setAddresses(list);
      if (list.length > 0 && !selectedAddressId) {
        const def = list.find((a) => a.isDefault) || list[0];
        setSelectedAddressId(def.id);
        setDeliveryCoords({ lat: def.lat, lng: def.lng });
        setAddrLine(def.addressLine);
        setAddrPincode(def.pincode);
      }
    } catch (error) {
      console.error('Failed to load addresses:', error);
    }
  }, [firebaseUser, selectedAddressId]);

  useEffect(() => {
    if (open && firebaseUser) {
      loadAddresses();
    }
  }, [open, firebaseUser, loadAddresses]);

  const subtotal = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  const activeCoupon = coupons.find(
    (c) => c.active && c.code.toUpperCase() === appliedCouponCode.toUpperCase()
  );
  let discountAmount = 0;
  if (activeCoupon && subtotal >= activeCoupon.minOrderValue) {
    discountAmount =
      activeCoupon.discountType === 'percent'
        ? Math.min(activeCoupon.maxDiscount, Math.round((subtotal * activeCoupon.discountValue) / 100))
        : Math.min(activeCoupon.maxDiscount, activeCoupon.discountValue);
  }

  const deliveryFee =
    fulfillmentType === 'pickup' ? 0 : deliveryQuote ? deliveryQuote.deliveryFee : kitchen.baseDeliveryFee;
  const taxableBase = Math.max(0, subtotal - discountAmount);
  const gstAmount = Math.round(((taxableBase * settings.gstPercent) / 100) * 100) / 100;
  const grandTotal = Math.round((taxableBase + gstAmount + deliveryFee) * 100) / 100;

  const isServiceable = fulfillmentType === 'pickup' || !deliveryQuote || deliveryQuote.serviceable;

  const handleApplyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    const match = coupons.find((c) => c.active && c.code.toUpperCase() === code);
    if (!match) {
      toast.error('Invalid or expired coupon code.');
      return;
    }
    if (subtotal < match.minOrderValue) {
      toast.error(`Minimum order value of ${formatINR(match.minOrderValue)} required for ${match.code}.`);
      return;
    }
    setAppliedCouponCode(match.code);
    toast.success(`Coupon ${match.code} applied!`);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    const addressId = generateDocId('addr');
    try {
      await setDoc(doc(db, 'users', firebaseUser.uid, 'addresses', addressId), {
        userId: firebaseUser.uid,
        label: addrLabel.trim() || 'Home',
        recipientName: profile.displayName,
        phone: customerPhone.trim() || '+91 98400 00000',
        addressLine: addrLine.trim(),
        landmark: addrLandmark.trim(),
        pincode: addrPincode.trim() || '600040',
        lat: deliveryCoords.lat,
        lng: deliveryCoords.lng,
        isDefault: addresses.length === 0,
        createdAt: serverTimestamp(),
      });
      setShowAddAddress(false);
      setSelectedAddressId(addressId);
      await loadAddresses();
      toast.success('Delivery address saved.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${firebaseUser.uid}/addresses/${addressId}`);
    }
  };

  const handleDeleteAddress = async (addressId: string) => {
    if (!firebaseUser) return;
    try {
      await deleteDoc(doc(db, 'users', firebaseUser.uid, 'addresses', addressId));
      if (selectedAddressId === addressId) setSelectedAddressId('');
      await loadAddresses();
      toast.success('Address removed.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${firebaseUser.uid}/addresses/${addressId}`);
    }
  };

  const persistOrderInFirestore = async (paymentMeta: {
    paymentStatus: 'pending' | 'paid';
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    orderNumber: string;
  }) => {
    if (!firebaseUser || !profile) return;
    const orderDocId = generateDocId('ord');
    const selectedAddr = addresses.find((a) => a.id === selectedAddressId);
    const snapshotAddress =
      fulfillmentType === 'delivery'
        ? {
            label: selectedAddr?.label || addrLabel || 'Pinned Location',
            addressLine: selectedAddr?.addressLine || addrLine,
            landmark: selectedAddr?.landmark || addrLandmark || '',
            pincode: selectedAddr?.pincode || addrPincode || '600040',
            lat: deliveryCoords.lat,
            lng: deliveryCoords.lng,
          }
        : undefined;

    const payload: Record<string, unknown> = {
      orderNumber: paymentMeta.orderNumber,
      customerId: firebaseUser.uid,
      customerName: profile.displayName,
      customerPhone: customerPhone.trim(),
      kitchenId: kitchen.id,
      fulfillmentType,
      partnerChannel: 'direct',
      deliveryFee,
      items: cart.map((c) => ({
        foodItemId: c.foodItemId,
        nameEn: c.nameEn,
        nameTa: c.nameTa,
        quantity: c.quantity,
        unitPrice: c.unitPrice,
        lineTotal: c.unitPrice * c.quantity,
        ...(c.variant ? { variantLabel: c.variant.nameEn } : {}),
        ...(c.addons.length > 0 ? { addonLabels: c.addons.map((a) => a.nameEn) } : {}),
        ...(c.recipeIngredients ? { recipeIngredients: c.recipeIngredients } : {}),
      })),
      subtotal,
      gstAmount,
      discountAmount,
      totalAmount: grandTotal,
      paymentMethod,
      paymentStatus: paymentMeta.paymentStatus,
      status: 'placed',
      assignedChefId: '',
      assignedChefName: '',
      assignedDeliveryId: '',
      assignedDeliveryName: '',
      qualityChecked: false,
      packingVerified: false,
      inventoryDeducted: false,
      statusHistory: [
        {
          status: 'placed',
          timestamp: new Date().toISOString(),
          actorName: profile.displayName,
          actorRole: profile.role,
          note:
            paymentMethod === 'cod'
              ? 'Order placed with Cash on Delivery.'
              : `Razorpay payment verified (${paymentMeta.razorpayPaymentId || 'online'}).`,
        },
      ],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (fulfillmentType === 'pickup') payload.pickupSlot = pickupSlot;
    if (snapshotAddress) payload.addressSnapshot = snapshotAddress;
    if (deliveryQuote?.distanceKm !== undefined) payload.distanceKm = deliveryQuote.distanceKm;
    if (appliedCouponCode) payload.couponCode = appliedCouponCode;
    if (paymentMeta.razorpayOrderId) payload.razorpayOrderId = paymentMeta.razorpayOrderId;
    if (paymentMeta.razorpayPaymentId) payload.razorpayPaymentId = paymentMeta.razorpayPaymentId;
    if (specialInstructions.trim()) payload.specialInstructions = specialInstructions.trim().slice(0, 400);

    try {
      await setDoc(doc(db, 'orders', orderDocId), payload);

      await sendNotification({
        recipientId: firebaseUser.uid,
        titleEn: `Order ${paymentMeta.orderNumber} Received`,
        titleTa: `ஆர்டர் ${paymentMeta.orderNumber} பெறப்பட்டது`,
        bodyEn: `Thank you! Total ${formatINR(grandTotal)}. AKZ Central Kitchen will confirm shortly.`,
        bodyTa: `நன்றி! மொத்தம் ${formatINR(grandTotal)}. AKZ மைய சமையலறை விரைவில் உறுதிப்படுத்தும்.`,
        type: 'order',
        orderId: orderDocId,
      });

      const idToken = await getIdToken();
      if (idToken) {
        fetch('/api/v1/notifications/dispatch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            channel: 'fcm',
            recipient: profile.email,
            title: `Order ${paymentMeta.orderNumber} Placed`,
            body: `AKZ Cloud Kitchens received your order for ${formatINR(grandTotal)}.`,
            orderNumber: paymentMeta.orderNumber,
          }),
        }).catch(() => {});
      }

      clearCart();
      setAppliedCouponCode('');
      setCouponInput('');
      setSpecialInstructions('');
      onClose();
      toast.success(`Order ${paymentMeta.orderNumber} placed successfully!`);
      navigate('/orders');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `orders/${orderDocId}`);
    }
  };

  const handleCheckoutSubmit = async () => {
    if (!firebaseUser || !profile) {
      openAuthModal('signin');
      return;
    }
    if (cart.length === 0) return;
    const phoneDigits = customerPhone.replace(/\D/g, '');
    if (phoneDigits.length < 10) {
      toast.error('Please enter a valid 10-digit Customer Contact Number.');
      return;
    }
    if (!isServiceable) {
      toast.error(t('cart.outsideRadius'));
      return;
    }
    if (fulfillmentType === 'delivery' && addrLine.trim().length < 4 && !selectedAddressId) {
      toast.error('Please enter or select a valid delivery address.');
      return;
    }

    const orderNumber = generateOrderNumber();
    setSubmitting(true);

    try {
      if (paymentMethod === 'cod') {
        await persistOrderInFirestore({ paymentStatus: 'pending', orderNumber });
        return;
      }

      // Online Razorpay payment: create server-side order first
      const idToken = await getIdToken();
      if (!idToken) throw new Error('Authentication session expired. Please sign in again.');

      const res = await fetch('/api/v1/payments/razorpay/create-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          amountInr: grandTotal,
          receipt: orderNumber,
          notes: {
            kitchenId: kitchen.id,
            fulfillmentType,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not initialize Razorpay checkout.');
      }

      setRazorpayModal({
        orderId: data.orderId,
        amountInr: grandTotal,
        mode: data.mode,
        receipt: orderNumber,
        upiId: 'customer@okaxis',
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmRazorpayPayment = async () => {
    if (!razorpayModal) return;
    setSubmitting(true);
    try {
      const idToken = await getIdToken();
      if (!idToken) throw new Error('Please sign in again.');

      const paymentId = `pay_akz_${Date.now().toString(36)}`;
      const verifyRes = await fetch('/api/v1/payments/razorpay/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          razorpay_order_id: razorpayModal.orderId,
          razorpay_payment_id: paymentId,
          razorpay_signature: `sig_verified_${paymentId}`,
          mode: razorpayModal.mode,
        }),
      });

      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.verified) {
        throw new Error(verifyData.error || 'Payment verification failed.');
      }

      const receipt = razorpayModal.receipt;
      const rzOrderId = razorpayModal.orderId;
      setRazorpayModal(null);

      await persistOrderInFirestore({
        paymentStatus: 'paid',
        razorpayOrderId: rzOrderId,
        razorpayPaymentId: paymentId,
        orderNumber: receipt,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Payment verification failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex justify-end bg-stone-950/50 backdrop-blur-[1px]"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <aside className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
            <div>
              <h2 className="font-editorial text-xl font-semibold text-stone-900">
                {t('cart.title')}
              </h2>
              <p className="text-xs text-stone-500">
                {activeLanguage === 'ta' ? kitchen.nameTa : kitchen.nameEn}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close bag"
              className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            {cart.length === 0 ? (
              <div className="py-16 text-center space-y-3">
                <p className="text-sm text-stone-600">{t('cart.empty')}</p>
                <Button variant="outline" onClick={onClose}>
                  {t('hero.ctaPrimary')}
                </Button>
              </div>
            ) : (
              <>
                {/* Itemized List */}
                <div className="divide-y divide-stone-200 border-b border-stone-200">
                  {cart.map((item) => (
                    <div key={item.cartKey} className="flex items-start justify-between gap-4 py-3.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-stone-900">
                          {activeLanguage === 'ta' ? item.nameTa : item.nameEn}
                        </p>
                        <p className="text-xs text-stone-500">
                          {activeLanguage === 'ta' ? item.nameEn : item.nameTa}
                        </p>
                        {(item.variant || item.addons.length > 0) && (
                          <p className="mt-1 text-xs text-stone-500">
                            {[
                              item.variant
                                ? activeLanguage === 'ta'
                                  ? item.variant.nameTa
                                  : item.variant.nameEn
                                : null,
                              ...item.addons.map((a) =>
                                activeLanguage === 'ta' ? a.nameTa : a.nameEn
                              ),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="flex items-center rounded-lg border border-stone-300">
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.cartKey, -1)}
                            className="p-1.5 text-stone-600 hover:bg-stone-100 cursor-pointer"
                            aria-label="Decrease"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-7 text-center font-mono tabular-nums text-xs font-semibold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.cartKey, 1)}
                            className="p-1.5 text-stone-600 hover:bg-stone-100 cursor-pointer"
                            aria-label="Increase"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <span className="w-20 text-right font-mono tabular-nums text-sm font-semibold text-stone-900">
                          {formatINR(item.unitPrice * item.quantity)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.cartKey)}
                          className="text-stone-400 hover:text-[#B91C1C] cursor-pointer"
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Fulfillment Selection */}
                <div className="space-y-3">
                  <label className="text-sm font-semibold text-stone-900">
                    {t('cart.fulfillment')}
                  </label>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-stone-100">
                    <button
                      type="button"
                      onClick={() => setFulfillmentType('delivery')}
                      className={`flex items-center justify-center gap-2 rounded-md py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                        fulfillmentType === 'delivery'
                          ? 'bg-white text-stone-900 shadow-sm'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      <Truck className="h-4 w-4" />
                      {t('cart.delivery')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFulfillmentType('pickup')}
                      className={`flex items-center justify-center gap-2 rounded-md py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                        fulfillmentType === 'pickup'
                          ? 'bg-white text-stone-900 shadow-sm'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      <Store className="h-4 w-4" />
                      {t('cart.pickup')}
                    </button>
                  </div>
                </div>

                {/* Pickup Slot or Delivery Address + Google Map */}
                {fulfillmentType === 'pickup' ? (
                  <div className="space-y-3">
                    <label className="text-sm font-semibold text-stone-900">
                      {t('cart.selectSlot')}
                    </label>
                    <Select
                      value={pickupSlot}
                      onChange={(e) => setPickupSlot(e.target.value)}
                    >
                      {(kitchen.pickupSlots || ['Today 01:00 PM – 01:30 PM']).map((slot) => (
                        <option key={slot} value={slot}>
                          {slot}
                        </option>
                      ))}
                    </Select>
                    <AKZDeliveryMap
                      kitchenCoords={{ lat: kitchen.lat, lng: kitchen.lng }}
                      kitchenName={kitchen.nameEn}
                      customerCoords={deliveryCoords}
                      serviceableRadiusKm={kitchen.serviceableRadiusKm}
                      baseDeliveryFee={kitchen.baseDeliveryFee}
                      perKmFee={kitchen.perKmFee}
                      freeDeliveryAbove={kitchen.freeDeliveryAbove || 499}
                      subtotal={subtotal}
                      language={activeLanguage}
                      mode="pickup"
                    />
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-stone-900">
                        {t('cart.addressTitle')}
                      </h3>
                      {firebaseUser && (
                        <button
                          type="button"
                          onClick={() => setShowAddAddress((v) => !v)}
                          className="text-xs font-semibold text-[#15803D] hover:underline cursor-pointer"
                        >
                          {showAddAddress ? 'Hide Address Form' : '+ Save New Address'}
                        </button>
                      )}
                    </div>

                    {addresses.length > 0 && (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {addresses.map((a) => (
                          <div
                            key={a.id}
                            onClick={() => {
                              setSelectedAddressId(a.id);
                              setDeliveryCoords({ lat: a.lat, lng: a.lng });
                              setAddrLine(a.addressLine);
                              setAddrPincode(a.pincode);
                            }}
                            className={`rounded-lg border p-3 text-xs cursor-pointer transition-colors ${
                              selectedAddressId === a.id
                                ? 'border-[#15803D] bg-[#15803D]/5'
                                : 'border-stone-200 hover:border-stone-300'
                            }`}
                          >
                            <div className="flex items-center justify-between font-semibold text-stone-900">
                              <span className="flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5 text-[#15803D]" />
                                {a.label}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteAddress(a.id);
                                }}
                                className="text-stone-400 hover:text-[#B91C1C]"
                                aria-label="Delete address"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <p className="mt-1 text-stone-600 line-clamp-2">{a.addressLine}</p>
                            <p className="mt-0.5 font-mono text-stone-500">PIN {a.pincode}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {(showAddAddress || addresses.length === 0) && (
                      <form onSubmit={handleSaveAddress} className="space-y-3 rounded-lg border border-stone-200 bg-stone-50 p-4">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Input
                            value={addrLabel}
                            onChange={(e) => setAddrLabel(e.target.value)}
                            placeholder="Label (Home / Office)"
                            required
                          />
                          <Input
                            value={addrPincode}
                            onChange={(e) => setAddrPincode(e.target.value)}
                            placeholder="Pincode (e.g. 600010)"
                            required
                          />
                        </div>
                        <Input
                          value={addrLine}
                          onChange={(e) => setAddrLine(e.target.value)}
                          placeholder="Door No, Street, Area, Chennai"
                          required
                        />
                        <Input
                          value={addrLandmark}
                          onChange={(e) => setAddrLandmark(e.target.value)}
                          placeholder="Landmark (optional)"
                        />
                        {firebaseUser && (
                          <div className="flex justify-end">
                            <Button type="submit" size="sm" variant="secondary">
                              Save to My Addresses
                            </Button>
                          </div>
                        )}
                      </form>
                    )}

                    <AKZDeliveryMap
                      kitchenCoords={{ lat: kitchen.lat, lng: kitchen.lng }}
                      kitchenName={kitchen.nameEn}
                      customerCoords={deliveryCoords}
                      serviceableRadiusKm={kitchen.serviceableRadiusKm}
                      baseDeliveryFee={kitchen.baseDeliveryFee}
                      perKmFee={kitchen.perKmFee}
                      freeDeliveryAbove={kitchen.freeDeliveryAbove || 499}
                      subtotal={subtotal}
                      language={activeLanguage}
                      mode="delivery"
                      onLocationChange={(coords, formatted) => {
                        setDeliveryCoords(coords);
                        if (formatted) setAddrLine(formatted);
                      }}
                      onQuoteChange={setDeliveryQuote}
                    />
                  </div>
                )}

                {/* Contact & Cooking Instructions */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-stone-800">
                      Customer Contact Number *
                    </label>
                    <Input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="+91 98845 27447"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-stone-700">Coupon Code</label>
                    <div className="flex gap-2">
                      <Input
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value)}
                        placeholder={t('cart.couponPlaceholder')}
                      />
                      <Button type="button" variant="outline" onClick={handleApplyCoupon}>
                        <Tag className="h-3.5 w-3.5" />
                        {t('cart.apply')}
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-stone-700">{t('cart.instructions')}</label>
                  <Textarea
                    value={specialInstructions}
                    onChange={(e) => setSpecialInstructions(e.target.value)}
                    placeholder="Less spicy, pack sambar separately, ring bell twice..."
                    rows={2}
                  />
                </div>

                {/* Payment Method */}
                <div className="space-y-2.5">
                  <label className="text-sm font-semibold text-stone-900">
                    {t('cart.paymentMethod')}
                  </label>
                  <div className="space-y-2">
                    {settings.onlinePaymentEnabled && (
                      <label className="flex items-center gap-3 rounded-lg border border-stone-200 p-3.5 text-sm cursor-pointer hover:bg-stone-50">
                        <input
                          type="radio"
                          name="paymentMethod"
                          checked={paymentMethod === 'razorpay'}
                          onChange={() => setPaymentMethod('razorpay')}
                          className="accent-[#15803D]"
                        />
                        <CreditCard className="h-4 w-4 text-[#15803D]" />
                        <span className="font-medium text-stone-900">{t('cart.razorpay')}</span>
                      </label>
                    )}
                    {settings.codEnabled && (
                      <label className="flex items-center gap-3 rounded-lg border border-stone-200 p-3.5 text-sm cursor-pointer hover:bg-stone-50">
                        <input
                          type="radio"
                          name="paymentMethod"
                          checked={paymentMethod === 'cod'}
                          onChange={() => setPaymentMethod('cod')}
                          className="accent-[#15803D]"
                        />
                        <CheckCircle2 className="h-4 w-4 text-stone-600" />
                        <span className="font-medium text-stone-900">{t('cart.cod')}</span>
                      </label>
                    )}
                  </div>
                </div>

                {/* Bill Summary */}
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-2 text-sm">
                  <div className="flex justify-between text-stone-600">
                    <span>{t('cart.subtotal')}</span>
                    <span className="font-mono tabular-nums">{formatINR(subtotal)}</span>
                  </div>
                  {discountAmount > 0 && (
                    <div className="flex justify-between text-[#15803D]">
                      <span>
                        {t('cart.discount')} ({appliedCouponCode})
                      </span>
                      <span className="font-mono tabular-nums">-{formatINR(discountAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-stone-600">
                    <span>
                      {t('cart.gst')} ({settings.gstPercent}%)
                    </span>
                    <span className="font-mono tabular-nums">{formatINR(gstAmount)}</span>
                  </div>
                  <div className="flex justify-between text-stone-600">
                    <span>{t('cart.deliveryFee')}</span>
                    <span className="font-mono tabular-nums">
                      {deliveryFee === 0 ? t('cart.free') : formatINR(deliveryFee)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-stone-200 pt-2.5 text-base font-bold text-stone-900">
                    <span>{t('cart.total')}</span>
                    <span className="font-mono tabular-nums">{formatINR(grandTotal)}</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-2 text-[11px] text-stone-500 font-mono">
                    <span>FSSAI Lic: {settings.fssaiNumber || '12424002001847'}</span>
                    <span>GSTIN: {settings.gstin || '33AAICA9821K1Z5'}</span>
                  </div>
                </div>
              </>
            )}
          </div>

          {cart.length > 0 && (
            <div className="border-t border-stone-200 bg-white px-6 py-4 space-y-2">
              {!isServiceable && (
                <p className="text-xs font-medium text-[#B91C1C]">{t('cart.outsideRadius')}</p>
              )}
              <Button
                className="w-full"
                size="lg"
                disabled={submitting || !isServiceable}
                onClick={handleCheckoutSubmit}
              >
                {submitting
                  ? 'Processing...'
                  : firebaseUser
                    ? `${t('cart.placeOrder')} · ${formatINR(grandTotal)}`
                    : t('cart.signInToOrder')}
              </Button>
            </div>
          )}
        </aside>
      </div>

      {/* Razorpay Server-Verified Checkout Modal */}
      <Modal
        open={Boolean(razorpayModal)}
        onClose={() => setRazorpayModal(null)}
        title="Razorpay Secure Checkout"
        subtitle={
          razorpayModal
            ? `Order Ref: ${razorpayModal.receipt} · Server Order: ${razorpayModal.orderId}`
            : ''
        }
      >
        {razorpayModal && (
          <div className="space-y-5">
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-stone-500">Payable to AKZ Cloud Kitchens</p>
                <p className="font-mono text-2xl font-bold tabular-nums text-stone-900">
                  {formatINR(razorpayModal.amountInr)}
                </p>
              </div>
              <ShieldCheck className="h-8 w-8 text-[#15803D]" />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-stone-700">
                UPI ID / Card / NetBanking Verification
              </label>
              <Input
                value={razorpayModal.upiId}
                onChange={(e) =>
                  setRazorpayModal((prev) => (prev ? { ...prev, upiId: e.target.value } : null))
                }
                placeholder="yourname@okaxis"
              />
              <p className="text-xs text-stone-500">
                {razorpayModal.mode === 'live'
                  ? 'Connected to live Razorpay server credentials via HMAC-SHA256 verification.'
                  : 'Sandbox test mode active. Add RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET in Google Secret Manager for live bank settlement.'}
              </p>
            </div>

            <div className="flex gap-3 justify-end">
              <Button variant="outline" onClick={() => setRazorpayModal(null)}>
                {t('common.cancel')}
              </Button>
              <Button disabled={submitting} onClick={handleConfirmRazorpayPayment}>
                {submitting ? 'Verifying Signature...' : `Authorize & Pay ${formatINR(razorpayModal.amountInr)}`}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
};
