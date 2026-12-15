import React, {
  useEffect,
  useRef,
  useState
} from 'react';

import {
  X,
  CreditCard,
  Banknote,
  QrCode,
  Check,
  Receipt,
  Landmark,
  Loader2,
  AlertCircle
} from 'lucide-react';

import { useApp } from '../../context/AppContext';

import { PaymentMethod } from '../../types';

export const PaymentModal: React.FC = () => {
  const {
    isPaymentModalOpen,
    setIsPaymentModalOpen,
    cart,
    cartDiscount,
    processPayment,
    settings
  } = useApp();

  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>('Cash');

  const [cashAmount, setCashAmount] =
    useState<number>(0);

  const [notes, setNotes] =
    useState<string>('');

  const [cashError, setCashError] =
    useState<string>('');

  const [isProcessing, setIsProcessing] =
    useState<boolean>(false);

  const processingRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const cashRef = useRef<HTMLInputElement>(null);
  const notesRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  const subtotal = cart.reduce(
    (totalAmount, item) =>
      totalAmount +
      item.price * item.quantity,
    0
  );

  const total = Math.max(
    0,
    subtotal - cartDiscount
  );

  const changeDue =
    paymentMethod === 'Cash' &&
    cashAmount >= total
      ? cashAmount - total
      : 0;

  const shortageAmount =
    paymentMethod === 'Cash' &&
    cashAmount < total
      ? total - cashAmount
      : 0;

  const isCashInsufficient =
    paymentMethod === 'Cash' &&
    cashAmount < total;

  const paymentMethods: {
    id: PaymentMethod;
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'Cash',
      label: 'Cash',
      icon: (
        <Banknote className="w-5 h-5" />
      )
    },
    {
      id: 'Card',
      label: 'Card',
      icon: (
        <CreditCard className="w-5 h-5" />
      )
    },
    {
      id: 'QR',
      label: 'QR Payment',
      icon: (
        <QrCode className="w-5 h-5" />
      )
    },
    {
      id: 'Bank Transfer',
      label: 'Bank Transfer',
      icon: (
        <Landmark className="w-5 h-5" />
      )
    }
  ];

  useEffect(() => {
    if (isPaymentModalOpen) {
      setPaymentMethod('Cash');
      setCashAmount(0);
      setNotes('');
      setCashError('');
      if (!processingRef.current) setIsProcessing(false);
    }
  }, [isPaymentModalOpen]);

  useEffect(() => {
    if (!isPaymentModalOpen) return;
    const previous = document.activeElement;
    cashRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) {
        previous.focus();
      }
    };
  }, [isPaymentModalOpen]);

  useEffect(() => {
    if (!isPaymentModalOpen || isProcessing) return;
    if (paymentMethod === 'Cash') {
      cashRef.current?.focus();
      cashRef.current?.select();
    } else {
      notesRef.current?.focus();
    }
  }, [isPaymentModalOpen, paymentMethod, isProcessing]);

  if (!isPaymentModalOpen) {
    return null;
  }

  const handleClose = (): void => {
    if (isProcessing || processingRef.current) {
      return;
    }

    setIsPaymentModalOpen(false);
    setCashError('');
  };

  const handlePaymentMethodChange = (
    method: PaymentMethod
  ): void => {
    setPaymentMethod(method);
    setCashError('');

    if (method !== 'Cash') {
      setCashAmount(0);
    }
  };

  const handleCashAmountChange = (
    value: string
  ): void => {
    const amount =
      value === ''
        ? 0
        : Number(value);

    setCashAmount(amount);

    if (
      Number.isFinite(amount) &&
      amount >= total
    ) {
      setCashError('');
    }
  };

  const validatePayment = (): boolean => {
    if (cart.length === 0) {
      alert('Your cart is empty.');
      return false;
    }

    if (total <= 0) {
      alert(
        'The order total must be greater than zero.'
      );

      return false;
    }

    if (paymentMethod === 'Cash') {
      if (
        !Number.isFinite(cashAmount) ||
        cashAmount <= 0
      ) {
        setCashError(
          'Please enter the cash received.'
        );

        return false;
      }

      if (cashAmount < total) {
        setCashError(
          `Insufficient cash. Another ${settings.currency} ${shortageAmount.toFixed(2)} is required.`
        );

        return false;
      }
    }

    setCashError('');
    return true;
  };

  const handleConfirmPayment =
    async (): Promise<void> => {
      if (isProcessing || processingRef.current) {
        return;
      }

      if (!validatePayment()) {
        return;
      }

      processingRef.current = true;

      try {
        setIsProcessing(true);

        await processPayment(
          paymentMethod,
          notes.trim() || undefined
        );

        setCashAmount(0);
        setNotes('');
        setCashError('');
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Unable to complete payment.';

        alert(message);
      } finally {
        processingRef.current = false;
        setIsProcessing(false);
      }
    };

  const handleDialogKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.nativeEvent.isComposing) return;
    const key = event.key.toLowerCase();

    if (key === 'tab') {
      const controls = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled)'
        ) ?? []
      );
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!first || !last) {
        event.preventDefault();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }

    const methodKeys: Record<string, PaymentMethod> = {
      c: 'Cash', d: 'Card', q: 'QR', b: 'Bank Transfer'
    };
    const altShortcut = event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    const confirmShortcut = event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey && key === 'enter';
    const plainEnter = key === 'enter' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey;
    const escape = key === 'escape';
    if (!(escape || confirmShortcut || plainEnter || (altShortcut && (methodKeys[key] || key === 'e')))) return;
    event.stopPropagation();
    if (event.repeat || isProcessing || processingRef.current) {
      event.preventDefault();
      return;
    }
    if (escape) {
      event.preventDefault();
      handleClose();
    } else if (confirmShortcut) {
      event.preventDefault();
      void handleConfirmPayment();
    } else if (altShortcut) {
      event.preventDefault();
      if (key === 'e') {
        if (paymentMethod === 'Cash') {
          setCashAmount(total);
          setCashError('');
          notesRef.current?.focus();
        }
      } else {
        handlePaymentMethodChange(methodKeys[key]);
        if (methodKeys[key] === paymentMethod) {
          (paymentMethod === 'Cash' ? cashRef.current : notesRef.current)?.focus();
        }
      }
    } else if (event.target === cashRef.current) {
      event.preventDefault();
      notesRef.current?.focus();
    } else if (event.target === notesRef.current) {
      event.preventDefault();
      if (confirmRef.current?.disabled) cashRef.current?.focus();
      else confirmRef.current?.focus();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Complete Billing & Payment" onKeyDown={handleDialogKeyDown} className="bg-(--app-surface) w-full max-w-3xl max-h-[calc(100dvh-2rem)] flex flex-col rounded-3xl shadow-2xl overflow-hidden border border-(--app-border) animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="shrink-0 p-5 bg-(--app-surface-secondary) border-b border-(--app-border) flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-(--app-gold)" />

            <h2 className="text-lg font-black text-gray-900 font-serif">
              Complete Billing & Payment
            </h2>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close payment modal"
            disabled={isProcessing}
            className="p-1.5 rounded-full hover:bg-gray-200 text-gray-500 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="min-h-0 overflow-y-auto p-6 space-y-5">
          {/* Amount Due */}
          <div className="bg-linear-to-r from-brand-700 to-brand-800 text-white rounded-2xl p-4 flex items-center justify-between shadow-md">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-gold-100">
                Grand Total Due
              </p>

              <p className="text-3xl font-black font-mono">
                {settings.currency}{' '}
                {total.toFixed(2)}
              </p>
            </div>

            <div className="text-right text-xs text-gold-100">
              <p>
                Items:{' '}
                {cart.reduce(
                  (quantity, item) =>
                    quantity + item.quantity,
                  0
                )}
              </p>
            </div>
          </div>

          {/* Payment Method */}
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-2">
              Select Payment Method
            </label>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {paymentMethods.map(method => (
                <button
                  key={method.id}
                  aria-pressed={paymentMethod === method.id}
                  type="button"
                  onClick={() =>
                    handlePaymentMethodChange(
                      method.id
                    )
                  }
                  disabled={isProcessing}
                  className={`flex flex-col items-center justify-center p-3 rounded-2xl border transition-all disabled:opacity-50 ${
                    paymentMethod === method.id
                      ? 'border-(--app-gold) bg-(--app-gold-light) text-(--app-text) font-bold shadow-2xs'
                      : 'border-(--app-border) hover:bg-(--app-surface-hover) text-(--app-text-secondary)'
                  }`}
                >
                  <span
                    className={
                      paymentMethod === method.id
                        ? 'text-(--app-gold)'
                        : 'text-gray-400'
                    }
                  >
                    {method.icon}
                  </span>

                  <span className="text-xs mt-1">
                    {method.label}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Cash Received */}
          {paymentMethod === 'Cash' && (
            <div
              className={`p-3 rounded-2xl border space-y-2 ${
                cashError
                  ? 'bg-(--app-danger-bg) border-(--app-danger)'
                  : 'bg-(--app-surface-secondary) border-(--app-border)'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor="cash-received"
                  className="text-xs font-bold text-gray-700"
                >
                  Cash Received
                </label>

                {cashAmount >= total &&
                total > 0 ? (
                  <span className="text-xs font-semibold text-(--app-success)">
                    Change Due:{' '}

                    <span className="font-mono">
                      {settings.currency}{' '}
                      {changeDue.toFixed(2)}
                    </span>
                  </span>
                ) : cashAmount > 0 ? (
                  <span className="text-xs font-semibold text-(--app-danger)">
                    Shortage:{' '}

                    <span className="font-mono">
                      {settings.currency}{' '}
                      {shortageAmount.toFixed(2)}
                    </span>
                  </span>

                ) : null}
              </div>

              <div className="flex items-center gap-2">
                <input
                  id="cash-received"
                  ref={cashRef}
                  placeholder="0.00"
                  type="number"
                  min="0"
                  step="0.01"
                  value={cashAmount || ''}
                  onChange={event =>
                    handleCashAmountChange(
                      event.target.value
                    )
                  }
                  disabled={isProcessing}
                  onFocus={event => event.currentTarget.select()}
                  className={`flex-1 min-w-0 p-2.5 bg-(--app-input) border rounded-xl text-sm font-bold text-gray-900 focus:outline-none ${
                    cashError
                      ? 'border-red-400 focus:ring-1 focus:ring-red-400'
                      : 'border-gray-200 focus:ring-1 focus:ring-(--app-gold)'
                  }`}
                />

                <button
                  type="button"
                  onClick={() => {
                    setCashAmount(total);
                    setCashError('');
                  }}
                  disabled={isProcessing}
                  className="shrink-0 px-3 py-2.5 bg-[#E8BD65] hover:bg-[#F1D18A] text-[#321710] rounded-xl text-xs font-bold disabled:opacity-50"
                >
                  Exact{' '}

                  <span className="font-mono">
                    {settings.currency}{' '}
                    {total.toFixed(2)}
                  </span>
                </button>
              </div>

              {cashError && (
                <div role="alert" className="flex items-center gap-1.5 text-[11px] font-semibold text-(--app-danger)">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />

                  <span>{cashError}</span>
                </div>
              )}
            </div>
          )}

          {/* Notes */}
          <div>
            <label
              htmlFor="payment-notes"
              className="block text-xs font-bold text-gray-700 mb-1"
            >
              Order Notes
            </label>

            <input
              id="payment-notes"
              ref={notesRef}
              placeholder="e.g. Less spicy, no onions"
              type="text"
              value={notes}
              onChange={event =>
                setNotes(event.target.value)
              }
              disabled={isProcessing}
              className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-(--app-gold)"
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="shrink-0 p-5 bg-(--app-surface-secondary) border-t border-(--app-border) flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleClose}
            disabled={isProcessing}
            className="flex-1 py-3 px-4 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-50 transition-all"
          >
            Cancel
          </button>

          <button
            type="button"
            ref={confirmRef}
            onClick={() =>
              void handleConfirmPayment()
            }
            disabled={
              isProcessing ||
              cart.length === 0 ||
              total <= 0 ||
              isCashInsufficient
            }
            className="flex-1 py-3 px-4 bg-brand-700 hover:bg-brand-800 text-white disabled:opacity-50 disabled:cursor-not-allowed font-extrabold rounded-xl text-xs shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Processing...
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                Confirm & Print Receipt
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};