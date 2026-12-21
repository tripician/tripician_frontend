import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useAuth0 } from '@auth0/auth0-react';
import '../../assets/css/Signin.css';
import '../../assets/css/Signup.css';
import { Eye, EyeOff, Plane, MapPin, Globe, Brain, Check, ArrowLeft } from 'lucide-react';
import { authAPI } from '../../services/APIs/Auth/auth';
import { useNavigate, useLocation } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import type { AppDispatch } from '../../store';
import { nextFrom, safeNext } from '../../services/APIs/Auth/nextDestination';
import { peekPendingPrompt } from '../../utils/pendingTripicianAIPrompt';
import { signInWithPassword } from './passwordSignIn';
import VerifyEmailStep from './VerifyEmailStep';
import { useAuthBack, useAuthSwitch, useAuthSwitchLink } from './useAuthBack';
import { stashReturnTo } from '../../utils/pendingDraft';
import { emailTakenFrom, type SignInMethod } from './emailTaken';
import { fadeInLeft, fadeInRight, staggerContainer, staggerItem } from '../../utils/animations';
import { validateSignupEmail } from '../../utils/emailValidation';
import { botTrapFields } from './signupBotTraps';
import Seo from '../../components/Seo';

const GoogleSVG = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.29-8.16 2.29-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
  </svg>
);


const Signup = () => {
    const [showPassword, setShowPassword] = useState(false);
    const navigate = useNavigate();
    const location = useLocation();
    const { loginWithRedirect } = useAuth0();
    const goBack = useAuthBack();
    const switchTo = useAuthSwitch();
    const switchLink = useAuthSwitchLink();
    const signupBackground = import.meta.env.VITE_SIGNUPPAGE_IMAGE_URL as string | undefined;
    const logoUrl = import.meta.env.VITE_TRIPICIAN as string | undefined;

    const [formData, setFormData] = useState({
      firstName: '',
      lastName: '',
      email: '',
      password: '',
      confirmPassword: ''
    });

    /** The hidden bot trap field: people never see it, so it stays empty. */
    const [trap, setTrap] = useState('');
    /** When the form appeared, for the backend's "sent too fast" check. */
    const formOpenedAt = useRef(performance.now());

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const dispatch = useDispatch<AppDispatch>();
    /** True once the account exists and its emailed code is being asked for. */
    const [askingForCode, setAskingForCode] = useState(false);
    /** How the account that already has this email signs in, when sign-up said so. */
    const [emailTakenWith, setEmailTakenWith] = useState<SignInMethod | null>(null);

    const handleClickShowPassword = () => setShowPassword(v => !v);
    const handleMouseDownPassword = (event: React.MouseEvent<HTMLButtonElement>) => {
      event.preventDefault();
    };
    const handleMouseUpPassword = (event: React.MouseEvent<HTMLButtonElement>) => {
      event.preventDefault();
    };

    const handleInputChange = (field: string) => (event: React.ChangeEvent<HTMLInputElement>) => {
      setFormData(prev => ({
        ...prev,
        [field]: event.target.value
      }));
      if (error) {
        setError('');
        setEmailTakenWith(null);
      }
    };

    const validateForm = () => {
      if (!formData.firstName || !formData.lastName || !formData.email || !formData.password) {
        setError('Please fill in all required fields.');
        return false;
      }
      const emailCheck = validateSignupEmail(formData.email);
      if (!emailCheck.valid) {
        setError(emailCheck.error!);
        return false;
      }
      if (formData.password !== formData.confirmPassword) {
        setError('Passwords do not match.');
        return false;
      }
      if (formData.password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return false;
      }
      return true;
    };

    const handleSubmit = async (event: React.FormEvent) => {
      event.preventDefault();
      if (!validateForm()) return;

      setLoading(true);
      setError('');
      setEmailTakenWith(null);
      setSuccess('');

      try {
        const signupData = {
          fname: formData.firstName,
          lname: formData.lastName,
          email: formData.email,
          password: formData.password,
          ...botTrapFields(trap, formOpenedAt.current),
        };

        const response = await authAPI.signup(signupData);
        // Every email sign-up proves its address with the emailed code before it
        // can sign in, the same as in the app.
        if (response.data?.verificationRequired) {
          setAskingForCode(true);
          return;
        }
        setSuccess(response.data.message || 'Signup successful! Please check your email for verification.');

        setTimeout(() => {
          // Carries ?next= across, so a visitor who came here to create an
          // organisation lands on that page after signing in rather than on home.
          switchTo('/signin');
        }, 2000);
      } catch (err: any) {
        // Status only: the error's request config holds the password.
        console.error('Signup error:', err?.response?.status ?? err?.message);
        // The email already has an account: say how it signs in and offer that.
        const taken = emailTakenFrom(err);
        if (taken) {
          setEmailTakenWith(taken.signInWith);
          setError(taken.message);
          return;
        }
        const errData = err.response?.data;
        const errMsg = typeof errData === 'string' ? errData
          : errData?.message || errData?.title || errData?.error
          || 'An error occurred during signup. Please try again.';
        setError(errMsg);
      } finally {
        setLoading(false);
      }
    };

    /**
     * The code was accepted: sign in with the password just chosen and go
     * straight on, the code step showing "Verifying…" until then, as the app does.
     */
    const signInAfterCode = async () => {
      const result = await signInWithPassword({ email: formData.email, password: formData.password }, dispatch);
      if (result.status !== 'signedIn') {
        // Still owing the code straight after it was accepted: the step shows its
        // own "verified, but signing in failed" message.
        throw new Error(result.status === 'failed' ? result.error : undefined);
      }
      // As on the sign-in page: a TripicianAI prompt typed on the landing hero
      // wins, then a ?next= carried here, then home.
      navigate(peekPendingPrompt() ? '/tripicianai' : nextFrom(location.search));
    };

    /** To sign-in with the email already typed, keeping any ?next= this page was given. */
    const goToSignIn = () => {
      switchTo('/signin', { email: formData.email.trim() });
    };

    const handleGoogleSignUp = () => {
      // As on the sign-in page: the tab leaves the site, so `?next=` only survives
      // in storage. Without this a Google sign-up always landed on the home feed.
      const next = safeNext(new URLSearchParams(location.search).get('next'));
      if (next) stashReturnTo(next);

      loginWithRedirect({
        authorizationParams: {
          connection: 'google-oauth2',
          scope: 'openid profile email'
        }
      });
    };


  return (
    <div className="auth-root">
      <Seo
        title="Create your account"
        description="Join Tripician, the social network where travellers share the trips they actually took, plan new ones and find people to go with. Free to join."
        path="/signup"
        noindex
      />
      {/*  Left brand pane  */}
      <motion.div
        className="auth-left"
        variants={fadeInLeft}
        initial="hidden"
        animate="visible"
      >
        <div
          className="auth-left__bg"
          style={signupBackground ? { backgroundImage: `url(${signupBackground})` } : undefined}
        />
        <div className="auth-left__overlay" />
        <motion.div
          className="auth-left__content"
          variants={staggerContainer(0.12, 0.3)}
          initial="hidden"
          animate="visible"
        >
          <motion.div className="auth-left__logo" variants={staggerItem}>
            {logoUrl
              ? <img src={logoUrl} alt="Tripician" className="auth-left__logo-img" />
              : <><Plane size={20} /><span>Tripician</span></>
            }
          </motion.div>
          {/* Says what you are joining, not how many others joined. "Join thousands
              of explorers" and "150+ destinations covered" were both invented and
              are gone. */}
          <motion.h2 className="auth-left__title" variants={staggerItem}>
            Your travels,<br /><em>shared.</em>
          </motion.h2>
          <motion.p className="auth-left__sub" variants={staggerItem}>
            Read the trips other people actually took, then plan your own from one.
          </motion.p>
          <motion.ul className="auth-left__perks" variants={staggerContainer(0.08, 0)}>
            <motion.li variants={staggerItem}><Globe size={14} /> Real trips, published by the travellers who took them</motion.li>
            <motion.li variants={staggerItem}><Brain size={14} /> Ask the traveller who wrote it, and get a real answer</motion.li>
            <motion.li variants={staggerItem}><MapPin size={14} /> Plan day by day with your crew</motion.li>
            <motion.li variants={staggerItem}><Check size={14} /> Free to join, no credit card needed</motion.li>
          </motion.ul>
        </motion.div>
      </motion.div>

      {/*  Right form pane  */}
      <motion.div
        className="auth-right"
        variants={fadeInRight}
        initial="hidden"
        animate="visible"
      >
        {/* Back to the page that sent them here, not always the landing page. */}
        <button className="auth-back-btn" onClick={goBack}>
          <ArrowLeft size={15} />
          Back
        </button>
        <motion.div
          className="auth-card auth-card--signup"
          initial={{ opacity: 0, y: 30, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 300, damping: 28, delay: 0.15 }}
        >
          {askingForCode ? (
            <VerifyEmailStep
              email={formData.email.trim()}
              onVerified={signInAfterCode}
              onBack={() => setAskingForCode(false)}
              backLabel="Use a different email"
            />
          ) : (
          <>
          <motion.h1
            className="auth-card__heading"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25, duration: 0.4 }}
          >Create account</motion.h1>
          <motion.p
            className="auth-card__subheading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.35, duration: 0.4 }}
          >Free to join. Start from someone else&apos;s trip.</motion.p>

          {error && (
            <div className="auth-alert auth-alert--error" role="alert">
              {error}
              {emailTakenWith === 'google' && (
                <button type="button" className="auth-link-btn auth-alert__action" onClick={handleGoogleSignUp}>
                  Continue with Google
                </button>
              )}
              {emailTakenWith === 'password' && (
                <button type="button" className="auth-link-btn auth-alert__action" onClick={goToSignIn}>
                  Go to sign in
                </button>
              )}
            </div>
          )}
          {success && <div className="auth-alert auth-alert--success">{success}</div>}

          <motion.form
            className="auth-form"
            onSubmit={handleSubmit}
            variants={staggerContainer(0.07, 0.3)}
            initial="hidden"
            animate="visible"
          >
            <motion.div className="auth-field-row" variants={staggerItem}>
              <div className="auth-field">
                <label className="auth-field__label">First Name</label>
                <input
                  className="auth-field__input"
                  type="text"
                  placeholder="Alex"
                  value={formData.firstName}
                  onChange={handleInputChange('firstName')}
                  required
                />
              </div>
              <div className="auth-field">
                <label className="auth-field__label">Last Name</label>
                <input
                  className="auth-field__input"
                  type="text"
                  placeholder="Smith"
                  value={formData.lastName}
                  onChange={handleInputChange('lastName')}
                  required
                />
              </div>
            </motion.div>

            <motion.div className="auth-field" variants={staggerItem}>
              <label className="auth-field__label">Email Address</label>
              <input
                className="auth-field__input"
                type="email"
                placeholder="you@example.com"
                value={formData.email}
                onChange={handleInputChange('email')}
                required
                autoComplete="email"
              />
            </motion.div>

            <motion.div className="auth-field" variants={staggerItem}>
              <label className="auth-field__label">Password</label>
              <div className="auth-field__password-wrap">
                <input
                  className="auth-field__input"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Min. 8 characters"
                  value={formData.password}
                  onChange={handleInputChange('password')}
                  required
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="auth-field__eye"
                  onClick={handleClickShowPassword}
                  onMouseDown={handleMouseDownPassword}
                  onMouseUp={handleMouseUpPassword}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </motion.div>

            <motion.div className="auth-field" variants={staggerItem}>
              <label className="auth-field__label">Confirm Password</label>
              <div className="auth-field__password-wrap">
                <input
                  className="auth-field__input"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Re-enter password"
                  value={formData.confirmPassword}
                  onChange={handleInputChange('confirmPassword')}
                  required
                />
                <button
                  type="button"
                  className="auth-field__eye"
                  onClick={handleClickShowPassword}
                  onMouseDown={handleMouseDownPassword}
                  onMouseUp={handleMouseUpPassword}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </motion.div>

            {/* A trap for bots that fill every field: off-screen, out of the tab
                order and hidden from screen readers, so people leave it empty. */}
            <div className="auth-trap" aria-hidden="true">
              <label htmlFor="signup-website">Website</label>
              <input
                id="signup-website"
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={trap}
                onChange={(event) => setTrap(event.target.value)}
              />
            </div>

            <motion.button
              className="auth-btn auth-btn--primary"
              type="submit"
              disabled={loading}
              variants={staggerItem}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
            >
              {loading ? 'Creating Account…' : 'Create Account'}
            </motion.button>
          </motion.form>

          <motion.p
            className="auth-switch"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.8 }}
          >
            Already have an account?
            <a {...switchLink('/signin')} className="auth-switch__link">Sign in</a>
          </motion.p>

          <div className="auth-divider"><span>or sign up with</span></div>

          <motion.div
            className="auth-social"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.9, duration: 0.4 }}
          >
            <motion.button
              className="auth-social-btn auth-social-btn--google"
              type="button"
              onClick={handleGoogleSignUp}
              disabled={loading}
              whileHover={{ scale: 1.015 }}
              whileTap={{ scale: 0.975 }}
              aria-label="Sign up with Google"
            >
              <GoogleSVG />
              <span>Continue with Google</span>
            </motion.button>
          </motion.div>

          <p className="auth-legal">
            By signing up, you agree to the{' '}
            <a href="/terms-and-conditions" className="auth-legal__link">Terms of Service</a>{' '}and{' '}
            <a href="/privacy-policy" className="auth-legal__link">Privacy Policy</a>,
            including Cookie Use.
          </p>
          </>
          )}
        </motion.div>
      </motion.div>
    </div>
  );
};

export default Signup;