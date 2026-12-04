import React, { useState, useEffect, useMemo } from 'react';
import {
  User,
  Lock,
  Mail,
  Phone,
  MapPin,
  CreditCard,
  ShoppingBag,
  Heart,
  Star,
  RotateCcw,
  X,
  CheckCircle,
  AlertCircle,
  LogOut,
  Edit3,
  ShieldCheck,
  ChevronRight,
  Eye,
  EyeOff,
  Save,
  Plus,
  Trash2,
  ArrowLeft,
  KeyRound,
  Ban,
  Package,
  Clock,
  Check,
  ShoppingCart
} from 'lucide-react';
import type { Order, Product } from '../types';
import type { CustomerAddress, CustomerPortalSnapshot } from '../types/customer';
import {
  addCustomerAddress,
  addCustomerPaymentOption,
  cancelCustomerOrder,
  changeCustomerPassword,
  completeResetPassword,
  confirmEmailVerification,
  deleteCustomerAddress,
  deleteCustomerPaymentOption,
  fetchCustomerAuthCapabilities,
  loginCustomerAccount,
  logoutCustomerAccount,
  registerCustomerAccount,
  requestForgotPassword,
  resendEmailVerification,
  submitCustomerReturn,
  submitCustomerReview,
  updateCustomerAddress,
  updateCustomerProfile,
  verifyResetCode,
  type AuthCapabilitiesResponse
} from '../utils/customerApi';
import { getProductTitle } from '../utils/translations';

interface CustomerAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang?: 'en' | 'bn';
  snapshot: CustomerPortalSnapshot | null;
  onSnapshotChange: (snapshot: CustomerPortalSnapshot | null) => void;
  allProducts: Product[];
  onSelectProduct: (product: Product) => void;
  onToggleWishlist?: (product: Product) => void;
  onAddToCart?: (product: Product) => void;
  initialVerifyToken?: string | null;
  initialResetToken?: string | null;
  onClearUrlTokens?: () => void;
  onOrderCancelled?: (order: Order) => void;
}

type AuthView = 'login' | 'register' | 'forgot' | 'verify_link';
type PortalTab =
  | 'overview'
  | 'profile'
  | 'addresses'
  | 'payments'
  | 'orders'
  | 'returns'
  | 'cancellations'
  | 'reviews'
  | 'wishlist';

const BD_DISTRICTS = [
  'Dhaka',
  'Chattogram',
  'Gazipur',
  'Narayanganj',
  'Sylhet',
  'Rajshahi',
  'Khulna',
  'Barishal',
  'Rangpur',
  'Mymensingh',
  'Cumilla',
  'Bogura',
  'Cox\'s Bazar',
  'Jessore',
  'Other'
];

export const CustomerAccountModal: React.FC<CustomerAccountModalProps> = ({
  isOpen,
  onClose,
  lang = 'bn',
  snapshot,
  onSnapshotChange,
  allProducts,
  onSelectProduct,
  onToggleWishlist,
  onAddToCart,
  initialVerifyToken,
  initialResetToken,
  onClearUrlTokens,
  onOrderCancelled
}) => {
  const customer = snapshot?.customer || null;

  const [authView, setAuthView] = useState<AuthView>('login');
  const [activeTab, setActiveTab] = useState<PortalTab>('overview');
  const [capabilities, setCapabilities] = useState<AuthCapabilitiesResponse | null>(null);

  // Global modal alert banners
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  // Login Form (ALWAYS empty — never prefilled)
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginRememberMe, setLoginRememberMe] = useState(true);
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Registration Form
  const [regFullName, setRegFullName] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regDistrict, setRegDistrict] = useState('Dhaka');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regShowPw, setRegShowPw] = useState(false);
  const [regShowConfirmPw, setRegShowConfirmPw] = useState(false);
  const [regAcceptTerms, setRegAcceptTerms] = useState(false);
  const [regMarketingSms, setRegMarketingSms] = useState(true);
  const [regHoneypot, setRegHoneypot] = useState('');
  const [regLoadedAt, setRegLoadedAt] = useState<number>(() => Date.now());

  // Forgot Password Multi-step State
  const [forgotStep, setForgotStep] = useState<'request' | 'otp' | 'new_password' | 'done'>('request');
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotToken, setForgotToken] = useState('');
  const [resetNewPw, setResetNewPw] = useState('');
  const [resetConfirmPw, setResetConfirmPw] = useState('');
  const [showResetPw, setShowResetPw] = useState(false);
  const [forgotCooldown, setForgotCooldown] = useState(0);

  // Email Verification State
  const [verifyOtpInput, setVerifyOtpInput] = useState('');
  const [verifyCooldown, setVerifyCooldown] = useState(0);
  const [linkVerifyStatus, setLinkVerifyStatus] = useState<'idle' | 'verifying' | 'success' | 'error'>('idle');
  const [linkVerifyMessage, setLinkVerifyMessage] = useState('');

  // Profile & Change Password Forms
  const [profileFullName, setProfileFullName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profileMobile, setProfileMobile] = useState('');
  const [profileDistrict, setProfileDistrict] = useState('Dhaka');
  const [profileMarketingSms, setProfileMarketingSms] = useState(true);

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmNewPw, setConfirmNewPw] = useState('');
  const [showChangePw, setShowChangePw] = useState(false);

  // Address Book Form
  const [isAddressFormOpen, setIsAddressFormOpen] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addrLabel, setAddrLabel] = useState<'Home' | 'Office' | 'Other'>('Home');
  const [addrFullName, setAddrFullName] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrLine, setAddrLine] = useState('');
  const [addrCity, setAddrCity] = useState('Dhaka');
  const [addrDistrict, setAddrDistrict] = useState('Dhaka');
  const [addrDivision, setAddrDivision] = useState('Dhaka');
  const [addrDefaultShip, setAddrDefaultShip] = useState(true);
  const [addrDefaultBill, setAddrDefaultBill] = useState(true);

  // Payment Options Form
  const [isPaymentFormOpen, setIsPaymentFormOpen] = useState(false);
  const [payType, setPayType] = useState<'bkash' | 'nagad' | 'rocket' | 'card' | 'cod'>('bkash');
  const [payLabel, setPayLabel] = useState('');
  const [payAccount, setPayAccount] = useState('');
  const [payDefault, setPayDefault] = useState(true);

  // Orders / Returns / Cancellations / Reviews states
  const [orderStatusFilter, setOrderStatusFilter] = useState<
    'all' | 'to_pay' | 'to_ship' | 'to_receive' | 'completed' | 'cancelled'
  >('all');
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const [returningOrderId, setReturningOrderId] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState('Defective or Damaged Product');
  const [returnDetails, setReturnDetails] = useState('');

  const [reviewDraft, setReviewDraft] = useState<{
    orderId: string;
    productId: string;
    productName: string;
    rating: number;
    comment: string;
  } | null>(null);

  // Load auth capabilities when modal opens
  useEffect(() => {
    if (!isOpen) return;
    fetchCustomerAuthCapabilities()
      .then((res) => setCapabilities(res))
      .catch(() => {});
  }, [isOpen]);

  // Handle URL verify_token or reset_token
  useEffect(() => {
    if (!isOpen) return;
    if (initialResetToken) {
      setAuthView('forgot');
      setForgotToken(initialResetToken);
      setForgotStep('new_password');
      verifyResetCode({ token: initialResetToken })
        .then((res) => {
          setForgotIdentifier(res.email);
        })
        .catch((err) => {
          setErrorMessage(err?.message || 'Reset link is invalid or expired.');
          setForgotStep('request');
        });
    } else if (initialVerifyToken) {
      setLinkVerifyStatus('verifying');
      if (!snapshot) setAuthView('verify_link');
      confirmEmailVerification({ token: initialVerifyToken })
        .then((res) => {
          setLinkVerifyStatus('success');
          setLinkVerifyMessage(res.message);
          setSuccessMessage(res.message);
          if (snapshot) {
            onSnapshotChange({ ...snapshot, customer: res.customer });
          }
          onClearUrlTokens?.();
        })
        .catch((err) => {
          setLinkVerifyStatus('error');
          setLinkVerifyMessage(err?.message || 'Verification link is invalid or expired.');
          setErrorMessage(err?.message || 'Verification link is invalid or expired.');
        });
    }
  }, [isOpen, initialResetToken, initialVerifyToken]);

  // Sync customer profile fields when snapshot updates
  useEffect(() => {
    if (customer) {
      setProfileFullName(customer.fullName);
      setProfileEmail(customer.email);
      setProfileMobile(customer.mobileLocal || customer.mobile);
      setProfileDistrict(customer.district || 'Dhaka');
      setProfileMarketingSms(customer.receiveMarketingSms);
    }
  }, [customer]);

  // Cooldown countdown timers
  useEffect(() => {
    if (forgotCooldown <= 0) return;
    const t = window.setTimeout(() => setForgotCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [forgotCooldown]);

  useEffect(() => {
    if (verifyCooldown <= 0) return;
    const t = window.setTimeout(() => setVerifyCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [verifyCooldown]);

  const clearAlerts = () => {
    setErrorMessage('');
    setSuccessMessage('');
  };

  const flashSuccess = (msg: string) => {
    setErrorMessage('');
    setSuccessMessage(msg);
    window.setTimeout(() => {
      setSuccessMessage((curr) => (curr === msg ? '' : curr));
    }, 5000);
  };

  // Password live checklist helper
  const pwRules = (pw: string) => ({
    length: pw.length >= 8,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    digit: /\d/.test(pw)
  });

  // =========================================================================
  // AUTH HANDLERS
  // =========================================================================
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    if (!loginIdentifier.trim() || !loginPassword) {
      setErrorMessage(
        lang === 'en'
          ? 'Please enter your phone number or email and password.'
          : 'অনুগ্রহ করে আপনার ফোন নম্বর বা ইমেইল এবং পাসওয়ার্ড দিন।'
      );
      return;
    }

    setIsBusy(true);
    try {
      const res = await loginCustomerAccount({
        identifier: loginIdentifier.trim(),
        password: loginPassword,
        rememberMe: loginRememberMe
      });
      setLoginPassword('');
      onSnapshotChange(res.snapshot);
      setActiveTab('overview');
      flashSuccess(
        lang === 'en'
          ? `Welcome back, ${res.snapshot.customer.fullName}!`
          : `স্বাগতম, ${res.snapshot.customer.fullName}!`
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'Login failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();

    if (regPassword !== regConfirmPassword) {
      setErrorMessage(
        lang === 'en'
          ? 'Password and Confirm Password do not match.'
          : 'পাসওয়ার্ড এবং কনফার্ম পাসওয়ার্ড মিলছে না।'
      );
      return;
    }
    if (!regAcceptTerms) {
      setErrorMessage(
        lang === 'en'
          ? 'Please accept the Terms & Conditions and Privacy Policy.'
          : 'শর্তাবলী এবং গোপনীয়তা নীতিমালা গ্রহণ করুন।'
      );
      return;
    }

    setIsBusy(true);
    try {
      const res = await registerCustomerAccount({
        fullName: regFullName.trim(),
        mobile: regMobile.trim(),
        email: regEmail.trim(),
        password: regPassword,
        confirmPassword: regConfirmPassword,
        acceptTerms: regAcceptTerms,
        district: regDistrict,
        receiveMarketingSms: regMarketingSms,
        website: regHoneypot,
        formLoadedAt: regLoadedAt
      });

      setRegPassword('');
      setRegConfirmPassword('');
      onSnapshotChange(res.snapshot);
      setActiveTab('overview');

      if (res.emailDelivery?.sent) {
        flashSuccess(
          lang === 'en'
            ? `Account created! A verification code & link was sent to ${res.snapshot.customer.email}.`
            : `অ্যাকাউন্ট তৈরি হয়েছে! ${res.snapshot.customer.email} ঠিকানায় ভেরিফিকেশন ইমেইল পাঠানো হয়েছে।`
        );
      } else {
        flashSuccess(
          lang === 'en'
            ? 'Account created! Verify your email once email delivery is configured in server environment.'
            : 'অ্যাকাউন্ট তৈরি হয়েছে! ইমেইল ডেলিভারি কনফিগার করার পর অ্যাকাউন্ট ভেরিফাই করতে পারবেন।'
        );
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Registration failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    if (!forgotIdentifier.trim()) {
      setErrorMessage(
        lang === 'en'
          ? 'Please enter your registered email address.'
          : 'আপনার নিবন্ধিত ইমেইল ঠিকানা লিখুন।'
      );
      return;
    }

    setIsBusy(true);
    try {
      const res = await requestForgotPassword(forgotIdentifier.trim());
      setForgotCooldown(res.cooldownSeconds || 60);
      setForgotStep('otp');
      flashSuccess(res.message);
    } catch (err: any) {
      if (err?.retryAfterSeconds) {
        setForgotCooldown(err.retryAfterSeconds);
      }
      setErrorMessage(err?.message || 'Unable to process password reset request.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleVerifyResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    if (!forgotOtp.trim()) {
      setErrorMessage('Please enter the 6-digit verification code from your email.');
      return;
    }
    setIsBusy(true);
    try {
      await verifyResetCode({
        email: forgotIdentifier.trim(),
        otpCode: forgotOtp.trim()
      });
      setForgotStep('new_password');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Invalid verification code.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleCompletePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    if (resetNewPw !== resetConfirmPw) {
      setErrorMessage('New password and Confirm Password do not match.');
      return;
    }
    setIsBusy(true);
    try {
      const res = await completeResetPassword({
        token: forgotToken || undefined,
        email: !forgotToken ? forgotIdentifier.trim() : undefined,
        otpCode: !forgotToken ? forgotOtp.trim() : undefined,
        newPassword: resetNewPw,
        confirmPassword: resetConfirmPw
      });
      setResetNewPw('');
      setResetConfirmPw('');
      setForgotOtp('');
      setForgotToken('');
      setForgotStep('done');
      onClearUrlTokens?.();
      flashSuccess(res.message);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to reset password.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    if (!verifyOtpInput.trim()) return;
    setIsBusy(true);
    try {
      const res = await confirmEmailVerification({ otpCode: verifyOtpInput.trim() });
      setVerifyOtpInput('');
      if (snapshot) {
        onSnapshotChange({ ...snapshot, customer: res.customer });
      }
      flashSuccess(res.message);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Verification failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleResendVerifyEmail = async () => {
    clearAlerts();
    setIsBusy(true);
    try {
      const res = await resendEmailVerification();
      setVerifyCooldown(60);
      flashSuccess(res.message);
    } catch (err: any) {
      if (err?.retryAfterSeconds) setVerifyCooldown(err.retryAfterSeconds);
      setErrorMessage(err?.message || 'Could not send verification email.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleLogout = async () => {
    clearAlerts();
    setIsBusy(true);
    try {
      await logoutCustomerAccount();
      onSnapshotChange(null);
      setAuthView('login');
      setActiveTab('overview');
      setLoginPassword('');
    } finally {
      setIsBusy(false);
    }
  };

  // =========================================================================
  // PORTAL ACTIONS
  // =========================================================================
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    setIsBusy(true);
    try {
      const res = await updateCustomerProfile({
        fullName: profileFullName.trim(),
        email: profileEmail.trim(),
        mobile: profileMobile.trim(),
        district: profileDistrict,
        receiveMarketingSms: profileMarketingSms
      });
      onSnapshotChange(res.snapshot);
      flashSuccess(res.message);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to update profile.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    if (newPw !== confirmNewPw) {
      setErrorMessage('New password and Confirm Password do not match.');
      return;
    }
    setIsBusy(true);
    try {
      const res = await changeCustomerPassword({
        currentPassword: currentPw,
        newPassword: newPw,
        confirmPassword: confirmNewPw
      });
      setCurrentPw('');
      setNewPw('');
      setConfirmNewPw('');
      flashSuccess(res.message);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to change password.');
    } finally {
      setIsBusy(false);
    }
  };

  const openAddAddressForm = () => {
    setEditingAddressId(null);
    setAddrLabel('Home');
    setAddrFullName(customer?.fullName || '');
    setAddrPhone(customer?.mobileLocal || '');
    setAddrLine('');
    setAddrCity(customer?.district || 'Dhaka');
    setAddrDistrict(customer?.district || 'Dhaka');
    setAddrDivision(customer?.district || 'Dhaka');
    setAddrDefaultShip((snapshot?.addresses.length || 0) === 0);
    setAddrDefaultBill((snapshot?.addresses.length || 0) === 0);
    setIsAddressFormOpen(true);
  };

  const openEditAddressForm = (addr: CustomerAddress) => {
    setEditingAddressId(addr.id);
    setAddrLabel(addr.label);
    setAddrFullName(addr.fullName);
    setAddrPhone(addr.phone);
    setAddrLine(addr.address);
    setAddrCity(addr.city);
    setAddrDistrict(addr.district);
    setAddrDivision(addr.division);
    setAddrDefaultShip(addr.isDefaultShipping);
    setAddrDefaultBill(addr.isDefaultBilling);
    setIsAddressFormOpen(true);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    setIsBusy(true);
    try {
      const payload = {
        label: addrLabel,
        fullName: addrFullName.trim(),
        phone: addrPhone.trim(),
        address: addrLine.trim(),
        city: addrCity.trim(),
        district: addrDistrict.trim(),
        division: addrDivision.trim(),
        isDefaultShipping: addrDefaultShip,
        isDefaultBilling: addrDefaultBill
      };
      const res = editingAddressId
        ? await updateCustomerAddress(editingAddressId, payload)
        : await addCustomerAddress(payload);
      onSnapshotChange(res.snapshot);
      setIsAddressFormOpen(false);
      flashSuccess(editingAddressId ? 'Address updated successfully.' : 'Address added to your Address Book.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to save address.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDeleteAddress = async (id: string) => {
    clearAlerts();
    setIsBusy(true);
    try {
      const res = await deleteCustomerAddress(id);
      onSnapshotChange(res.snapshot);
      flashSuccess('Address removed.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to delete address.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSetDefaultAddress = async (id: string, kind: 'shipping' | 'billing') => {
    clearAlerts();
    setIsBusy(true);
    try {
      const res = await updateCustomerAddress(
        id,
        kind === 'shipping' ? { isDefaultShipping: true } : { isDefaultBilling: true }
      );
      onSnapshotChange(res.snapshot);
      flashSuccess(
        kind === 'shipping' ? 'Default shipping address updated.' : 'Default billing address updated.'
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to update default address.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleAddPaymentOption = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    setIsBusy(true);
    try {
      const res = await addCustomerPaymentOption({
        type: payType,
        label: payLabel.trim() || `${payType.toUpperCase()} Account`,
        accountNumber: payType === 'cod' ? 'Cash on Delivery' : payAccount.trim(),
        isDefault: payDefault
      });
      onSnapshotChange(res.snapshot);
      setPayAccount('');
      setPayLabel('');
      setIsPaymentFormOpen(false);
      flashSuccess('Payment option saved securely (masked display).');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to add payment option.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDeletePaymentOption = async (id: string) => {
    clearAlerts();
    setIsBusy(true);
    try {
      const res = await deleteCustomerPaymentOption(id);
      onSnapshotChange(res.snapshot);
      flashSuccess('Payment option removed.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to remove payment option.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleCancelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancellingOrderId) return;
    clearAlerts();
    setIsBusy(true);
    try {
      const res = await cancelCustomerOrder(
        cancellingOrderId,
        cancelReason.trim() || 'Cancelled by customer'
      );
      onSnapshotChange(res.snapshot);
      onOrderCancelled?.(res.order);
      setCancellingOrderId(null);
      setCancelReason('');
      flashSuccess(`Order #${res.order.id} has been cancelled.`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to cancel order.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returningOrderId) return;
    clearAlerts();
    setIsBusy(true);
    try {
      const res = await submitCustomerReturn({
        orderId: returningOrderId,
        reason: returnReason,
        details: returnDetails.trim()
      });
      onSnapshotChange(res.snapshot);
      setReturningOrderId(null);
      setReturnDetails('');
      setActiveTab('returns');
      flashSuccess('Return request submitted successfully.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to submit return request.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewDraft) return;
    clearAlerts();
    const cleanComment = reviewDraft.comment.trim();
    if (cleanComment.length < 10) {
      setErrorMessage('Please write at least 10 characters in your review comment.');
      return;
    }
    setIsBusy(true);
    try {
      const res = await submitCustomerReview({
        orderId: reviewDraft.orderId,
        productId: reviewDraft.productId,
        rating: reviewDraft.rating,
        comment: cleanComment
      });
      onSnapshotChange(res.snapshot);
      setReviewDraft(null);
      flashSuccess('Thank you! Your review has been submitted and is pending admin approval.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to submit review.');
    } finally {
      setIsBusy(false);
    }
  };

  // Computed Data for Authenticated Customer
  const customerOrders = snapshot?.orders || [];
  const defaultShipping = useMemo(
    () =>
      snapshot?.addresses.find((a) => a.isDefaultShipping) ||
      snapshot?.addresses[0] ||
      null,
    [snapshot?.addresses]
  );
  const defaultBilling = useMemo(
    () =>
      snapshot?.addresses.find((a) => a.isDefaultBilling) ||
      snapshot?.addresses[0] ||
      null,
    [snapshot?.addresses]
  );

  const filteredOrders = useMemo(() => {
    return customerOrders.filter((o) => {
      if (orderStatusFilter === 'to_pay' && o.status !== 'pending' && o.status !== 'confirmed') {
        return false;
      }
      if (orderStatusFilter === 'to_ship' && o.status !== 'processing') return false;
      if (orderStatusFilter === 'to_receive' && o.status !== 'shipped') return false;
      if (orderStatusFilter === 'completed' && o.status !== 'delivered') return false;
      if (orderStatusFilter === 'cancelled' && o.status !== 'cancelled') return false;

      if (orderSearchQuery.trim()) {
        const q = orderSearchQuery.trim().toLowerCase();
        const hitId = o.id.toLowerCase().includes(q);
        const hitItem = o.items.some((it) => it.name.toLowerCase().includes(q));
        if (!hitId && !hitItem) return false;
      }
      return true;
    });
  }, [customerOrders, orderStatusFilter, orderSearchQuery]);

  // Delivered items that have not been reviewed yet
  const itemsToReview = useMemo(() => {
    if (!snapshot) return [];
    const reviewedKeys = new Set(
      snapshot.reviews.map((r) => `${r.orderId}::${r.productId}`)
    );
    const items: Array<{ orderId: string; productId: string; name: string; image: string; createdAt: string }> = [];
    for (const ord of snapshot.orders) {
      if (ord.status !== 'delivered') continue;
      for (const it of ord.items) {
        const key = `${ord.id}::${it.productId}`;
        if (!reviewedKeys.has(key)) {
          reviewedKeys.add(key);
          items.push({
            orderId: ord.id,
            productId: it.productId,
            name: it.name,
            image: it.image,
            createdAt: ord.createdAt
          });
        }
      }
    }
    return items;
  }, [snapshot]);

  const wishlistProducts = useMemo(() => {
    if (!snapshot) return [];
    const idSet = new Set(snapshot.wishlistProductIds);
    return allProducts.filter((p) => idSet.has(p.id));
  }, [snapshot, allProducts]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-[#F7F9F8] w-full max-w-6xl rounded-2xl shadow-2xl border border-[#DDE6E1] overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Bar */}
        <div className="bg-[#004F2D] text-white px-5 sm:px-6 py-4 flex items-center justify-between shadow-md shrink-0">
          <div className="flex items-center gap-3">
            <div className="bg-white/10 p-2 rounded-xl">
              <User className="w-6 h-6 text-emerald-300" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-wide">
                {lang === 'en' ? 'BanglaXpress Customer Portal' : 'বাংলাএক্সপ্রেস কাস্টমার পোর্টাল'}
              </h2>
              <p className="text-xs text-emerald-200">
                {customer
                  ? `${customer.fullName} • ${customer.id}`
                  : lang === 'en'
                  ? 'Sign in or create an account to manage orders, addresses & wishlist'
                  : 'অর্ডার, ঠিকানা ও উইশলিস্ট ম্যানেজ করতে সাইন ইন বা রেজিস্টার করুন'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-white/10 text-gray-200 hover:text-white transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Feedback Banners */}
        {successMessage && (
          <div className="bg-emerald-50 border-b border-emerald-200 px-6 py-3 flex items-center gap-2 text-emerald-900 text-xs sm:text-sm font-medium shrink-0">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="flex-1">{successMessage}</span>
            <button type="button" onClick={() => setSuccessMessage('')} className="text-emerald-700 hover:text-emerald-950">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {errorMessage && (
          <div className="bg-rose-50 border-b border-rose-200 px-6 py-3 flex items-center gap-2 text-rose-900 text-xs sm:text-sm font-medium shrink-0">
            <AlertCircle className="w-4 h-4 text-[#E31B23] shrink-0" />
            <span className="flex-1">{errorMessage}</span>
            <button type="button" onClick={() => setErrorMessage('')} className="text-rose-700 hover:text-rose-950">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {!customer ? (
            /* ================================================================
             * UNAUTHENTICATED VIEWS: LOGIN / REGISTER / FORGOT PASSWORD / VERIFY
             * ================================================================ */
            <div className="max-w-md mx-auto bg-white rounded-2xl shadow-sm border border-[#DDE6E1] p-6 sm:p-8 my-4">
              {authView === 'login' && (
                <form onSubmit={handleLoginSubmit} className="space-y-5">
                  <div className="text-center mb-4">
                    <h3 className="text-xl font-bold text-[#222222]">
                      {lang === 'en' ? 'Welcome to BanglaXpress! Please login.' : 'বাংলাএক্সপ্রেসে স্বাগতম! লগইন করুন।'}
                    </h3>
                    <p className="text-xs text-gray-500 mt-1">
                      {lang === 'en' ? 'New member?' : 'নতুন সদস্য?'}{' '}
                      <button
                        type="button"
                        onClick={() => {
                          clearAlerts();
                          setRegLoadedAt(Date.now());
                          setAuthView('register');
                        }}
                        className="text-[#E31B23] font-semibold hover:underline cursor-pointer"
                      >
                        {lang === 'en' ? 'Register here' : 'রেজিস্ট্রেশন করুন'}
                      </button>
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      {lang === 'en' ? 'Phone Number or Email *' : 'ফোন নম্বর অথবা ইমেইল *'}
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
                      <input
                        type="text"
                        autoComplete="username"
                        value={loginIdentifier}
                        onChange={(e) => setLoginIdentifier(e.target.value)}
                        placeholder={lang === 'en' ? '017XXXXXXXX or email@example.com' : '017XXXXXXXX অথবা ইমেইল লিখুন'}
                        className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-gray-300 text-sm focus:ring-2 focus:ring-[#006B3C] focus:border-[#006B3C] outline-none"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-gray-700">
                        {lang === 'en' ? 'Password *' : 'পাসওয়ার্ড *'}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          clearAlerts();
                          setForgotStep('request');
                          setForgotToken('');
                          setAuthView('forgot');
                        }}
                        className="text-xs text-[#006B3C] font-semibold hover:underline cursor-pointer"
                      >
                        {lang === 'en' ? 'Forgot Password?' : 'পাসওয়ার্ড ভুলে গেছেন?'}
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
                      <input
                        type={showLoginPw ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder={lang === 'en' ? 'Enter your password' : 'আপনার পাসওয়ার্ড লিখুন'}
                        className="w-full pl-9 pr-10 py-2.5 rounded-lg border border-gray-300 text-sm focus:ring-2 focus:ring-[#006B3C] focus:border-[#006B3C] outline-none"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPw(!showLoginPw)}
                        className="absolute right-3 top-3 text-gray-400 hover:text-gray-600 cursor-pointer"
                        aria-label={showLoginPw ? 'Hide password' : 'Show password'}
                      >
                        {showLoginPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-gray-600">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={loginRememberMe}
                        onChange={(e) => setLoginRememberMe(e.target.checked)}
                        className="w-4 h-4 text-[#006B3C] rounded border-gray-300"
                      />
                      <span>{lang === 'en' ? 'Keep me signed in (30 days)' : 'লগইন মনে রাখুন (৩০ দিন)'}</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={isBusy}
                    className="w-full py-3 bg-[#E31B23] hover:bg-[#B9151B] disabled:opacity-60 text-white font-bold rounded-lg shadow-sm transition-colors cursor-pointer text-sm"
                  >
                    {isBusy
                      ? lang === 'en'
                        ? 'Signing in...'
                        : 'লগইন হচ্ছে...'
                      : lang === 'en'
                      ? 'LOGIN'
                      : 'লগইন করুন'}
                  </button>
                </form>
              )}

              {authView === 'register' && (
                <form onSubmit={handleRegisterSubmit} className="space-y-4">
                  <div className="text-center mb-4">
                    <h3 className="text-xl font-bold text-[#222222]">
                      {lang === 'en' ? 'Create Your BanglaXpress Account' : 'নতুন বাংলাএক্সপ্রেস অ্যাকাউন্ট তৈরি করুন'}
                    </h3>
                    <p className="text-xs text-gray-500 mt-1">
                      {lang === 'en' ? 'Already have an account?' : 'ইতিমধ্যে অ্যাকাউন্ট আছে?'}{' '}
                      <button
                        type="button"
                        onClick={() => {
                          clearAlerts();
                          setAuthView('login');
                        }}
                        className="text-[#E31B23] font-semibold hover:underline cursor-pointer"
                      >
                        {lang === 'en' ? 'Login here' : 'লগইন করুন'}
                      </button>
                    </p>
                  </div>

                  {/* Anti-bot honeypot field */}
                  <div className="sr-only" aria-hidden="true">
                    <label htmlFor="bx-reg-website">Website</label>
                    <input
                      id="bx-reg-website"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={regHoneypot}
                      onChange={(e) => setRegHoneypot(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      {lang === 'en' ? 'Full Name *' : 'পূর্ণ নাম *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={regFullName}
                      onChange={(e) => setRegFullName(e.target.value)}
                      placeholder={lang === 'en' ? 'Enter your full name' : 'আপনার পূর্ণ নাম লিখুন'}
                      className="w-full px-3 py-2.5 rounded-lg border border-gray-300 text-sm focus:ring-2 focus:ring-[#006B3C] outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        {lang === 'en' ? 'Mobile Number (BD) *' : 'মোবাইল নম্বর (BD) *'}
                      </label>
                      <input
                        type="tel"
                        required
                        value={regMobile}
                        onChange={(e) => setRegMobile(e.target.value)}
                        placeholder="017XXXXXXXX"
                        className="w-full px-3 py-2.5 rounded-lg border border-gray-300 text-sm focus:ring-2 focus:ring-[#006B3C] outline-none font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        {lang === 'en' ? 'District *' : 'জেলা *'}
                      </label>
                      <select
                        value={regDistrict}
                        onChange={(e) => setRegDistrict(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-lg border border-gray-300 text-sm bg-white focus:ring-2 focus:ring-[#006B3C] outline-none"
                      >
                        {BD_DISTRICTS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      {lang === 'en' ? 'Email Address *' : 'ইমেইল ঠিকানা *'}
                    </label>
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full px-3 py-2.5 rounded-lg border border-gray-300 text-sm focus:ring-2 focus:ring-[#006B3C] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      {lang === 'en' ? 'Password *' : 'পাসওয়ার্ড *'}
                    </label>
                    <div className="relative">
                      <input
                        type={regShowPw ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder={lang === 'en' ? 'Minimum 8 characters' : 'ন্যূনতম ৮ অক্ষরের পাসওয়ার্ড'}
                        className="w-full px-3 pr-10 py-2.5 rounded-lg border border-gray-300 text-sm focus:ring-2 focus:ring-[#006B3C] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setRegShowPw(!regShowPw)}
                        className="absolute right-3 top-3 text-gray-400 hover:text-gray-600 cursor-pointer"
                      >
                        {regShowPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {regPassword && (
                      <div className="mt-1.5 grid grid-cols-2 gap-1 text-[11px]">
                        {(() => {
                          const r = pwRules(regPassword);
                          return (
                            <>
                              <span className={r.length ? 'text-[#006B3C] font-medium' : 'text-gray-400'}>
                                • 8+ characters
                              </span>
                              <span className={r.upper ? 'text-[#006B3C] font-medium' : 'text-gray-400'}>
                                • 1 uppercase (A-Z)
                              </span>
                              <span className={r.lower ? 'text-[#006B3C] font-medium' : 'text-gray-400'}>
                                • 1 lowercase (a-z)
                              </span>
                              <span className={r.digit ? 'text-[#006B3C] font-medium' : 'text-gray-400'}>
                                • 1 number (0-9)
                              </span>
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      {lang === 'en' ? 'Confirm Password *' : 'পাসওয়ার্ড নিশ্চিত করুন *'}
                    </label>
                    <div className="relative">
                      <input
                        type={regShowConfirmPw ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        placeholder={lang === 'en' ? 'Re-enter your password' : 'পুনরায় পাসওয়ার্ড লিখুন'}
                        className="w-full px-3 pr-10 py-2.5 rounded-lg border border-gray-300 text-sm focus:ring-2 focus:ring-[#006B3C] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setRegShowConfirmPw(!regShowConfirmPw)}
                        className="absolute right-3 top-3 text-gray-400 hover:text-gray-600 cursor-pointer"
                      >
                        {regShowConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2 pt-1 text-xs text-gray-700">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={regMarketingSms}
                        onChange={(e) => setRegMarketingSms(e.target.checked)}
                        className="w-4 h-4 text-[#006B3C] rounded border-gray-300 mt-0.5"
                      />
                      <span>
                        {lang === 'en'
                          ? 'Receive order alerts & exclusive BanglaXpress offers'
                          : 'অর্ডার আপডেট ও বিশেষ অফারের তথ্য পেতে চাই'}
                      </span>
                    </label>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={regAcceptTerms}
                        onChange={(e) => setRegAcceptTerms(e.target.checked)}
                        className="w-4 h-4 text-[#006B3C] rounded border-gray-300 mt-0.5"
                        required
                      />
                      <span>
                        {lang === 'en'
                          ? 'I agree to the BanglaXpress Terms & Conditions and Privacy Policy *'
                          : 'আমি বাংলাএক্সপ্রেসের শর্তাবলী ও গোপনীয়তা নীতিমালা মেনে নিচ্ছি *'}
                      </span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={isBusy}
                    className="w-full py-3 bg-[#006B3C] hover:bg-[#004F2D] disabled:opacity-60 text-white font-bold rounded-lg shadow-sm transition-colors cursor-pointer text-sm mt-2"
                  >
                    {isBusy
                      ? lang === 'en'
                        ? 'Creating Account...'
                        : 'অ্যাকাউন্ট তৈরি হচ্ছে...'
                      : lang === 'en'
                      ? 'CREATE ACCOUNT'
                      : 'অ্যাকাউন্ট তৈরি করুন'}
                  </button>
                </form>
              )}

              {authView === 'forgot' && (
                <div className="space-y-4">
                  <div className="text-center mb-4">
                    <div className="w-11 h-11 rounded-full bg-emerald-50 text-[#006B3C] flex items-center justify-center mx-auto mb-2">
                      <KeyRound className="w-5 h-5" />
                    </div>
                    <h3 className="text-xl font-bold text-[#222222]">
                      {lang === 'en' ? 'Reset Your Password' : 'পাসওয়ার্ড রিসেট করুন'}
                    </h3>
                    <p className="text-xs text-gray-500 mt-1">
                      {forgotStep === 'request' &&
                        (lang === 'en'
                          ? 'Enter your registered email address to receive a reset link and 6-digit OTP.'
                          : 'পাসওয়ার্ড রিসেট লিংক ও ৬-ডিজিট ওটিপি পেতে আপনার নিবন্ধিত ইমেইল লিখুন।')}
                      {forgotStep === 'otp' &&
                        (lang === 'en'
                          ? `Enter the 6-digit verification code sent to ${forgotIdentifier}.`
                          : `${forgotIdentifier} ইমেইলে পাঠানো ৬-ডিজিট কোডটি লিখুন।`)}
                      {forgotStep === 'new_password' &&
                        (lang === 'en'
                          ? 'Set a strong new password for your BanglaXpress account.'
                          : 'আপনার অ্যাকাউন্টের জন্য একটি শক্তিশালী নতুন পাসওয়ার্ড সেট করুন।')}
                      {forgotStep === 'done' &&
                        (lang === 'en'
                          ? 'Your password has been updated securely.'
                          : 'আপনার পাসওয়ার্ড সফলভাবে পরিবর্তন করা হয়েছে।')}
                    </p>
                  </div>

                  {capabilities && !capabilities.emailConfigured && forgotStep === 'request' && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                      <p className="font-bold">Email Service Status</p>
                      <p className="mt-0.5">
                        Transactional email provider ({capabilities.emailProvider}) is awaiting `RESEND_API_KEY` server configuration. Reset requests cannot be emailed until configured.
                      </p>
                    </div>
                  )}

                  {forgotStep === 'request' && (
                    <form onSubmit={handleForgotRequest} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          {lang === 'en' ? 'Registered Email Address *' : 'নিবন্ধিত ইমেইল ঠিকানা *'}
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
                          <input
                            type="text"
                            value={forgotIdentifier}
                            onChange={(e) => setForgotIdentifier(e.target.value)}
                            placeholder="name@example.com"
                            className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-gray-300 text-sm focus:ring-2 focus:ring-[#006B3C] outline-none"
                            required
                          />
                        </div>
                        {capabilities && !capabilities.smsOtpConfigured && (
                          <p className="text-[11px] text-gray-500 mt-1.5">
                            Note: Recovery uses email link & 6-digit OTP (SMS gateway is not configured).
                          </p>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={isBusy || forgotCooldown > 0}
                        className="w-full py-3 bg-[#006B3C] hover:bg-[#004F2D] disabled:opacity-60 text-white font-bold rounded-lg shadow-sm transition-colors text-sm cursor-pointer"
                      >
                        {forgotCooldown > 0
                          ? `Wait ${forgotCooldown}s to Resend`
                          : isBusy
                          ? 'Sending...'
                          : lang === 'en'
                          ? 'SEND RESET CODE & LINK'
                          : 'রিসেট কোড ও লিংক পাঠান'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          clearAlerts();
                          setAuthView('login');
                        }}
                        className="w-full py-2 text-gray-600 text-xs hover:underline flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        {lang === 'en' ? 'Back to Login' : 'লগইনে ফিরে যান'}
                      </button>
                    </form>
                  )}

                  {forgotStep === 'otp' && (
                    <form onSubmit={handleVerifyResetOtp} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          6-Digit Verification Code *
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={forgotOtp}
                          onChange={(e) => setForgotOtp(e.target.value.replace(/\D/g, ''))}
                          placeholder="000000"
                          className="w-full px-4 py-3 rounded-lg border border-gray-300 text-center font-mono text-lg tracking-[0.4em] focus:ring-2 focus:ring-[#006B3C] outline-none"
                          required
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={isBusy}
                        className="w-full py-3 bg-[#006B3C] hover:bg-[#004F2D] disabled:opacity-60 text-white font-bold rounded-lg text-sm cursor-pointer"
                      >
                        {isBusy ? 'Verifying...' : 'VERIFY CODE & CONTINUE'}
                      </button>

                      <div className="flex items-center justify-between text-xs pt-1">
                        <button
                          type="button"
                          disabled={forgotCooldown > 0 || isBusy}
                          onClick={(e) => handleForgotRequest(e as any)}
                          className="text-[#006B3C] font-semibold hover:underline disabled:text-gray-400 cursor-pointer"
                        >
                          {forgotCooldown > 0 ? `Resend in ${forgotCooldown}s` : 'Resend Code'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setForgotStep('request')}
                          className="text-gray-500 hover:underline cursor-pointer"
                        >
                          Change Email
                        </button>
                      </div>
                    </form>
                  )}

                  {forgotStep === 'new_password' && (
                    <form onSubmit={handleCompletePasswordReset} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          New Password *
                        </label>
                        <div className="relative">
                          <input
                            type={showResetPw ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={resetNewPw}
                            onChange={(e) => setResetNewPw(e.target.value)}
                            placeholder="Minimum 8 chars (A-Z, a-z, 0-9)"
                            className="w-full px-3 pr-10 py-2.5 rounded-lg border border-gray-300 text-sm focus:ring-2 focus:ring-[#006B3C] outline-none"
                            required
                          />
                          <button
                            type="button"
                            onClick={() => setShowResetPw(!showResetPw)}
                            className="absolute right-3 top-3 text-gray-400 hover:text-gray-600"
                          >
                            {showResetPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          Confirm New Password *
                        </label>
                        <input
                          type={showResetPw ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={resetConfirmPw}
                          onChange={(e) => setResetConfirmPw(e.target.value)}
                          placeholder="Re-enter new password"
                          className="w-full px-3 py-2.5 rounded-lg border border-gray-300 text-sm focus:ring-2 focus:ring-[#006B3C] outline-none"
                          required
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={isBusy}
                        className="w-full py-3 bg-[#E31B23] hover:bg-[#B9151B] disabled:opacity-60 text-white font-bold rounded-lg text-sm cursor-pointer"
                      >
                        {isBusy ? 'Updating Password...' : 'UPDATE PASSWORD'}
                      </button>
                    </form>
                  )}

                  {forgotStep === 'done' && (
                    <div className="bg-emerald-50 border border-emerald-200 p-5 rounded-xl text-center space-y-3">
                      <CheckCircle className="w-9 h-9 text-[#006B3C] mx-auto" />
                      <p className="text-sm font-bold text-[#004F2D]">
                        Password Reset Successful!
                      </p>
                      <p className="text-xs text-gray-600">
                        You can now sign in with your new password.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setForgotStep('request');
                          setAuthView('login');
                        }}
                        className="w-full py-2.5 bg-[#006B3C] text-white font-bold rounded-lg text-xs cursor-pointer"
                      >
                        Proceed to Login
                      </button>
                    </div>
                  )}
                </div>
              )}

              {authView === 'verify_link' && (
                <div className="text-center space-y-4 py-4">
                  {linkVerifyStatus === 'verifying' && (
                    <p className="text-sm font-semibold text-gray-700">Verifying your email link...</p>
                  )}
                  {linkVerifyStatus === 'success' && (
                    <>
                      <CheckCircle className="w-10 h-10 text-[#006B3C] mx-auto" />
                      <h3 className="text-lg font-bold text-gray-900">Email Verified!</h3>
                      <p className="text-xs text-gray-600">{linkVerifyMessage}</p>
                    </>
                  )}
                  {linkVerifyStatus === 'error' && (
                    <>
                      <AlertCircle className="w-10 h-10 text-[#E31B23] mx-auto" />
                      <h3 className="text-lg font-bold text-gray-900">Verification Issue</h3>
                      <p className="text-xs text-gray-600">{linkVerifyMessage}</p>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setAuthView('login')}
                    className="w-full py-2.5 bg-[#006B3C] text-white font-bold rounded-lg text-xs cursor-pointer"
                  >
                    Go to Login
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* ================================================================
             * AUTHENTICATED CUSTOMER PORTAL (Clean Daraz-inspired 2-column UI)
             * ================================================================ */
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
              {/* Left Sidebar */}
              <div className="lg:col-span-1 bg-white rounded-xl shadow-xs border border-[#DDE6E1] p-4 space-y-5 h-fit">
                <div className="flex items-center gap-3 pb-4 border-b border-gray-100">
                  <div className="w-12 h-12 bg-emerald-100 text-[#006B3C] rounded-full flex items-center justify-center font-bold text-lg shrink-0">
                    {customer.fullName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-gray-900 truncate">{customer.fullName}</h4>
                    <p className="text-[11px] font-mono text-gray-500">{customer.id}</p>
                    {customer.isVerified ? (
                      <span className="inline-flex items-center gap-1 text-[11px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-semibold mt-1">
                        <ShieldCheck className="w-3 h-3 text-emerald-700" />
                        {lang === 'en' ? 'Verified Account' : 'ভেরিফায়েড অ্যাকাউন্ট'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveTab('profile')}
                        className="inline-flex items-center gap-1 text-[11px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-semibold mt-1 hover:bg-amber-200 cursor-pointer"
                      >
                        <AlertCircle className="w-3 h-3" />
                        {lang === 'en' ? 'Unverified • Verify' : 'আনভেরিফায়েড • ভেরিফাই'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-4 text-xs font-medium text-gray-700">
                  <div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('overview')}
                      className={`w-full text-left py-2 px-2.5 rounded-lg transition-colors flex items-center justify-between mb-2 ${
                        activeTab === 'overview'
                          ? 'bg-[#006B3C] text-white font-bold'
                          : 'bg-gray-50 hover:bg-gray-100 text-gray-800 font-semibold'
                      }`}
                    >
                      <span>{lang === 'en' ? 'Account Dashboard' : 'অ্যাকাউন্ট ড্যাশবোর্ড'}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>

                    <span className="text-[#006B3C] font-bold uppercase tracking-wider text-[11px] block mb-1.5">
                      {lang === 'en' ? 'Manage My Account' : 'অ্যাকাউন্ট ম্যানেজমেন্ট'}
                    </span>
                    <ul className="space-y-1 pl-1">
                      <li>
                        <button
                          type="button"
                          onClick={() => setActiveTab('profile')}
                          className={`w-full text-left py-1.5 px-2 rounded-lg transition-colors flex items-center justify-between ${
                            activeTab === 'profile' ? 'bg-emerald-50 text-[#006B3C] font-bold' : 'hover:bg-gray-50'
                          }`}
                        >
                          <span>{lang === 'en' ? 'My Profile & Password' : 'আমার প্রোফাইল ও পাসওয়ার্ড'}</span>
                          <ChevronRight className="w-3.5 h-3.5 text-gray-400" />
                        </button>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => setActiveTab('addresses')}
                          className={`w-full text-left py-1.5 px-2 rounded-lg transition-colors flex items-center justify-between ${
                            activeTab === 'addresses' ? 'bg-emerald-50 text-[#006B3C] font-bold' : 'hover:bg-gray-50'
                          }`}
                        >
                          <span>{lang === 'en' ? 'Address Book' : 'ঠিকানা বই'}</span>
                          <span className="bg-gray-100 text-gray-700 px-1.5 py-0.2 rounded-full text-[10px]">
                            {snapshot?.summary.addressesCount || 0}
                          </span>
                        </button>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => setActiveTab('payments')}
                          className={`w-full text-left py-1.5 px-2 rounded-lg transition-colors flex items-center justify-between ${
                            activeTab === 'payments' ? 'bg-emerald-50 text-[#006B3C] font-bold' : 'hover:bg-gray-50'
                          }`}
                        >
                          <span>{lang === 'en' ? 'My Payment Options' : 'পেমেন্ট অপশন'}</span>
                          <span className="bg-gray-100 text-gray-700 px-1.5 py-0.2 rounded-full text-[10px]">
                            {snapshot?.summary.paymentMethodsCount || 0}
                          </span>
                        </button>
                      </li>
                    </ul>
                  </div>

                  <div>
                    <span className="text-[#006B3C] font-bold uppercase tracking-wider text-[11px] block mb-1.5">
                      {lang === 'en' ? 'My Orders' : 'আমার অর্ডার'}
                    </span>
                    <ul className="space-y-1 pl-1">
                      <li>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('orders');
                            setOrderStatusFilter('all');
                          }}
                          className={`w-full text-left py-1.5 px-2 rounded-lg transition-colors flex items-center justify-between ${
                            activeTab === 'orders' ? 'bg-emerald-50 text-[#006B3C] font-bold' : 'hover:bg-gray-50'
                          }`}
                        >
                          <span>{lang === 'en' ? 'All Orders & Tracking' : 'সকল অর্ডার'}</span>
                          <span className="bg-gray-100 text-gray-700 px-1.5 py-0.2 rounded-full text-[10px] font-semibold">
                            {snapshot?.summary.allOrders || 0}
                          </span>
                        </button>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => setActiveTab('returns')}
                          className={`w-full text-left py-1.5 px-2 rounded-lg transition-colors flex items-center justify-between ${
                            activeTab === 'returns' ? 'bg-emerald-50 text-[#006B3C] font-bold' : 'hover:bg-gray-50'
                          }`}
                        >
                          <span>{lang === 'en' ? 'My Returns' : 'রিটার্ন রিকোয়েস্ট'}</span>
                          <span className="bg-gray-100 text-gray-700 px-1.5 py-0.2 rounded-full text-[10px]">
                            {snapshot?.summary.returnedOrders || 0}
                          </span>
                        </button>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => setActiveTab('cancellations')}
                          className={`w-full text-left py-1.5 px-2 rounded-lg transition-colors flex items-center justify-between ${
                            activeTab === 'cancellations' ? 'bg-emerald-50 text-[#006B3C] font-bold' : 'hover:bg-gray-50'
                          }`}
                        >
                          <span>{lang === 'en' ? 'My Cancellations' : 'বাতিলকৃত অর্ডার'}</span>
                          <span className="bg-gray-100 text-gray-700 px-1.5 py-0.2 rounded-full text-[10px]">
                            {snapshot?.summary.cancelledOrders || 0}
                          </span>
                        </button>
                      </li>
                    </ul>
                  </div>

                  <div>
                    <span className="text-[#006B3C] font-bold uppercase tracking-wider text-[11px] block mb-1.5">
                      {lang === 'en' ? 'My Wishlist & Reviews' : 'উইশলিস্ট ও রিভিউ'}
                    </span>
                    <ul className="space-y-1 pl-1">
                      <li>
                        <button
                          type="button"
                          onClick={() => setActiveTab('reviews')}
                          className={`w-full text-left py-1.5 px-2 rounded-lg transition-colors flex items-center justify-between ${
                            activeTab === 'reviews' ? 'bg-emerald-50 text-[#006B3C] font-bold' : 'hover:bg-gray-50'
                          }`}
                        >
                          <span>{lang === 'en' ? 'My Reviews' : 'আমার রিভিউ'}</span>
                          <span className="bg-gray-100 text-gray-700 px-1.5 py-0.2 rounded-full text-[10px]">
                            {snapshot?.summary.reviewsCount || 0}
                          </span>
                        </button>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={() => setActiveTab('wishlist')}
                          className={`w-full text-left py-1.5 px-2 rounded-lg transition-colors flex items-center justify-between ${
                            activeTab === 'wishlist' ? 'bg-emerald-50 text-[#006B3C] font-bold' : 'hover:bg-gray-50'
                          }`}
                        >
                          <span>{lang === 'en' ? 'My Wishlist' : 'উইশলিস্ট'}</span>
                          <span className="bg-rose-100 text-rose-700 px-1.5 py-0.2 rounded-full text-[10px] font-semibold">
                            {wishlistProducts.length}
                          </span>
                        </button>
                      </li>
                    </ul>
                  </div>

                  <div className="pt-3 border-t border-gray-100">
                    <button
                      type="button"
                      onClick={handleLogout}
                      disabled={isBusy}
                      className="w-full py-2.5 bg-rose-50 hover:bg-rose-100 text-[#B9151B] font-bold rounded-lg text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      {lang === 'en' ? 'Secure Logout' : 'সিকিউর লগআউট'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Main Content */}
              <div className="lg:col-span-3 space-y-6">
                {/* Verification prompt if account not verified */}
                {!customer.emailVerified && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="text-xs text-amber-950">
                      <p className="font-bold flex items-center gap-1.5">
                        <Mail className="w-4 h-4 text-amber-700" />
                        <span>
                          {lang === 'en'
                            ? 'Verify your email address to unlock Verified Customer badge'
                            : 'ভেরিফায়েড অ্যাকাউন্ট ব্যাজ পেতে আপনার ইমেইল ভেরিফাই করুন'}
                        </span>
                      </p>
                      <p className="text-[11px] text-amber-800 mt-0.5">
                        {capabilities && !capabilities.emailConfigured
                          ? 'Email delivery is awaiting server RESEND_API_KEY configuration.'
                          : `Enter the 6-digit code sent to ${customer.email} or request a new verification email.`}
                      </p>
                    </div>
                    <form onSubmit={handleConfirmEmailOtp} className="flex items-center gap-2 shrink-0">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={verifyOtpInput}
                        onChange={(e) => setVerifyOtpInput(e.target.value.replace(/\D/g, ''))}
                        placeholder="6-digit OTP"
                        className="w-28 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-mono text-center outline-none"
                      />
                      <button
                        type="submit"
                        disabled={isBusy || verifyOtpInput.length < 6}
                        className="px-3 py-1.5 bg-[#006B3C] hover:bg-[#004F2D] disabled:opacity-50 text-white font-bold rounded-lg text-xs cursor-pointer"
                      >
                        Verify
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || verifyCooldown > 0}
                        onClick={handleResendVerifyEmail}
                        className="px-2.5 py-1.5 border border-amber-400 text-amber-900 rounded-lg text-xs font-semibold hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                      >
                        {verifyCooldown > 0 ? `${verifyCooldown}s` : 'Resend'}
                      </button>
                    </form>
                  </div>
                )}

                {/* OVERVIEW TAB */}
                {activeTab === 'overview' && (
                  <div className="space-y-6">
                    <div className="bg-white p-6 rounded-xl shadow-xs border border-[#DDE6E1] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h3 className="text-xl font-bold text-[#222222]">
                          {lang === 'en' ? `Welcome Back, ${customer.fullName}!` : `স্বাগতম, ${customer.fullName}!`}
                        </h3>
                        <p className="text-xs text-gray-500 mt-1">
                          {lang === 'en'
                            ? 'Real-time overview of your BanglaXpress orders, saved addresses, and wishlist.'
                            : 'আপনার অর্ডার, ঠিকানা ও পছন্দের পণ্যের লাইভ তথ্য দেখুন।'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('orders')}
                        className="px-4 py-2 bg-[#006B3C] hover:bg-[#004F2D] text-white font-bold rounded-lg text-xs transition-colors shadow-xs cursor-pointer"
                      >
                        {lang === 'en' ? 'View All Orders' : 'সকল অর্ডার দেখুন'}
                      </button>
                    </div>

                    {/* Summary Cards (Clean 0s for new accounts) */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <div
                        onClick={() => setActiveTab('orders')}
                        className="bg-white p-5 rounded-xl shadow-xs border border-[#DDE6E1] cursor-pointer hover:border-[#006B3C] transition-all"
                      >
                        <div className="flex items-center justify-between mb-3">
                          <div className="bg-emerald-50 p-2.5 rounded-xl">
                            <ShoppingBag className="w-5 h-5 text-[#006B3C]" />
                          </div>
                          <span className="text-2xl font-black text-[#222222]">
                            {snapshot?.summary.allOrders || 0}
                          </span>
                        </div>
                        <h4 className="text-xs font-bold text-gray-700">
                          {lang === 'en' ? 'All Orders' : 'মোট অর্ডার'}
                        </h4>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          {lang === 'en' ? 'Track order status' : 'অর্ডার ট্র্যাকিং'}
                        </p>
                      </div>

                      <div
                        onClick={() => {
                          setActiveTab('orders');
                          setOrderStatusFilter('to_pay');
                        }}
                        className="bg-white p-5 rounded-xl shadow-xs border border-[#DDE6E1] cursor-pointer hover:border-[#006B3C] transition-all"
                      >
                        <div className="flex items-center justify-between mb-3">
                          <div className="bg-amber-50 p-2.5 rounded-xl">
                            <Clock className="w-5 h-5 text-amber-600" />
                          </div>
                          <span className="text-2xl font-black text-[#222222]">
                            {snapshot?.summary.pendingOrders || 0}
                          </span>
                        </div>
                        <h4 className="text-xs font-bold text-gray-700">
                          {lang === 'en' ? 'To Pay / Pending' : 'পেন্ডিং অর্ডার'}
                        </h4>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          {lang === 'en' ? 'Awaiting processing' : 'প্রক্রিয়াধীন'}
                        </p>
                      </div>

                      <div
                        onClick={() => {
                          setActiveTab('orders');
                          setOrderStatusFilter('completed');
                        }}
                        className="bg-white p-5 rounded-xl shadow-xs border border-[#DDE6E1] cursor-pointer hover:border-[#006B3C] transition-all"
                      >
                        <div className="flex items-center justify-between mb-3">
                          <div className="bg-sky-50 p-2.5 rounded-xl">
                            <CheckCircle className="w-5 h-5 text-sky-600" />
                          </div>
                          <span className="text-2xl font-black text-[#222222]">
                            {snapshot?.summary.completedOrders || 0}
                          </span>
                        </div>
                        <h4 className="text-xs font-bold text-gray-700">
                          {lang === 'en' ? 'Completed Orders' : 'সম্পন্ন অর্ডার'}
                        </h4>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          {lang === 'en' ? 'Delivered safely' : 'ডেলিভারি সম্পন্ন'}
                        </p>
                      </div>

                      <div
                        onClick={() => setActiveTab('wishlist')}
                        className="bg-white p-5 rounded-xl shadow-xs border border-[#DDE6E1] cursor-pointer hover:border-[#006B3C] transition-all"
                      >
                        <div className="flex items-center justify-between mb-3">
                          <div className="bg-rose-50 p-2.5 rounded-xl">
                            <Heart className="w-5 h-5 text-[#E31B23]" />
                          </div>
                          <span className="text-2xl font-black text-[#222222]">
                            {wishlistProducts.length}
                          </span>
                        </div>
                        <h4 className="text-xs font-bold text-gray-700">
                          {lang === 'en' ? 'My Wishlist' : 'উইশলিস্ট'}
                        </h4>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          {lang === 'en' ? 'Saved items' : 'সংরক্ষিত পণ্য'}
                        </p>
                      </div>
                    </div>

                    {/* Default Shipping & Billing Address Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="bg-white p-6 rounded-xl shadow-xs border border-[#DDE6E1]">
                        <div className="flex items-center justify-between mb-3">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-[#006B3C]">
                            {lang === 'en' ? 'Default Shipping Address' : 'ডিফল্ট শিপিং ঠিকানা'}
                          </h4>
                          <button
                            type="button"
                            onClick={() => setActiveTab('addresses')}
                            className="text-xs text-[#E31B23] font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            {defaultShipping ? (lang === 'en' ? 'Manage' : 'পরিবর্তন') : (lang === 'en' ? 'Add' : 'যোগ করুন')}
                          </button>
                        </div>
                        {defaultShipping ? (
                          <div className="space-y-1 text-xs text-gray-700">
                            <p className="font-bold text-gray-900">{defaultShipping.fullName}</p>
                            <p>{defaultShipping.address}</p>
                            <p>
                              {defaultShipping.city}, {defaultShipping.district}
                            </p>
                            <p className="text-gray-500 font-mono">{defaultShipping.phone}</p>
                          </div>
                        ) : (
                          <p className="text-xs text-gray-400 py-2">
                            {lang === 'en'
                              ? 'No default shipping address saved yet.'
                              : 'এখনো কোনো শিপিং ঠিকানা সংরক্ষণ করা হয়নি।'}
                          </p>
                        )}
                      </div>

                      <div className="bg-white p-6 rounded-xl shadow-xs border border-[#DDE6E1]">
                        <div className="flex items-center justify-between mb-3">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-[#006B3C]">
                            {lang === 'en' ? 'Default Billing Address' : 'ডিফল্ট বিলিং ঠিকানা'}
                          </h4>
                          <button
                            type="button"
                            onClick={() => setActiveTab('addresses')}
                            className="text-xs text-[#E31B23] font-semibold hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            {defaultBilling ? (lang === 'en' ? 'Manage' : 'পরিবর্তন') : (lang === 'en' ? 'Add' : 'যোগ করুন')}
                          </button>
                        </div>
                        {defaultBilling ? (
                          <div className="space-y-1 text-xs text-gray-700">
                            <p className="font-bold text-gray-900">{defaultBilling.fullName}</p>
                            <p>{defaultBilling.address}</p>
                            <p>
                              {defaultBilling.city}, {defaultBilling.district}
                            </p>
                            <p className="text-gray-500 font-mono">{defaultBilling.phone}</p>
                          </div>
                        ) : (
                          <p className="text-xs text-gray-400 py-2">
                            {lang === 'en'
                              ? 'No default billing address saved yet.'
                              : 'এখনো কোনো বিলিং ঠিকানা সংরক্ষণ করা হয়নি।'}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Recent Orders */}
                    <div className="bg-white p-6 rounded-xl shadow-xs border border-[#DDE6E1]">
                      <div className="flex items-center justify-between mb-4">
                        <h4 className="text-sm font-bold text-[#222222]">
                          {lang === 'en' ? 'Recent Orders' : 'সাম্প্রতিক অর্ডারসমূহ'}
                        </h4>
                        {customerOrders.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('orders')}
                            className="text-xs text-[#006B3C] font-semibold hover:underline cursor-pointer"
                          >
                            View all ({customerOrders.length})
                          </button>
                        )}
                      </div>
                      {customerOrders.length === 0 ? (
                        <div className="text-center py-8 text-gray-400 space-y-2">
                          <Package className="w-8 h-8 mx-auto text-gray-300" />
                          <p className="text-xs font-semibold text-gray-600">
                            {lang === 'en' ? 'You have not placed any orders yet.' : 'আপনি এখনো কোনো অর্ডার করেননি।'}
                          </p>
                          <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-1.5 bg-[#006B3C] text-white text-xs font-bold rounded-lg cursor-pointer"
                          >
                            {lang === 'en' ? 'Start Shopping' : 'শপিং শুরু করুন'}
                          </button>
                        </div>
                      ) : (
                        <div className="divide-y divide-gray-100">
                          {customerOrders.slice(0, 3).map((ord) => (
                            <div key={ord.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                              <div>
                                <p className="font-mono font-bold text-gray-900">#{ord.id}</p>
                                <p className="text-gray-500 text-[11px]">
                                  {ord.createdAt} • {ord.items.length} item(s)
                                </p>
                              </div>
                              <div className="text-right">
                                <p className="font-bold text-[#E31B23] font-mono">৳{ord.total.toLocaleString()}</p>
                                <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-gray-100 text-gray-700 mt-0.5">
                                  {ord.status}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* PROFILE & PASSWORD TAB */}
                {activeTab === 'profile' && (
                  <div className="space-y-6">
                    <div className="bg-white p-6 rounded-xl shadow-xs border border-[#DDE6E1]">
                      <div className="flex items-center justify-between mb-4 pb-2 border-b border-gray-100">
                        <h3 className="text-base font-bold text-[#222222]">
                          {lang === 'en' ? 'Personal Profile' : 'ব্যক্তিগত প্রোফাইল'}
                        </h3>
                        <span className="text-xs font-mono text-gray-500">ID: {customer.id}</span>
                      </div>

                      <form onSubmit={handleSaveProfile} className="space-y-4 max-w-xl">
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">Full Name *</label>
                          <input
                            type="text"
                            required
                            value={profileFullName}
                            onChange={(e) => setProfileFullName(e.target.value)}
                            className="w-full px-3 py-2.5 rounded-lg border border-gray-300 text-sm outline-none focus:ring-2 focus:ring-[#006B3C]"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-semibold text-gray-700 mb-1">
                              Email Address *{' '}
                              {customer.emailVerified ? (
                                <span className="text-[#006B3C] font-bold">(Verified)</span>
                              ) : (
                                <span className="text-amber-600">(Unverified)</span>
                              )}
                            </label>
                            <input
                              type="email"
                              required
                              value={profileEmail}
                              onChange={(e) => setProfileEmail(e.target.value)}
                              className="w-full px-3 py-2.5 rounded-lg border border-gray-300 text-sm outline-none focus:ring-2 focus:ring-[#006B3C]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-gray-700 mb-1">
                              Mobile Number (BD) *
                            </label>
                            <input
                              type="tel"
                              required
                              value={profileMobile}
                              onChange={(e) => setProfileMobile(e.target.value)}
                              className="w-full px-3 py-2.5 rounded-lg border border-gray-300 text-sm font-mono outline-none focus:ring-2 focus:ring-[#006B3C]"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">District</label>
                          <select
                            value={profileDistrict}
                            onChange={(e) => setProfileDistrict(e.target.value)}
                            className="w-full px-3 py-2.5 rounded-lg border border-gray-300 text-sm bg-white outline-none focus:ring-2 focus:ring-[#006B3C]"
                          >
                            {BD_DISTRICTS.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>

                        <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer pt-1">
                          <input
                            type="checkbox"
                            checked={profileMarketingSms}
                            onChange={(e) => setProfileMarketingSms(e.target.checked)}
                            className="w-4 h-4 text-[#006B3C] rounded border-gray-300"
                          />
                          <span>Receive promotional offers & order notifications</span>
                        </label>

                        <button
                          type="submit"
                          disabled={isBusy}
                          className="px-6 py-2.5 bg-[#006B3C] hover:bg-[#004F2D] disabled:opacity-60 text-white font-bold rounded-lg text-xs transition-colors flex items-center gap-2 cursor-pointer"
                        >
                          <Save className="w-4 h-4" />
                          {lang === 'en' ? 'Save Profile Changes' : 'পরিবর্তন সংরক্ষণ করুন'}
                        </button>
                      </form>
                    </div>

                    {/* Change Password Card */}
                    <div className="bg-white p-6 rounded-xl shadow-xs border border-[#DDE6E1]">
                      <h3 className="text-base font-bold text-[#222222] mb-4 pb-2 border-b border-gray-100">
                        {lang === 'en' ? 'Change Account Password' : 'পাসওয়ার্ড পরিবর্তন করুন'}
                      </h3>
                      <form onSubmit={handleChangePassword} className="space-y-4 max-w-xl">
                        <div>
                          <label className="block text-xs font-semibold text-gray-700 mb-1">
                            Current Password *
                          </label>
                          <input
                            type={showChangePw ? 'text' : 'password'}
                            required
                            value={currentPw}
                            onChange={(e) => setCurrentPw(e.target.value)}
                            className="w-full px-3 py-2.5 rounded-lg border border-gray-300 text-sm outline-none focus:ring-2 focus:ring-[#006B3C]"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-semibold text-gray-700 mb-1">
                              New Password *
                            </label>
                            <input
                              type={showChangePw ? 'text' : 'password'}
                              required
                              value={newPw}
                              onChange={(e) => setNewPw(e.target.value)}
                              placeholder="Min 8 chars, A-Z, a-z, 0-9"
                              className="w-full px-3 py-2.5 rounded-lg border border-gray-300 text-sm outline-none focus:ring-2 focus:ring-[#006B3C]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-gray-700 mb-1">
                              Confirm New Password *
                            </label>
                            <input
                              type={showChangePw ? 'text' : 'password'}
                              required
                              value={confirmNewPw}
                              onChange={(e) => setConfirmNewPw(e.target.value)}
                              className="w-full px-3 py-2.5 rounded-lg border border-gray-300 text-sm outline-none focus:ring-2 focus:ring-[#006B3C]"
                            />
                          </div>
                        </div>
                        <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={showChangePw}
                            onChange={(e) => setShowChangePw(e.target.checked)}
                            className="w-3.5 h-3.5 rounded border-gray-300"
                          />
                          <span>Show passwords</span>
                        </label>
                        <button
                          type="submit"
                          disabled={isBusy}
                          className="px-6 py-2.5 bg-[#E31B23] hover:bg-[#B9151B] disabled:opacity-60 text-white font-bold rounded-lg text-xs transition-colors cursor-pointer"
                        >
                          Update Password
                        </button>
                      </form>
                    </div>
                  </div>
                )}

                {/* ADDRESS BOOK TAB */}
                {activeTab === 'addresses' && (
                  <div className="bg-white p-6 rounded-xl shadow-xs border border-[#DDE6E1] space-y-5">
                    <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                      <div>
                        <h3 className="text-base font-bold text-[#222222]">
                          {lang === 'en' ? 'Address Book' : 'ঠিকানা বই'}
                        </h3>
                        <p className="text-xs text-gray-500">
                          Manage your shipping & billing addresses across Bangladesh.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={openAddAddressForm}
                        className="px-3.5 py-2 bg-[#006B3C] hover:bg-[#004F2D] text-white font-bold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add New Address</span>
                      </button>
                    </div>

                    {isAddressFormOpen && (
                      <form
                        onSubmit={handleSaveAddress}
                        className="bg-[#F7F9F8] p-4 rounded-xl border border-[#DDE6E1] space-y-3"
                      >
                        <h4 className="text-xs font-bold text-[#004F2D] uppercase">
                          {editingAddressId ? 'Edit Saved Address' : 'Add New Address'}
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-700 mb-1">Label</label>
                            <select
                              value={addrLabel}
                              onChange={(e) => setAddrLabel(e.target.value as any)}
                              className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                            >
                              <option value="Home">Home</option>
                              <option value="Office">Office</option>
                              <option value="Other">Other</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                              Recipient Full Name *
                            </label>
                            <input
                              type="text"
                              required
                              value={addrFullName}
                              onChange={(e) => setAddrFullName(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                              Mobile Number *
                            </label>
                            <input
                              type="tel"
                              required
                              value={addrPhone}
                              onChange={(e) => setAddrPhone(e.target.value)}
                              placeholder="017XXXXXXXX"
                              className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs font-mono"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                            Street Address (House / Road / Area / Thana) *
                          </label>
                          <input
                            type="text"
                            required
                            value={addrLine}
                            onChange={(e) => setAddrLine(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-700 mb-1">City / Thana *</label>
                            <input
                              type="text"
                              required
                              value={addrCity}
                              onChange={(e) => setAddrCity(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-700 mb-1">District *</label>
                            <select
                              value={addrDistrict}
                              onChange={(e) => setAddrDistrict(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                            >
                              {BD_DISTRICTS.map((d) => (
                                <option key={d} value={d}>
                                  {d}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-700 mb-1">Division</label>
                            <input
                              type="text"
                              value={addrDivision}
                              onChange={(e) => setAddrDivision(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-4 text-xs pt-1">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={addrDefaultShip}
                              onChange={(e) => setAddrDefaultShip(e.target.checked)}
                            />
                            <span>Set as Default Shipping Address</span>
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={addrDefaultBill}
                              onChange={(e) => setAddrDefaultBill(e.target.checked)}
                            />
                            <span>Set as Default Billing Address</span>
                          </label>
                        </div>

                        <div className="flex items-center gap-2 pt-2">
                          <button
                            type="submit"
                            disabled={isBusy}
                            className="px-4 py-2 bg-[#006B3C] text-white font-bold rounded-lg text-xs cursor-pointer"
                          >
                            {isBusy ? 'Saving...' : 'Save Address'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsAddressFormOpen(false)}
                            className="px-4 py-2 border border-gray-300 bg-white text-gray-700 font-semibold rounded-lg text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}

                    {(snapshot?.addresses.length || 0) === 0 ? (
                      <div className="text-center py-10 text-gray-400 space-y-2">
                        <MapPin className="w-8 h-8 mx-auto text-gray-300" />
                        <p className="text-xs font-semibold text-gray-600">
                          No addresses saved in your Address Book yet.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {snapshot?.addresses.map((addr) => (
                          <div
                            key={addr.id}
                            className="p-4 rounded-xl border border-[#DDE6E1] bg-white space-y-2 relative"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="px-2 py-0.5 bg-gray-100 text-gray-800 rounded text-[10px] font-bold uppercase">
                                  {addr.label}
                                </span>
                                {addr.isDefaultShipping && (
                                  <span className="px-2 py-0.5 bg-emerald-100 text-[#004F2D] rounded text-[10px] font-bold">
                                    Default Shipping
                                  </span>
                                )}
                                {addr.isDefaultBilling && (
                                  <span className="px-2 py-0.5 bg-sky-100 text-sky-800 rounded text-[10px] font-bold">
                                    Default Billing
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditAddressForm(addr)}
                                  className="p-1.5 text-gray-500 hover:text-[#006B3C] cursor-pointer"
                                  title="Edit Address"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAddress(addr.id)}
                                  className="p-1.5 text-gray-400 hover:text-[#E31B23] cursor-pointer"
                                  title="Delete Address"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="text-xs text-gray-700 space-y-0.5">
                              <p className="font-bold text-gray-900">{addr.fullName}</p>
                              <p>{addr.address}</p>
                              <p>
                                {addr.city}, {addr.district}
                                {addr.division && addr.division !== addr.district ? ` (${addr.division})` : ''}
                              </p>
                              <p className="font-mono text-gray-500">{addr.phone}</p>
                            </div>

                            {(!addr.isDefaultShipping || !addr.isDefaultBilling) && (
                              <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-100 text-[11px]">
                                {!addr.isDefaultShipping && (
                                  <button
                                    type="button"
                                    onClick={() => handleSetDefaultAddress(addr.id, 'shipping')}
                                    className="text-[#006B3C] font-semibold hover:underline cursor-pointer"
                                  >
                                    Make Default Shipping
                                  </button>
                                )}
                                {!addr.isDefaultBilling && (
                                  <button
                                    type="button"
                                    onClick={() => handleSetDefaultAddress(addr.id, 'billing')}
                                    className="text-sky-700 font-semibold hover:underline cursor-pointer"
                                  >
                                    Make Default Billing
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* PAYMENT OPTIONS TAB */}
                {activeTab === 'payments' && (
                  <div className="bg-white p-6 rounded-xl shadow-xs border border-[#DDE6E1] space-y-5">
                    <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                      <div>
                        <h3 className="text-base font-bold text-[#222222]">My Payment Options</h3>
                        <p className="text-xs text-gray-500">
                          Manage masked MFS wallets (bKash, Nagad, Rocket) and COD preferences. Raw card/PIN secrets are never stored.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsPaymentFormOpen(!isPaymentFormOpen)}
                        className="px-3.5 py-2 bg-[#006B3C] hover:bg-[#004F2D] text-white font-bold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add Payment Option</span>
                      </button>
                    </div>

                    {isPaymentFormOpen && (
                      <form
                        onSubmit={handleAddPaymentOption}
                        className="bg-[#F7F9F8] p-4 rounded-xl border border-[#DDE6E1] space-y-3 max-w-lg"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-700 mb-1">Method Type</label>
                            <select
                              value={payType}
                              onChange={(e) => setPayType(e.target.value as any)}
                              className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                            >
                              <option value="bkash">bKash Wallet</option>
                              <option value="nagad">Nagad Wallet</option>
                              <option value="rocket">DBBL Rocket</option>
                              <option value="cod">Cash on Delivery (COD)</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-700 mb-1">Label</label>
                            <input
                              type="text"
                              value={payLabel}
                              onChange={(e) => setPayLabel(e.target.value)}
                              placeholder="e.g. Personal bKash"
                              className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                            />
                          </div>
                        </div>

                        {payType !== 'cod' && (
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                              Wallet Number (Stored Masked Only) *
                            </label>
                            <input
                              type="text"
                              required
                              value={payAccount}
                              onChange={(e) => setPayAccount(e.target.value)}
                              placeholder="017XXXXXXXX"
                              className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs font-mono"
                            />
                          </div>
                        )}

                        <label className="flex items-center gap-2 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={payDefault}
                            onChange={(e) => setPayDefault(e.target.checked)}
                          />
                          <span>Set as default payment option</span>
                        </label>

                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={isBusy}
                            className="px-4 py-2 bg-[#006B3C] text-white font-bold rounded-lg text-xs cursor-pointer"
                          >
                            Save Option
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsPaymentFormOpen(false)}
                            className="px-4 py-2 border border-gray-300 bg-white text-gray-700 font-semibold rounded-lg text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}

                    {(snapshot?.paymentOptions.length || 0) === 0 ? (
                      <div className="text-center py-10 text-gray-400 space-y-2">
                        <CreditCard className="w-8 h-8 mx-auto text-gray-300" />
                        <p className="text-xs font-semibold text-gray-600">
                          No saved payment options yet. Cash on Delivery is always available at checkout.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {snapshot?.paymentOptions.map((pm) => (
                          <div
                            key={pm.id}
                            className="p-4 rounded-xl border border-[#DDE6E1] flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#006B3C] flex items-center justify-center font-bold text-xs uppercase">
                                {pm.type}
                              </div>
                              <div>
                                <div className="flex items-center gap-2">
                                  <p className="text-xs font-bold text-gray-900">{pm.label}</p>
                                  {pm.isDefault && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-[#004F2D] text-[10px] font-bold">
                                      Default
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs font-mono text-gray-500 mt-0.5">{pm.maskedAccount}</p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeletePaymentOption(pm.id)}
                              className="p-1.5 text-gray-400 hover:text-[#E31B23] cursor-pointer"
                              title="Remove payment option"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ORDERS & TRACKING TAB */}
                {activeTab === 'orders' && (
                  <div className="bg-white p-6 rounded-xl shadow-xs border border-[#DDE6E1] space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
                      <h3 className="text-base font-bold text-[#222222]">
                        {lang === 'en' ? 'My Orders & Live Tracking' : 'আমার অর্ডার ও ট্র্যাকিং'}
                      </h3>
                      <input
                        type="text"
                        value={orderSearchQuery}
                        onChange={(e) => setOrderSearchQuery(e.target.value)}
                        placeholder="Search by Order ID or item..."
                        className="px-3 py-1.5 rounded-lg border border-gray-300 text-xs w-full sm:w-64 outline-none focus:border-[#006B3C]"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap text-xs">
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'to_pay', label: 'To Pay / Pending' },
                          { id: 'to_ship', label: 'To Ship' },
                          { id: 'to_receive', label: 'To Receive' },
                          { id: 'completed', label: 'Completed' },
                          { id: 'cancelled', label: 'Cancelled' }
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setOrderStatusFilter(tab.id)}
                          className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                            orderStatusFilter === tab.id
                              ? 'bg-[#006B3C] text-white'
                              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {filteredOrders.length === 0 ? (
                      <div className="text-center py-10 text-gray-400 space-y-2">
                        <ShoppingBag className="w-8 h-8 mx-auto text-gray-300" />
                        <p className="text-xs font-semibold text-gray-600">
                          {customerOrders.length === 0
                            ? 'You have not placed any orders with this account yet.'
                            : 'No orders match the selected filter.'}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {filteredOrders.map((ord) => {
                          const canCancel = ord.status === 'pending' || ord.status === 'confirmed';
                          const canReturn =
                            ord.status === 'delivered' &&
                            !snapshot?.returns.some((r) => r.orderId === ord.id);
                          const isExpanded = expandedOrderId === ord.id;

                          return (
                            <div
                              key={ord.id}
                              className="border border-[#DDE6E1] rounded-xl p-4 space-y-3 bg-[#F7F9F8]/40"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-gray-100 text-xs">
                                <div>
                                  <span className="font-mono font-bold text-gray-900">Order #{ord.id}</span>
                                  <span className="text-gray-400 ml-2">{ord.createdAt}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-100 text-[#004F2D]">
                                    {ord.status}
                                  </span>
                                  <span className="font-mono font-bold text-[#E31B23]">
                                    ৳{ord.total.toLocaleString()}
                                  </span>
                                </div>
                              </div>

                              <div className="space-y-2">
                                {ord.items.map((it, idx) => (
                                  <div key={idx} className="flex items-center gap-3 text-xs">
                                    <img
                                      src={it.image}
                                      alt={it.name}
                                      className="w-11 h-11 rounded-lg object-cover border border-gray-200 bg-white shrink-0"
                                    />
                                    <div className="flex-1 min-w-0">
                                      <p className="font-semibold text-gray-900 truncate">{it.name}</p>
                                      <p className="text-[11px] text-gray-500">
                                        Qty: {it.quantity} × ৳{it.price.toLocaleString()}
                                      </p>
                                    </div>
                                  </div>
                                ))}
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 text-xs">
                                <div className="text-[11px] text-gray-500">
                                  <span>{ord.courierName || 'BanglaXpress Courier'}</span>
                                  {ord.trackingNumber && (
                                    <span className="font-mono ml-2 text-gray-700">
                                      Tracking: {ord.trackingNumber}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setExpandedOrderId(isExpanded ? null : ord.id)}
                                    className="px-2.5 py-1 border border-gray-300 bg-white rounded-lg text-[11px] font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                                  >
                                    {isExpanded ? 'Hide Timeline' : 'Track Timeline'}
                                  </button>
                                  {canCancel && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCancellingOrderId(ord.id);
                                        setCancelReason('');
                                      }}
                                      className="px-2.5 py-1 bg-rose-50 border border-rose-200 text-[#B9151B] rounded-lg text-[11px] font-bold hover:bg-rose-100 cursor-pointer"
                                    >
                                      Cancel Order
                                    </button>
                                  )}
                                  {canReturn && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReturningOrderId(ord.id);
                                        setReturnDetails('');
                                      }}
                                      className="px-2.5 py-1 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-[11px] font-bold hover:bg-amber-100 cursor-pointer"
                                    >
                                      Request Return
                                    </button>
                                  )}
                                </div>
                              </div>

                              {isExpanded && ord.timeline && (
                                <div className="pt-2 pl-2 border-l-2 border-[#006B3C]/30 space-y-2 text-[11px]">
                                  {ord.timeline.map((step, sIdx) => (
                                    <div key={sIdx} className="flex items-start gap-2">
                                      <span
                                        className={`w-2 h-2 rounded-full mt-1 shrink-0 ${
                                          step.completed ? 'bg-[#006B3C]' : 'bg-gray-300'
                                        }`}
                                      />
                                      <div>
                                        <p className="font-bold text-gray-800">{step.title}</p>
                                        <p className="text-gray-500">{step.description}</p>
                                        <p className="text-[10px] text-gray-400">{step.timestamp}</p>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Cancel Order Inline Modal */}
                    {cancellingOrderId && (
                      <form
                        onSubmit={handleCancelOrder}
                        className="p-4 bg-rose-50 border border-rose-200 rounded-xl space-y-3"
                      >
                        <h4 className="text-xs font-bold text-[#B9151B]">
                          Confirm Order Cancellation (#{cancellingOrderId})
                        </h4>
                        <input
                          type="text"
                          required
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          placeholder="Reason for cancellation..."
                          className="w-full px-3 py-2 bg-white border border-rose-300 rounded-lg text-xs outline-none"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={isBusy}
                            className="px-3.5 py-1.5 bg-[#E31B23] text-white font-bold rounded-lg text-xs cursor-pointer"
                          >
                            Confirm Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => setCancellingOrderId(null)}
                            className="px-3.5 py-1.5 bg-white border border-gray-300 text-gray-700 font-semibold rounded-lg text-xs cursor-pointer"
                          >
                            Keep Order
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Return Request Inline Modal */}
                    {returningOrderId && (
                      <form
                        onSubmit={handleSubmitReturn}
                        className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-3"
                      >
                        <h4 className="text-xs font-bold text-amber-900">
                          Submit Return Request (#{returningOrderId})
                        </h4>
                        <select
                          value={returnReason}
                          onChange={(e) => setReturnReason(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-amber-300 rounded-lg text-xs"
                        >
                          <option value="Defective or Damaged Product">Defective or Damaged Product</option>
                          <option value="Wrong Item Delivered">Wrong Item Delivered</option>
                          <option value="Size or Variant Mismatch">Size or Variant Mismatch</option>
                          <option value="Missing Accessories">Missing Accessories</option>
                        </select>
                        <textarea
                          rows={2}
                          value={returnDetails}
                          onChange={(e) => setReturnDetails(e.target.value)}
                          placeholder="Additional details for our QA team..."
                          className="w-full px-3 py-2 bg-white border border-amber-300 rounded-lg text-xs"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={isBusy}
                            className="px-3.5 py-1.5 bg-[#006B3C] text-white font-bold rounded-lg text-xs cursor-pointer"
                          >
                            Submit Return Request
                          </button>
                          <button
                            type="button"
                            onClick={() => setReturningOrderId(null)}
                            className="px-3.5 py-1.5 bg-white border border-gray-300 text-gray-700 font-semibold rounded-lg text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {/* RETURNS TAB */}
                {activeTab === 'returns' && (
                  <div className="bg-white p-6 rounded-xl shadow-xs border border-[#DDE6E1] space-y-4">
                    <h3 className="text-base font-bold text-[#222222] pb-2 border-b border-gray-100">
                      {lang === 'en' ? 'My Returns & Refund Requests' : 'রিটার্ন ও রিফান্ড অনুরোধ'}
                    </h3>
                    {(snapshot?.returns.length || 0) === 0 ? (
                      <div className="text-center py-10 text-gray-400 space-y-2">
                        <RotateCcw className="w-8 h-8 mx-auto text-gray-300" />
                        <p className="text-xs font-semibold text-gray-600">
                          You have no return requests. Delivered orders can request a return from All Orders.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {snapshot?.returns.map((ret) => (
                          <div key={ret.id} className="p-4 border border-[#DDE6E1] rounded-xl text-xs space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="font-mono font-bold text-gray-900">
                                Order #{ret.orderId} • {ret.id}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-100 text-amber-800">
                                {ret.status}
                              </span>
                            </div>
                            <p className="font-semibold text-gray-800">{ret.reason}</p>
                            {ret.details && <p className="text-gray-500">{ret.details}</p>}
                            <p className="text-gray-600 font-mono">Refund Amount: ৳{ret.refundAmount.toLocaleString()}</p>
                            {ret.adminNote && (
                              <p className="text-[11px] bg-emerald-50 text-[#004F2D] p-2 rounded mt-1">
                                Support update: {ret.adminNote}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* CANCELLATIONS TAB */}
                {activeTab === 'cancellations' && (
                  <div className="bg-white p-6 rounded-xl shadow-xs border border-[#DDE6E1] space-y-4">
                    <h3 className="text-base font-bold text-[#222222] pb-2 border-b border-gray-100">
                      {lang === 'en' ? 'My Cancelled Orders' : 'বাতিলকৃত অর্ডারসমূহ'}
                    </h3>
                    {(snapshot?.cancellations.length || 0) === 0 ? (
                      <div className="text-center py-10 text-gray-400 space-y-2">
                        <Ban className="w-8 h-8 mx-auto text-gray-300" />
                        <p className="text-xs font-semibold text-gray-600">No cancelled orders.</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {snapshot?.cancellations.map((can) => (
                          <div key={can.id} className="p-4 border border-[#DDE6E1] rounded-xl text-xs space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="font-mono font-bold text-gray-900">Order #{can.orderId}</span>
                              <span className="font-mono font-bold text-[#E31B23]">
                                ৳{can.orderTotal.toLocaleString()}
                              </span>
                            </div>
                            <p className="text-gray-600">Reason: {can.reason}</p>
                            <p className="text-[11px] text-gray-400">
                              Refund Status: {can.refundStatus.replace('_', ' ')} • {new Date(can.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* REVIEWS TAB */}
                {activeTab === 'reviews' && (
                  <div className="space-y-6">
                    <div className="bg-white p-6 rounded-xl shadow-xs border border-[#DDE6E1] space-y-4">
                      <h3 className="text-base font-bold text-[#222222] pb-2 border-b border-gray-100">
                        To Be Reviewed ({itemsToReview.length})
                      </h3>
                      {itemsToReview.length === 0 ? (
                        <p className="text-xs text-gray-400 py-4 text-center">
                          No delivered items waiting for your review.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {itemsToReview.map((item) => (
                            <div
                              key={`${item.orderId}-${item.productId}`}
                              className="p-3 border border-[#DDE6E1] rounded-xl flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <img
                                  src={item.image}
                                  alt={item.name}
                                  className="w-11 h-11 rounded-lg object-cover border border-gray-200 shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="font-bold text-gray-900 truncate">{item.name}</p>
                                  <p className="text-[11px] text-gray-500 font-mono">Order #{item.orderId}</p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setReviewDraft({
                                    orderId: item.orderId,
                                    productId: item.productId,
                                    productName: item.name,
                                    rating: 5,
                                    comment: ''
                                  })
                                }
                                className="px-3 py-1.5 bg-[#006B3C] text-white font-bold rounded-lg text-xs cursor-pointer shrink-0"
                              >
                                Write Review
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {reviewDraft && (
                        <form
                          onSubmit={handleSubmitReview}
                          className="p-4 bg-[#F7F9F8] border border-[#DDE6E1] rounded-xl space-y-3"
                        >
                          <h4 className="text-xs font-bold text-[#004F2D]">
                            Reviewing: {reviewDraft.productName}
                          </h4>
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                onClick={() => setReviewDraft({ ...reviewDraft, rating: star })}
                                className="p-1 cursor-pointer"
                              >
                                <Star
                                  className={`w-5 h-5 ${
                                    star <= reviewDraft.rating
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-gray-300'
                                  }`}
                                />
                              </button>
                            ))}
                          </div>
                          <textarea
                            required
                            rows={3}
                            value={reviewDraft.comment}
                            onChange={(e) => setReviewDraft({ ...reviewDraft, comment: e.target.value })}
                            placeholder="Share your honest experience with this product..."
                            className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg text-xs outline-none"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              disabled={isBusy}
                              className="px-4 py-1.5 bg-[#006B3C] text-white font-bold rounded-lg text-xs cursor-pointer"
                            >
                              Publish Review
                            </button>
                            <button
                              type="button"
                              onClick={() => setReviewDraft(null)}
                              className="px-4 py-1.5 bg-white border border-gray-300 text-gray-700 font-semibold rounded-lg text-xs cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </div>

                    <div className="bg-white p-6 rounded-xl shadow-xs border border-[#DDE6E1] space-y-4">
                      <h3 className="text-base font-bold text-[#222222] pb-2 border-b border-gray-100">
                        My Review History ({snapshot?.reviews.length || 0})
                      </h3>
                      {(snapshot?.reviews.length || 0) === 0 ? (
                        <div className="text-center py-8 text-gray-400 space-y-2">
                          <Star className="w-8 h-8 mx-auto text-gray-300" />
                          <p className="text-xs font-semibold text-gray-600">You have not written any reviews yet.</p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {snapshot?.reviews.map((rev) => {
                            const statusLabel =
                              rev.status === 'approved'
                                ? 'Approved'
                                : rev.status === 'rejected'
                                ? 'Rejected'
                                : 'Pending Approval';
                            const statusCls =
                              rev.status === 'approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : rev.status === 'rejected'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800';
                            return (
                              <div key={rev.id} className="p-4 border border-[#DDE6E1] rounded-xl text-xs space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-gray-900">{rev.productName}</span>
                                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${statusCls}`}>
                                      {statusLabel}
                                    </span>
                                  </div>
                                  <span className="inline-flex items-center gap-1 text-amber-500 font-bold">
                                    <Star className="w-3.5 h-3.5 fill-amber-400" />
                                    {rev.rating}/5
                                  </span>
                                </div>
                                <p className="text-gray-700">{rev.comment}</p>
                                {rev.adminReply && (
                                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-950">
                                    <strong className="text-emerald-800">Store Reply:</strong> {rev.adminReply}
                                  </div>
                                )}
                                {rev.status === 'rejected' && rev.moderationNote && (
                                  <p className="text-[11px] text-rose-700">Note: {rev.moderationNote}</p>
                                )}
                                <p className="text-[10px] text-gray-400 font-mono">
                                  {rev.verifiedPurchase && rev.orderId
                                    ? `Verified Purchase • Order #${rev.orderId}`
                                    : 'Customer Review'}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* WISHLIST TAB */}
                {activeTab === 'wishlist' && (
                  <div className="bg-white p-6 rounded-xl shadow-xs border border-[#DDE6E1] space-y-4">
                    <h3 className="text-base font-bold text-[#222222] pb-2 border-b border-gray-100">
                      My Wishlist ({wishlistProducts.length})
                    </h3>
                    {wishlistProducts.length === 0 ? (
                      <div className="text-center py-10 text-gray-400 space-y-2">
                        <Heart className="w-8 h-8 mx-auto text-gray-300" />
                        <p className="text-xs font-semibold text-gray-600">Your wishlist is empty.</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {wishlistProducts.map((prod) => (
                          <div
                            key={prod.id}
                            className="p-3 border border-[#DDE6E1] rounded-xl flex items-center gap-3 text-xs"
                          >
                            <img
                              src={prod.images[0]}
                              alt={prod.name}
                              className="w-16 h-16 rounded-lg object-cover border border-gray-200 cursor-pointer shrink-0"
                              onClick={() => {
                                onClose();
                                onSelectProduct(prod);
                              }}
                            />
                            <div className="flex-1 min-w-0 space-y-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onSelectProduct(prod);
                                }}
                                className="font-bold text-gray-900 hover:text-[#006B3C] truncate block text-left w-full cursor-pointer"
                              >
                                {getProductTitle(prod, lang)}
                              </button>
                              <p className="font-mono font-bold text-[#E31B23]">৳{prod.price.toLocaleString()}</p>
                              <div className="flex items-center gap-2 pt-1">
                                {onAddToCart && (
                                  <button
                                    type="button"
                                    onClick={() => onAddToCart(prod)}
                                    className="px-2.5 py-1 bg-[#006B3C] text-white font-bold rounded text-[11px] flex items-center gap-1 cursor-pointer"
                                  >
                                    <ShoppingCart className="w-3 h-3" />
                                    Add to Cart
                                  </button>
                                )}
                                {onToggleWishlist && (
                                  <button
                                    type="button"
                                    onClick={() => onToggleWishlist(prod)}
                                    className="px-2 py-1 text-gray-500 hover:text-[#E31B23] text-[11px] cursor-pointer"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
