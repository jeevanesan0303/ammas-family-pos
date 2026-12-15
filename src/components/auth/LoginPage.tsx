
import React, { useEffect, useRef, useState } from 'react';

import {
  ChefHat,
  Heart,
  Monitor,
  ChartNoAxesColumnIncreasing,
  Users,
  ShieldCheck,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowLeft,
  LoaderCircle,
  AlertCircle,
} from 'lucide-react';

import { useApp } from '../../context/AppContext';
import logoImg from '../../assets/logo.png';

import './LoginPage.css';

/* ==========================================
   POS FEATURES
   ========================================== */

const features = [
  {
    icon: Monitor,
    title: 'Smart POS',
  },
  {
    icon: ChartNoAxesColumnIncreasing,
    title: 'Sales Analytics',
  },
  {
    icon: Users,
    title: 'Customer Loyalty',
  },
  {
    icon: ShieldCheck,
    title: 'Secure & Reliable',
  },
];

/* ==========================================
   LOGIN PAGE
   ========================================== */

export const LoginPage: React.FC = () => {
  const { loginWithCredentials } = useApp();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isForgotOpen, setIsForgotOpen] = useState(false);

  const [error, setError] = useState('');

  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const backButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isForgotOpen) {
      backButtonRef.current?.focus();
    } else {
      emailInputRef.current?.focus();
    }
  }, [isForgotOpen]);

  const handleEmailKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;

    event.preventDefault();

    if (event.repeat || isSubmitting) return;

    const username = email.trim();

    if (!username) {
      setError('Please enter your email or username.');
      return;
    }

    if (username.includes('@') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username)) {
      setError('Please enter a valid email address.');
      return;
    }

    setError('');
    passwordInputRef.current?.focus();
  };

  /* ==========================================
     LOGIN VALIDATION
     ========================================== */

  const handleLogin = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    if (isSubmitting) return;

    setError('');

    const username = email.trim();

    if (!username) {
      setError('Please enter your email or username.');
      return;
    }

    if (
      username.includes('@') &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username)
    ) {
      setError('Please enter a valid email address.');
      return;
    }

    if (!password.trim()) {
      setError('Please enter your password.');
      return;
    }

    try {
      setIsSubmitting(true);

      const result = await loginWithCredentials(
        username,
        password
      );

      if (!result.success) {
        setError(
          result.message || 'Invalid login credentials.'
        );
      }
    } catch {
      setError(
        'Unable to sign in. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  /* ==========================================
     PASSWORD ASSISTANCE
     ========================================== */

  const openForgotPassword = () => {
    setShowPassword(false);
    setError('');
    setIsForgotOpen(true);
  };

  const closeForgotPassword = () => {
    setError('');
    setIsForgotOpen(false);
  };

  /* ==========================================
     PAGE CONTENT
     ========================================== */

  return (
    <main
      className="amma-login"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && isForgotOpen) {
          event.preventDefault();
          closeForgotPassword();
        }
      }}
    >

      {/* =====================================
          LEFT BRAND SECTION
          ===================================== */}

      <section
        className="amma-brand-section"
        aria-label="Amma's Family Restaurant"
      >

        {/* TOP LEFT DECORATIVE CHEF HAT */}

        <div
          className="amma-left-decoration"
          aria-hidden="true"
        >
          <ChefHat strokeWidth={0.8} />
        </div>

        {/* BOTTOM LEFT DECORATIVE WAVES */}

        <svg
          className="amma-brand-wave"
          viewBox="0 0 824 300"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient
              id="ammaCreamWave"
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
            >
              <stop
                offset="0%"
                stopColor="#efd2a0"
                stopOpacity="0.55"
              />

              <stop
                offset="100%"
                stopColor="#fff7eb"
                stopOpacity="0.05"
              />
            </linearGradient>
          </defs>

          <path
            d="M0 15 C170 65 260 230 520 300 L0 300 Z"
            fill="url(#ammaCreamWave)"
          />

          <path
            d="M0 90 C160 85 220 245 460 300"
            fill="none"
            stroke="#fffaf1"
            strokeWidth="4"
            opacity="0.8"
          />
        </svg>

        {/* =====================================
            BRAND HEADING
            ===================================== */}

        <header className="amma-brand-header">

          <div className="amma-chef-icon">
            <ChefHat
              strokeWidth={1.15}
              aria-hidden="true"
            />
          </div>

          <h1 className="amma-brand-title">
            <span>Amma&apos;s</span> Family Restaurant
          </h1>

          <div
            className="amma-heart-divider"
            aria-hidden="true"
          >
            <span />

            <Heart
              fill="currentColor"
              strokeWidth={0}
            />

            <span />
          </div>

          <h2 className="amma-brand-subtitle">
            Delicious Food. Family Moments.
          </h2>

          <p className="amma-brand-description">
            A complete POS solution to manage your
            restaurant business
            <br className="amma-desktop-break" />
            {' '}with ease and elegance.
          </p>

        </header>

        {/* =====================================
            RESTAURANT LOGO
            ===================================== */}

        <div className="amma-logo-container">

          <div
            className="amma-logo-glow"
            aria-hidden="true"
          />

          <img
            src={logoImg}
            alt="Amma's Family Restaurant Logo"
            className="amma-restaurant-logo"
            draggable={false}
            loading="eager"
            decoding="async"
          />

        </div>

        {/* =====================================
            BOTTOM ANIMATED FEATURES
            ===================================== */}

        <div
          className="amma-features"
          aria-label="Restaurant POS features"
        >

          {features.map(({ icon: Icon, title }) => (
            <div
              className="amma-feature"
              key={title}
            >

              <div className="amma-feature-icon">

                <Icon
                  strokeWidth={2.5}
                  aria-hidden="true"
                />

              </div>

              <span className="amma-feature-title">
                {title}
              </span>

            </div>
          ))}

        </div>

      </section>

      {/* =====================================
          RIGHT AUTHENTICATION SECTION
          ===================================== */}

      <section
        className="amma-auth-section"
        aria-label="Staff login"
      >

        {/* BOTTOM RIGHT CHEF HAT */}

        <div
          className="amma-right-decoration"
          aria-hidden="true"
        >
          <ChefHat strokeWidth={0.85} />
        </div>

        {/* BOTTOM RIGHT GOLDEN CURVE */}

        <svg
          className="amma-gold-curve"
          viewBox="0 0 824 180"
          preserveAspectRatio="none"
          aria-hidden="true"
        >

          <defs>

            <linearGradient
              id="ammaGoldGradient"
              x1="0%"
              y1="0%"
              x2="100%"
              y2="0%"
            >
              <stop
                offset="0%"
                stopColor="#a66a19"
              />

              <stop
                offset="45%"
                stopColor="#f9d678"
              />

              <stop
                offset="75%"
                stopColor="#d6a03c"
              />

              <stop
                offset="100%"
                stopColor="#f8d375"
              />
            </linearGradient>

            <linearGradient
              id="ammaRedWave"
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
            >
              <stop
                offset="0%"
                stopColor="#99080e"
              />

              <stop
                offset="100%"
                stopColor="#590204"
              />
            </linearGradient>

          </defs>

          <path
            d="M360 180 Q650 165 824 65 L824 180 Z"
            fill="url(#ammaRedWave)"
          />

          <path
            d="M360 180 Q650 165 824 65"
            fill="none"
            stroke="url(#ammaGoldGradient)"
            strokeWidth="10"
          />

        </svg>

        {/* =====================================
            LOGIN CARD
            ===================================== */}

        <article className="amma-auth-card">

          {/* LOGIN CARD HEADER */}

          <header className="amma-auth-header">

            <div className="amma-auth-emblem">

              {isForgotOpen ? (
                <Mail strokeWidth={1.9} />
              ) : (
                <Lock strokeWidth={1.9} />
              )}

            </div>

            <h2 className="amma-auth-title">
              {isForgotOpen
                ? 'Forgot Password?'
                : 'POS Staff Login'}
            </h2>

            <p className="amma-auth-description">
              {isForgotOpen
                ? 'Get assistance with your account'
                : 'Enter your credentials to manage sales'}
            </p>

          </header>

          {/* =====================================
              FORGOT PASSWORD
              ===================================== */}

          {isForgotOpen ? (

            <div className="amma-forgot-content">

              <div className="amma-assistance-message">

                <Mail
                  size={28}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />

                <p>
                  Please contact your restaurant
                  administrator to reset your password.
                </p>

              </div>

              <button
                type="button"
                className="amma-submit"
                ref={backButtonRef}
                onClick={closeForgotPassword}
              >
                <ArrowLeft size={18} />

                <span>Back to Login</span>
              </button>

            </div>

          ) : (

            /* =====================================
               LOGIN FORM
               ===================================== */

            <form
              className="amma-auth-form"
              onSubmit={handleLogin}
              noValidate
              aria-busy={isSubmitting}
            >

              {/* EMAIL OR USERNAME */}

              <div className="amma-field">

                <label htmlFor="amma-email">
                  Email Address / Username
                </label>

                <div className="amma-input">

                  <Mail
                    className="amma-input-icon"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />

                  <input
                    id="amma-email"
                    ref={emailInputRef}
                    onKeyDown={handleEmailKeyDown}
                    name="username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="name@ammasrestaurant.com"
                    value={email}
                    required
                    disabled={isSubmitting}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setError('');
                    }}
                  />

                </div>

              </div>

              {/* PASSWORD FIELD */}

              <div className="amma-field">

                <div className="amma-password-label">

                  <label htmlFor="amma-password">
                    Password
                  </label>

                  <button
                    type="button"
                    className="amma-forgot-button"
                    onClick={openForgotPassword}
                    disabled={isSubmitting}
                  >
                    Forgot Password?
                  </button>

                </div>

                <div className="amma-input">

                  <Lock
                    className="amma-input-icon"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />

                  <input
                    id="amma-password"
                    ref={passwordInputRef}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && (event.repeat || event.nativeEvent.isComposing)) {
                        event.preventDefault();
                      }
                    }}
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    required
                    disabled={isSubmitting}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      setError('');
                    }}
                  />

                  <button
                    type="button"
                    className="amma-password-toggle"
                    aria-label={
                      showPassword
                        ? 'Hide password'
                        : 'Show password'
                    }
                    aria-controls="amma-password"
                    disabled={isSubmitting}
                    onClick={() => {
                      setShowPassword(
                        (previous) => !previous
                      );
                    }}
                  >

                    {showPassword ? (
                      <Eye strokeWidth={1.8} />
                    ) : (
                      <EyeOff strokeWidth={1.8} />
                    )}

                  </button>

                </div>

              </div>

              {/* VALIDATION ERROR */}

              {error && (
                <div
                  className="amma-error"
                  role="alert"
                >

                  <AlertCircle
                    size={17}
                    aria-hidden="true"
                  />

                  <span>{error}</span>

                </div>
              )}

              {/* SIGN IN BUTTON */}

              <button
                type="submit"
                className="amma-submit"
                disabled={isSubmitting}
              >

                {isSubmitting && (
                  <LoaderCircle
                    className="amma-loading"
                    size={19}
                    aria-hidden="true"
                  />
                )}

                <span>
                  {isSubmitting
                    ? 'Signing In...'
                    : 'Sign In to System'}
                </span>

              </button>

            </form>

          )}

          {/* =====================================
              LOGIN CARD FOOTER
              ===================================== */}

          <footer className="amma-auth-footer">

            <ShieldCheck
              strokeWidth={1.9}
              aria-hidden="true"
            />

            <span>
              Staff Account Authentication
            </span>

          </footer>

        </article>

      </section>

    </main>
  );
};
