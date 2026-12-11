import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  Bike,
  CheckCircle2,
  LocateFixed,
  MapPin,
  Navigation,
  Package,
  Phone,
  Radio,
  Save,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { LiveOrderTrackingMap } from '../components/maps/LiveOrderTrackingMap';
import { Button, Input, Select } from '../components/ui/primitives';
import { useAuth } from '../contexts/AuthContext';
import { useKitchenData } from '../contexts/KitchenDataContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  calculateDistanceKm,
  formatFirestoreDate,
  formatINR,
  type DeliveryPartnerProfile,
  type OrderRecord,
} from '../types/akz';

type DeliveryTab = 'ready' | 'active' | 'completed';

export const DeliveryPartnerConsole: React.FC = () => {
  const { firebaseUser, profile, authReady, activeLanguage, openAuthModal, hasRole } = useAuth();
  const { kitchen, transitionOrderStatus, updateOrderLiveLocation } = useKitchenData();

  const [tab, setTab] = useState<DeliveryTab>('ready');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [broadcastingOrderId, setBroadcastingOrderId] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  // Delivery Partner Profile (shared live with Chef Console & Admin Console)
  const [partnerProfile, setPartnerProfile] = useState({
    name: profile?.displayName || '',
    phone: profile?.phone || '+91 98845 27447',
    vehicleType: 'scooter' as DeliveryPartnerProfile['vehicleType'],
    vehicleNumber: 'TN 01 AK 4821',
    isAvailable: true,
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const canAccess = hasRole(['delivery_staff', 'kitchen_manager', 'super_admin']);

  useEffect(() => {
    if (!firebaseUser || !canAccess) return;
    getDoc(doc(db, 'delivery_partners', firebaseUser.uid))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data() as DeliveryPartnerProfile;
          setPartnerProfile({
            name: data.name || profile?.displayName || '',
            phone: data.phone || '+91 98845 27447',
            vehicleType: data.vehicleType || 'scooter',
            vehicleNumber: data.vehicleNumber || 'TN 01 AK 4821',
            isAvailable: data.isAvailable ?? true,
          });
        } else if (profile?.displayName) {
          setPartnerProfile((prev) => ({ ...prev, name: prev.name || profile.displayName }));
        }
      })
      .catch(() => {});
  }, [firebaseUser, canAccess, profile?.displayName]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !canAccess) return;

    const unsub = onSnapshot(
      query(collection(db, 'orders'), limit(80)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }))
          .filter((o) => o.fulfillmentType === 'delivery')
          .sort((a, b) => {
            const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
            const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
            return tb - ta;
          });
        setOrders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    return () => {
      unsub();
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, [authReady, firebaseUser, canAccess]);

  const readyOrders = useMemo(
    () => orders.filter((o) => ['confirmed', 'preparing', 'packed', 'ready'].includes(o.status)),
    [orders]
  );

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status === 'out_for_delivery'),
    [orders]
  );

  const completedOrders = useMemo(
    () => orders.filter((o) => ['delivered', 'completed'].includes(o.status)),
    [orders]
  );

  const handleSavePartnerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!partnerProfile.name.trim() || partnerProfile.phone.trim().length < 7) {
      toast.error('Please enter your name and valid mobile number.');
      return;
    }
    setSavingProfile(true);
    try {
      await setDoc(
        doc(db, 'delivery_partners', firebaseUser.uid),
        {
          uid: firebaseUser.uid,
          name: partnerProfile.name.trim(),
          phone: partnerProfile.phone.trim(),
          vehicleType: partnerProfile.vehicleType,
          vehicleNumber: partnerProfile.vehicleNumber.trim() || 'TN 01 AK 4821',
          isAvailable: partnerProfile.isAvailable,
          currentLat: kitchen.lat,
          currentLng: kitchen.lng,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      toast.success('Delivery partner profile saved & shared with Chef Console and Admin Console.');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `delivery_partners/${firebaseUser.uid}`);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleStartDelivery = async (order: OrderRecord) => {
    if (!firebaseUser) return;
    setBusyOrderId(order.id);
    try {
      const partnerName = partnerProfile.name.trim() || profile?.displayName || 'AKZ Delivery Partner';
      const partnerPhone = partnerProfile.phone.trim() || '+91 98845 27447';
      const vehicleSummary = `${partnerProfile.vehicleType.replace('_', ' ')} (${partnerProfile.vehicleNumber.trim() || 'TN 01'})`;

      await setDoc(
        doc(db, 'delivery_partners', firebaseUser.uid),
        {
          uid: firebaseUser.uid,
          name: partnerName,
          phone: partnerPhone,
          vehicleType: partnerProfile.vehicleType,
          vehicleNumber: partnerProfile.vehicleNumber.trim() || 'TN 01 AK 4821',
          isAvailable: true,
          activeOrderId: order.id,
          currentLat: kitchen.lat,
          currentLng: kitchen.lng,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      const distKm = order.addressSnapshot
        ? calculateDistanceKm(kitchen.lat, kitchen.lng, order.addressSnapshot.lat, order.addressSnapshot.lng)
        : 4;

      await transitionOrderStatus(order, 'out_for_delivery', {
        assignedDeliveryId: firebaseUser.uid,
        assignedDeliveryName: partnerName,
        assignedDeliveryPhone: partnerPhone,
        assignedDeliveryVehicle: vehicleSummary,
        liveTracking: {
          lat: kitchen.lat,
          lng: kitchen.lng,
          etaMins: Math.max(8, Math.round(distKm * 4 + 5)),
          statusNote: `Picked up by ${partnerName} from AKZ Kitchen`,
          updatedAt: new Date().toISOString(),
        },
        note: `Picked up by ${partnerName} (${partnerPhone}) — Live tracking active`,
      });
      setTab('active');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleUpdateCheckpoint = async (order: OrderRecord, progressRatio: number, label: string) => {
    const destLat = order.addressSnapshot?.lat ?? kitchen.lat + 0.014;
    const destLng = order.addressSnapshot?.lng ?? kitchen.lng - 0.012;
    const lat = Number((kitchen.lat + (destLat - kitchen.lat) * progressRatio).toFixed(5));
    const lng = Number((kitchen.lng + (destLng - kitchen.lng) * progressRatio).toFixed(5));
    const remKm = calculateDistanceKm(lat, lng, destLat, destLng);
    const etaMins = progressRatio >= 0.98 ? 1 : Math.max(2, Math.round(remKm * 4 + 2));

    await updateOrderLiveLocation(order.id, {
      lat,
      lng,
      etaMins,
      statusNote: label,
      updatedAt: new Date().toISOString(),
    });
    toast.success(`Live map updated: ${label}`);
  };

  const handleToggleLiveGPS = (order: OrderRecord) => {
    if (broadcastingOrderId === order.id) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setBroadcastingOrderId(null);
      toast.info('Live GPS broadcast paused.');
      return;
    }

    if (!navigator.geolocation) {
      toast.error('Browser GPS not supported; use route checkpoints below.');
      return;
    }

    setBroadcastingOrderId(order.id);
    toast.success('Live GPS broadcasting to Customer, Chef & Admin maps.');
    let lastSent = 0;

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastSent < 8000) return;
        lastSent = now;
        const destLat = order.addressSnapshot?.lat ?? kitchen.lat + 0.014;
        const destLng = order.addressSnapshot?.lng ?? kitchen.lng - 0.012;
        const remKm = calculateDistanceKm(pos.coords.latitude, pos.coords.longitude, destLat, destLng);
        updateOrderLiveLocation(order.id, {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
          etaMins: Math.max(2, Math.round(remKm * 4 + 2)),
          statusNote: 'Live GPS location broadcasting',
          updatedAt: new Date().toISOString(),
        });
      },
      () => {
        toast.error('GPS permission denied. You can use the quick route checkpoints.');
        setBroadcastingOrderId(null);
      },
      { enableHighAccuracy: true, maximumAge: 5000 }
    );
  };

  const handleMarkDelivered = async (order: OrderRecord) => {
    setBusyOrderId(order.id);
    try {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setBroadcastingOrderId(null);
      await transitionOrderStatus(order, 'delivered', {
        paymentStatus: 'paid',
        liveTracking: {
          lat: order.addressSnapshot?.lat ?? kitchen.lat,
          lng: order.addressSnapshot?.lng ?? kitchen.lng,
          etaMins: 0,
          statusNote: 'Delivered to customer doorstep',
          updatedAt: new Date().toISOString(),
        },
        note:
          order.paymentMethod === 'cod'
            ? 'Delivered & COD cash collected by Delivery Partner'
            : 'Delivered to customer by Delivery Partner',
      });
    } finally {
      setBusyOrderId(null);
    }
  };

  if (!authReady) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-20 text-center text-sm text-slate-500">
        Loading Delivery Partner Console...
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center space-y-4">
        <Bike className="mx-auto h-12 w-12 text-[#0284C7]" />
        <h1 className="font-editorial text-2xl font-bold text-slate-900">Delivery Partner Console</h1>
        <p className="text-sm text-slate-600">
          Sign in with your AKZ Delivery Partner or Admin Username/Password or Google account to claim orders, share your details with Chef & Admin Consoles, and broadcast live delivery tracking.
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
        <h1 className="font-editorial text-2xl font-bold text-slate-900">Delivery Partner Access Required</h1>
        <p className="text-sm text-slate-600">
          Your account ({profile?.email}) is currently set as Customer. Ask Admin in Admin Console → Chefs & Delivery to assign the Delivery Partner role.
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
            <p className="text-xs font-bold uppercase tracking-wider text-[#0284C7]">
              AKZ Cloud Kitchens · Live Fleet Operations
            </p>
            <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-slate-900">
              {activeLanguage === 'ta' ? 'டெலிவரி ஊழியர் பிரிவு' : 'Delivery Partner Console'}
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">
              Your partner profile & live GPS location automatically sync with Chef Console, Admin Console, and Customer live maps.
            </p>
          </div>
        </div>
      </div>

      {/* Partner Profile & Duty Bar */}
      <form
        onSubmit={handleSavePartnerProfile}
        className="rounded-xl border border-sky-200 bg-white p-4 shadow-xs space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#0C4A6E] flex items-center gap-1.5">
            <Bike className="h-4 w-4 text-[#0284C7]" />
            My Delivery Partner Details (Shared Live with Chef & Admin Consoles)
          </p>
          <label className="flex items-center gap-2 text-xs font-semibold text-[#15803D]">
            <input
              type="checkbox"
              checked={partnerProfile.isAvailable}
              onChange={(e) => setPartnerProfile({ ...partnerProfile, isAvailable: e.target.checked })}
              className="h-4 w-4 accent-[#15803D]"
            />
            On Duty & Available
          </label>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <Input
            value={partnerProfile.name}
            onChange={(e) => setPartnerProfile({ ...partnerProfile, name: e.target.value })}
            placeholder="Partner Name"
            required
          />
          <Input
            value={partnerProfile.phone}
            onChange={(e) => setPartnerProfile({ ...partnerProfile, phone: e.target.value })}
            placeholder="Mobile (+91 ...)"
            required
          />
          <Select
            value={partnerProfile.vehicleType}
            onChange={(e) =>
              setPartnerProfile({
                ...partnerProfile,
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
            value={partnerProfile.vehicleNumber}
            onChange={(e) => setPartnerProfile({ ...partnerProfile, vehicleNumber: e.target.value })}
            placeholder="TN 01 AK 4821"
            required
          />
          <Button type="submit" disabled={savingProfile}>
            <Save className="h-4 w-4" />
            {savingProfile ? 'Saving...' : 'Save & Share'}
          </Button>
        </div>
      </form>

      {/* 3 Tabs */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { id: 'ready' as const, label: `Ready for Pickup (${readyOrders.length})`, icon: Package },
          { id: 'active' as const, label: `Out for Delivery (${activeOrders.length})`, icon: Truck },
          { id: 'completed' as const, label: `Delivered (${completedOrders.length})`, icon: CheckCircle2 },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
              tab === id
                ? 'border-[#0284C7] bg-[#0284C7] text-white shadow-xs'
                : 'border-sky-200 bg-white text-slate-700 hover:bg-[#F0F9FF]'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: READY FOR PICKUP */}
      {tab === 'ready' && (
        <div className="grid gap-4 lg:grid-cols-2">
          {readyOrders.length === 0 ? (
            <div className="lg:col-span-2 rounded-xl border border-sky-200 bg-white p-10 text-center text-sm text-slate-500">
              No delivery orders ready for pickup right now.
            </div>
          ) : (
            readyOrders.map((order) => (
              <div
                key={order.id}
                className="rounded-xl border border-sky-200 bg-white p-5 space-y-3 shadow-xs flex flex-col justify-between"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2 border-b border-sky-100 pb-2.5">
                    <div>
                      <p className="font-mono text-base font-bold text-slate-900">{order.orderNumber}</p>
                      <p className="text-xs text-slate-500">{formatFirestoreDate(order.createdAt)}</p>
                    </div>
                    <span className="text-xs font-bold uppercase text-[#15803D]">
                      {order.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700">
                    <strong>Items:</strong> {order.items.map((i) => `${i.quantity}× ${i.nameEn}`).join(', ')}
                  </p>

                  <div className="rounded-lg bg-[#F0F9FF] border border-sky-200 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{order.customerName}</span>
                      <a
                        href={`tel:${order.customerPhone.replace(/\s+/g, '')}`}
                        className="inline-flex items-center gap-1 font-semibold text-[#0284C7] hover:underline"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        {order.customerPhone}
                      </a>
                    </div>
                    {order.addressSnapshot && (
                      <p className="text-slate-600 flex items-start gap-1">
                        <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#0284C7]" />
                        {order.addressSnapshot.addressLine} ({order.addressSnapshot.pincode})
                        {order.distanceKm ? ` · ${order.distanceKm} km` : ''}
                      </p>
                    )}
                  </div>

                  <p className="text-xs font-semibold text-slate-700">
                    Payment:{' '}
                    {order.paymentMethod === 'cod'
                      ? `Collect Cash on Delivery (${formatINR(order.totalAmount)})`
                      : `Paid Online (${formatINR(order.totalAmount)})`}
                  </p>
                </div>

                <Button
                  size="lg"
                  className="w-full"
                  disabled={busyOrderId === order.id}
                  onClick={() => handleStartDelivery(order)}
                >
                  <Truck className="h-4 w-4" />
                  Pick Up & Start Live Delivery
                </Button>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: OUT FOR DELIVERY + LIVE TRACKING MAP & GPS BROADCAST */}
      {tab === 'active' && (
        <div className="space-y-5">
          {activeOrders.length === 0 ? (
            <div className="rounded-xl border border-sky-200 bg-white p-10 text-center text-sm text-slate-500">
              No active deliveries right now. Pick up a ready order from the Ready for Pickup tab.
            </div>
          ) : (
            activeOrders.map((order) => {
              const isLiveGps = broadcastingOrderId === order.id;
              const navUrl = order.addressSnapshot
                ? `https://www.google.com/maps/dir/?api=1&destination=${order.addressSnapshot.lat},${order.addressSnapshot.lng}`
                : '#';

              return (
                <div
                  key={order.id}
                  className="rounded-xl border border-sky-200 bg-white p-5 space-y-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-100 pb-3">
                    <div>
                      <p className="font-mono text-lg font-bold text-slate-900">{order.orderNumber}</p>
                      <p className="text-xs text-slate-600">
                        Customer: <strong>{order.customerName}</strong> ·{' '}
                        <a
                          href={`tel:${order.customerPhone.replace(/\s+/g, '')}`}
                          className="font-semibold text-[#0284C7] hover:underline"
                        >
                          {order.customerPhone}
                        </a>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={navUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-[#0284C7] hover:bg-sky-50"
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        Turn-by-Turn Maps
                      </a>
                      <Button
                        size="sm"
                        variant={isLiveGps ? 'amber' : 'secondary'}
                        onClick={() => handleToggleLiveGPS(order)}
                      >
                        {isLiveGps ? <Radio className="h-4 w-4" /> : <LocateFixed className="h-4 w-4" />}
                        {isLiveGps ? 'Stop Live GPS' : 'Broadcast Live GPS'}
                      </Button>
                    </div>
                  </div>

                  <LiveOrderTrackingMap
                    order={order}
                    kitchenCoords={{ lat: kitchen.lat, lng: kitchen.lng }}
                    kitchenName={kitchen.nameEn}
                    language={activeLanguage}
                    heightClass="h-[280px]"
                  />

                  {/* Route Checkpoints for Reliable Live Map Updates */}
                  <div className="rounded-lg border border-sky-200 bg-[#F0F9FF] p-3 space-y-2">
                    <p className="text-xs font-bold text-[#0C4A6E]">
                      Update Live Delivery Map Position & Status:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { ratio: 0.15, label: 'Left AKZ Kitchen' },
                        { ratio: 0.5, label: 'Halfway to Customer' },
                        { ratio: 0.85, label: 'Approaching Customer Street' },
                        { ratio: 0.99, label: 'Arrived at Customer Gate' },
                      ].map((cp) => (
                        <button
                          key={cp.label}
                          type="button"
                          onClick={() => handleUpdateCheckpoint(order, cp.ratio, cp.label)}
                          className="rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0369A1] hover:bg-sky-100 transition cursor-pointer"
                        >
                          {cp.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-sky-100">
                    <div className="text-xs font-semibold text-slate-800">
                      {order.paymentMethod === 'cod' ? (
                        <span className="text-[#DB2777]">
                          Collect Cash on Delivery: {formatINR(order.totalAmount)}
                        </span>
                      ) : (
                        <span className="text-[#15803D]">
                          Prepaid Online: {formatINR(order.totalAmount)}
                        </span>
                      )}
                    </div>
                    <Button
                      size="lg"
                      disabled={busyOrderId === order.id}
                      onClick={() => handleMarkDelivered(order)}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {order.paymentMethod === 'cod'
                        ? 'Collect COD & Mark Delivered'
                        : 'Confirm Delivered'}
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: COMPLETED DELIVERIES */}
      {tab === 'completed' && (
        <div className="rounded-xl border border-sky-200 bg-white p-5">
          {completedOrders.length === 0 ? (
            <p className="text-center text-sm text-slate-500 py-6">No completed deliveries yet.</p>
          ) : (
            <div className="divide-y divide-sky-100 text-xs">
              {completedOrders.map((o) => (
                <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <span className="font-mono font-bold text-slate-900">{o.orderNumber}</span>
                    <span className="ml-2 text-slate-700">{o.customerName}</span>
                    <span className="ml-2 text-slate-500">({o.customerPhone})</span>
                  </div>
                  <div className="text-right">
                    <span className="font-mono font-semibold text-slate-900">{formatINR(o.totalAmount)}</span>
                    <span className="ml-2 font-semibold text-[#15803D]">Delivered</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
