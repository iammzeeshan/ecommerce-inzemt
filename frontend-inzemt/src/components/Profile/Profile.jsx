import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { INDIA_LOCATIONS, INDIA_STATES } from "../../data/indiaLocations";
import MyOrders from "./MyOrders";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const INITIAL_COOLDOWN_TICK = Date.now();

function PasswordVisibilityToggle({ visible, onToggle, label }) {
    return (
        <button
            type="button"
            onClick={onToggle}
            aria-label={visible ? "Hide " + label : "Show " + label}
            title={visible ? "Hide " + label : "Show " + label}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-[#6b665f] hover:text-[#292929]"
        >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                {visible
                    ? <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>
                    : <><path d="M3 3 21 21" /><path d="M10.6 5.1A11.5 11.5 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3 3.7M6.2 6.2C3.5 8.1 2 12 2 12s3.6 7 10 7c1.2 0 2.3-.2 3.3-.6" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>}
            </svg>
        </button>
    );
}

function Profile() {
    const { session, saveSession, signOut } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const returnTo = location.state?.returnTo || "";
    const [mode, setMode] = useState(location.state?.authMode === "register" ? "register" : "login");
    const [isEditingProfile, setIsEditingProfile] = useState(false);
    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [email, setEmail] = useState("");
    const [verifyEmail, setVerifyEmail] = useState(session?.user?.email || "");
    const [password, setPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [otp, setOtp] = useState("");
    const [passwordResetOtp, setPasswordResetOtp] = useState("");
    const [passwordResetToken, setPasswordResetToken] = useState("");
    const [resetNewPassword, setResetNewPassword] = useState("");
    const [resetConfirmPassword, setResetConfirmPassword] = useState("");
    const [showLoginPassword, setShowLoginPassword] = useState(false);
    const [showResetNewPassword, setShowResetNewPassword] = useState(false);
    const [showResetConfirmPassword, setShowResetConfirmPassword] = useState(false);
    const [phoneChangeOtp, setPhoneChangeOtp] = useState("");
    const [phoneChangeOtpPending, setPhoneChangeOtpPending] = useState(false);
    const [setupToken, setSetupToken] = useState("");
    const [registrationToken, setRegistrationToken] = useState("");
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [profileName, setProfileName] = useState(session?.user?.name || "");
    const [profilePhone, setProfilePhone] = useState((session?.user?.phone || "").replace(/^\+91/, ""));
    const [profileAddress, setProfileAddress] = useState(() => ({
        apartment: session?.user?.address?.apartment || "",
        street: session?.user?.address?.street || "",
        landmark: session?.user?.address?.landmark || "",
        city: session?.user?.address?.city || "",
        state: session?.user?.address?.state || "",
        postalCode: session?.user?.address?.postalCode || "",
    }));
    const [profileImageUrl, setProfileImageUrl] = useState("");
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [otpPopup, setOtpPopup] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isOtpRequestPending, setIsOtpRequestPending] = useState(false);
    const [cooldownTick, setCooldownTick] = useState(INITIAL_COOLDOWN_TICK);

    const cooldownKey = (address, purpose = "account") => {
        const key = "inzemt-otp-resend:" + address.trim().toLowerCase();
        return purpose === "password-reset" ? key + ":password-reset" : key;
    };
    const resendPurpose = mode === "verifyPasswordReset" ? "password-reset" : "account";
    const remainingResendSeconds = Math.max(0, Math.ceil((
        Number(sessionStorage.getItem(cooldownKey(verifyEmail, resendPurpose)) || 0) - cooldownTick
    ) / 1000));
    const cityOptions = INDIA_LOCATIONS[profileAddress.state] || [];

    function startResendCountdown(address, seconds = 15 * 60, purpose = "account") {
        const availableAt = Date.now() + Math.max(0, Number(seconds) || 0) * 1000;
        sessionStorage.setItem(cooldownKey(address, purpose), String(availableAt));
        setCooldownTick(Date.now());
    }

    useEffect(() => {
        const timer = window.setInterval(() => setCooldownTick(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, []);

    function clearMessages() {
        setError("");
        setNotice("");
        setOtpPopup("");
    }

    function promptCreateAccount(address, message = 'No account exists for this email. Please create an account first.') {
        const nextEmail = String(address || verifyEmail || email).trim();
        setEmail(nextEmail);
        setVerifyEmail(nextEmail);
        setOtp("");
        setRegistrationToken("");
        setMode("register");
        setError("");
        setOtpPopup("");
        setNotice(message);
    }

    function promptSignIn(address, message = 'This email already has an account. Please sign in.') {
        setEmail(String(address || email).trim());
        setPassword("");
        setMode("login");
        setError("");
        setOtpPopup("");
        setNotice(message);
    }

    async function postAuth(path, body) {
        const response = await fetch(API_BASE_URL + "/api/auth/" + path, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });
        const data = await response.json().catch(() => ({}));
        return { response, data };
    }

    function storeSession(data) {
        if (!data.token || !data._id) {
            throw new Error("The server returned an incomplete sign-in response.");
        }
        const nextSession = {
            token: data.token,
            user: {
                _id: data._id,
                name: data.name,
                email: data.email,
                role: data.role,
                phone: data.phone || "",
                profileImageUrl: data.profileImageUrl || "",
                profileComplete: Boolean(data.profileComplete),
                address: data.address || {},
            },
        };
        saveSession(nextSession);
        setVerifyEmail(data.email || "");
        setProfileName(data.name || "");
        setProfilePhone(data.phone ? data.phone.replace(/^\+91/, "") : "");
        setProfileAddress({
            apartment: data.address?.apartment || "",
            street: data.address?.street || "",
            landmark: data.address?.landmark || "",
            city: data.address?.city || "",
            state: data.address?.state || "",
            postalCode: data.address?.postalCode || "",
        });
        setProfileImageUrl(data.profileImageUrl || "");
        setIsEditingProfile(false);
        setPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setFirstName("");
        setLastName("");
        setShowNewPassword(false);
        setShowConfirmPassword(false);
        setOtp("");
        setPhoneChangeOtp("");
        setPhoneChangeOtpPending(false);
        setSetupToken("");
        setRegistrationToken("");
    }

    async function handleLogin(event) {
        event.preventDefault();
        clearMessages();
        setIsSubmitting(true);
        try {
            const { response, data } = await postAuth("login", { email: email.trim(), password });
            if (!response.ok) {
                if (data.code === "ACCOUNT_NOT_FOUND") {
                    promptCreateAccount(data.email || email, data.message);
                    return;
                }
                if (data.code === "EMAIL_NOT_VERIFIED") {
                    setVerifyEmail(data.email || email.trim());
                    setMode("verify");
                    setError(data.message || "Verify your email before signing in.");
                    return;
                }
                if (data.code === "PROFILE_SETUP_REQUIRED") {
                    setVerifyEmail(data.email || email.trim());
                    setMode("verify");
                    setError("Your account needs email verification. Request a code to continue.");
                    return;
                }
                throw new Error(data.message || "We couldn't sign you in. Please try again.");
            }
            storeSession(data);
            if (data.role === "admin") navigate("/admin", { replace: true });
            else if (returnTo) navigate(returnTo, { replace: true });
        } catch (requestError) {
            setError(requestError.message || "The server could not be reached. Please try again.");
        } finally {
            setIsSubmitting(false);
        }
    }

    async function handleRegister(event) {
        event.preventDefault();
        clearMessages();
        const nextEmail = email.trim();
        setVerifyEmail(nextEmail);
        setOtp("");
        setMode("verify");
        setNotice("Enter the 6-digit code for this email once it arrives.");
        setIsOtpRequestPending(true);
        try {
            const { response, data } = await postAuth("register", { email: nextEmail });
            if (!response.ok) {
                if (data.code === "USER_ALREADY_EXISTS") {
                    promptSignIn(nextEmail, data.message);
                    return;
                }
                throw new Error(data.message || "We couldn't create your account. Please try again.");
            }
            const registeredEmail = data.email || nextEmail;
            setVerifyEmail(registeredEmail);
            startResendCountdown(registeredEmail, data.retryAfterSeconds);
            setNotice(data.message || "A verification code was sent to your email.");
        } catch (requestError) {
            setNotice("");
            setError(requestError.message || "The server could not be reached. Please try again.");
        } finally {
            setIsOtpRequestPending(false);
        }
    }

    async function handleRequestLoginOtp() {
        clearMessages();
        const nextEmail = email.trim();
        setVerifyEmail(nextEmail);
        setOtp("");
        setMode("verify");
        setNotice("Enter the 6-digit code for this email once it arrives.");
        setIsOtpRequestPending(true);
        try {
            const { response, data } = await postAuth("request-login-otp", { email: nextEmail });
            if (!response.ok) {
                if (data.code === "ACCOUNT_NOT_FOUND") {
                    promptCreateAccount(data.email || nextEmail, data.message);
                    return;
                }
                throw new Error(data.message || "We couldn't send a sign-in code.");
            }
            if (data.code === "OTP_SENT") startResendCountdown(nextEmail, data.retryAfterSeconds);
            setNotice(data.message || "If an account exists for this email, a code has been sent.");
        } catch (requestError) {
            setNotice("");
            setError(requestError.message || "The server could not be reached. Please try again.");
        } finally {
            setIsOtpRequestPending(false);
        }
    }

    async function handleVerifyOtp(event) {
        event.preventDefault();
        clearMessages();
        setIsSubmitting(true);
        try {
            const { response, data } = await postAuth("verify-otp", {
                email: verifyEmail.trim(),
                otp: otp.trim(),
            });
            if (!response.ok) {
                if (data.code === "ACCOUNT_NOT_FOUND") {
                    promptCreateAccount(data.email || verifyEmail, data.message);
                    return;
                }
                const message = data.message || "The verification code could not be accepted.";
                if (data.code && data.code.startsWith("OTP_")) {
                    setOtpPopup(message);
                }
                throw new Error(message);
            }

            if (data.nextStep === "create_account") {
                setRegistrationToken(data.registrationToken || "");
                setVerifyEmail(data.email || verifyEmail);
                setOtp("");
                setMode("finishSignup");
                setNotice(data.message || "Email verified. Add your name and create a password.");
                return;
            }
            storeSession(data);
            if (data.role === "admin") navigate("/admin", { replace: true });
            else if (returnTo) navigate(returnTo, { replace: true });
        } catch (requestError) {
            setError(requestError.message || "The server could not be reached. Please try again.");
        } finally {
            setIsSubmitting(false);
        }
    }

    async function handleResendOtp() {
        if (isOtpRequestPending) return;
        clearMessages();
        setIsOtpRequestPending(true);
        try {
            const { response, data } = await postAuth("resend-otp", { email: verifyEmail.trim() });
            if (!response.ok) {
                if (data.code === "ACCOUNT_NOT_FOUND") {
                    promptCreateAccount(data.email || verifyEmail, data.message);
                    return;
                }
                if (data.retryAfterSeconds) startResendCountdown(verifyEmail, data.retryAfterSeconds);
                throw new Error(data.message || "We couldn't send another verification code.");
            }
            startResendCountdown(verifyEmail, data.retryAfterSeconds);
            setNotice(data.message || "If an account exists for this email, a new code has been sent.");
        } catch (requestError) {
            setError(requestError.message || "The server could not be reached. Please try again.");
        } finally {
            setIsOtpRequestPending(false);
        }
    }

    async function handleRequestPasswordResetOtp(event) {
        event.preventDefault();
        clearMessages();
        const nextEmail = email.trim();
        setEmail(nextEmail);
        setVerifyEmail(nextEmail);
        setPasswordResetOtp("");
        setPasswordResetToken("");
        setMode("verifyPasswordReset");
        setNotice("Enter the 6-digit code for this email once it arrives.");
        setIsOtpRequestPending(true);
        try {
            const { response, data } = await postAuth("forgot-password/request-otp", { email: nextEmail });
            if (!response.ok) {
                if (data.code === "ACCOUNT_NOT_FOUND") setMode("forgotPassword");
                if (data.retryAfterSeconds) {
                    startResendCountdown(nextEmail, data.retryAfterSeconds, "password-reset");
                }
                throw new Error(data.message || "We couldn't request a password reset code.");
            }
            startResendCountdown(nextEmail, data.retryAfterSeconds, "password-reset");
            setNotice(data.message || "A password reset code was sent to your registered email address.");
        } catch (requestError) {
            setNotice("");
            setError(requestError.message || "The server could not be reached. Please try again.");
        } finally {
            setIsOtpRequestPending(false);
        }
    }

    async function handleResendPasswordResetOtp() {
        if (isOtpRequestPending) return;
        clearMessages();
        setIsOtpRequestPending(true);
        try {
            const { response, data } = await postAuth("forgot-password/request-otp", { email: verifyEmail.trim() });
            if (!response.ok) {
                if (data.retryAfterSeconds) {
                    startResendCountdown(verifyEmail, data.retryAfterSeconds, "password-reset");
                }
                throw new Error(data.message || "We couldn't send another password reset code.");
            }
            startResendCountdown(verifyEmail, data.retryAfterSeconds, "password-reset");
            setNotice(data.message || "A new password reset code was sent to your registered email address.");
        } catch (requestError) {
            setError(requestError.message || "The server could not be reached. Please try again.");
        } finally {
            setIsOtpRequestPending(false);
        }
    }

    async function handleVerifyPasswordResetOtp(event) {
        event.preventDefault();
        clearMessages();
        setIsSubmitting(true);
        try {
            const { response, data } = await postAuth("forgot-password/verify-otp", {
                email: verifyEmail.trim(),
                otp: passwordResetOtp.trim(),
            });
            if (!response.ok) {
                throw new Error(data.message || "The password reset code could not be accepted.");
            }
            if (!data.resetToken) throw new Error("The server did not start a password reset session.");
            setPasswordResetToken(data.resetToken);
            setPasswordResetOtp("");
            setMode("resetPassword");
            setNotice(data.message || "Email verified. Create a new password.");
        } catch (requestError) {
            setError(requestError.message || "The server could not be reached. Please try again.");
        } finally {
            setIsSubmitting(false);
        }
    }

    async function handleResetPassword(event) {
        event.preventDefault();
        clearMessages();
        if (resetNewPassword !== resetConfirmPassword) {
            setError("The passwords do not match. Enter the same password in both boxes.");
            return;
        }
        setIsSubmitting(true);
        try {
            const { response, data } = await postAuth("forgot-password/reset", {
                resetToken: passwordResetToken,
                password: resetNewPassword,
                confirmPassword: resetConfirmPassword,
            });
            if (!response.ok) {
                throw new Error(data.message || "We couldn't save your new password.");
            }
            setPassword("");
            setResetNewPassword("");
            setResetConfirmPassword("");
            setPasswordResetToken("");
            setPasswordResetOtp("");
            setShowResetNewPassword(false);
            setShowResetConfirmPassword(false);
            setMode("login");
            setNotice(data.message || "Your password has been reset. Sign in with your new password.");
        } catch (requestError) {
            setError(requestError.message || "The server could not be reached. Please try again.");
        } finally {
            setIsSubmitting(false);
        }
    }

    async function handleCreateAccount(event) {
        event.preventDefault();
        clearMessages();
        if (newPassword !== confirmPassword) {
            setError("The passwords do not match. Enter the same password in both boxes.");
            return;
        }

        setIsSubmitting(true);
        try {
            const response = await fetch(API_BASE_URL + "/api/auth/complete-registration", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer " + registrationToken,
                },
                body: JSON.stringify({
                    name: [firstName.trim(), lastName.trim()].filter(Boolean).join(" "),
                    password: newPassword,
                    confirmPassword,
                }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                if (data.code === "USER_ALREADY_EXISTS") {
                    promptSignIn(data.email || verifyEmail, data.message);
                    return;
                }
                throw new Error(data.message || "We couldn't finish creating your account.");
            }
            storeSession(data);
            navigate(data.role === "admin" ? "/admin" : (returnTo || "/"), { replace: true, state: { welcome: true } });
        } catch (requestError) {
            setError(requestError.message || "The server could not be reached. Please try again.");
        } finally {
            setIsSubmitting(false);
        }
    }

    async function handleProfileImage(event) {
        const file = event.target.files?.[0];
        if (!file) return;
        clearMessages();
        if (file.size > 2 * 1024 * 1024) {
            setError("Profile image must be 2 MB or smaller.");
            event.target.value = "";
            return;
        }
        if (!['image/jpeg', 'image/png'].includes(file.type)) {
            setError("Choose a JPG or PNG profile image.");
            event.target.value = "";
            return;
        }
        setIsSubmitting(true);
        try {
            const formData = new FormData();
            formData.append("image", file);
            const response = await fetch(API_BASE_URL + "/api/auth/profile/image", {
                method: "POST",
                headers: { Authorization: "Bearer " + (setupToken || session?.token) },
                body: formData,
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.message || "We couldn't upload that profile image.");
            }
            const savedImageUrl = data.profileImageUrl || data.secure_url || "";
            setProfileImageUrl(savedImageUrl);
            if (session) {
                saveSession({
                    ...session,
                    user: { ...session.user, profileImageUrl: savedImageUrl },
                });
            }
            setNotice("Profile image uploaded and saved to your account.");
        } catch (requestError) {
            setError(requestError.message || "The server could not be reached. Please try again.");
        } finally {
            setIsSubmitting(false);
            event.target.value = "";
        }
    }

    async function handleSaveProfile(event) {
        event.preventDefault();
        clearMessages();
        if (!/^[6-9]\d{9}$/.test(profilePhone)) {
            setError("Enter a valid 10-digit Indian mobile number.");
            return;
        }
        if (profileAddress.state && !INDIA_LOCATIONS[profileAddress.state]) {
            setError("Choose an Indian state or union territory from the suggestions.");
            return;
        }
        if (profileAddress.city.trim() && !INDIA_LOCATIONS[profileAddress.state]) {
            setError("Choose the city’s state before entering the city.");
            return;
        }
        setIsSubmitting(true);
        try {
            const savedPhone = String(session?.user?.phone || "").replace(/^\+91/, "").replace(/\D/g, "");
            if (profilePhone !== savedPhone) {
                const otpResponse = await fetch(API_BASE_URL + "/api/auth/profile/phone/change/request", {
                    method: "POST",
                    signal: AbortSignal.timeout(15000),
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: "Bearer " + (setupToken || session?.token),
                    },
                    body: JSON.stringify({ phone: profilePhone }),
                });
                const otpData = await otpResponse.json().catch(() => ({}));
                if (!otpResponse.ok) {
                    throw new Error(otpData.message || "We couldn't send the email verification code.");
                }
                if (otpData.code === "EMAIL_OTP_SENT") {
                    setPhoneChangeOtpPending(true);
                    setPhoneChangeOtp("");
                    setNotice(otpData.message || "A verification code was sent to your verified email. Enter it below to save this number.");
                    return;
                }
                if (otpData.code !== "PHONE_UNCHANGED") {
                    throw new Error(otpData.message || "We couldn't verify this phone number change.");
                }
            }

            const response = await fetch(API_BASE_URL + "/api/auth/profile", {
                method: "PUT",
                signal: AbortSignal.timeout(15000),
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer " + (setupToken || session?.token),
                },
                body: JSON.stringify({
                    name: profileName.trim(),
                    profileImageUrl,
                    address: profileAddress,
                }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.message || "We couldn't save your profile.");
            }
            storeSession(data);
            if (data.profileComplete) {
                setNotice("Your profile has been saved.");
                if (returnTo) navigate(returnTo, { replace: true });
            } else {
                setNotice("Your details are saved. Add your delivery address before checkout.");
            }
        } catch (requestError) {
            setError(requestError.name === "TimeoutError"
                ? "Saving took too long. Check that the backend is running, then try again."
                : requestError.message || "The server could not be reached. Please try again.");
        } finally {
            setIsSubmitting(false);
        }
    }

    async function handleVerifyPhoneChangeOtp() {
        clearMessages();
        if (!/^\d{6}$/.test(phoneChangeOtp)) {
            setError("Enter the 6-digit code sent to your verified email.");
            return;
        }
        let phoneWasSaved = false;
        setIsSubmitting(true);
        try {
            const response = await fetch(API_BASE_URL + "/api/auth/profile/phone/change/verify", {
                method: "POST",
                signal: AbortSignal.timeout(15000),
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer " + (setupToken || session?.token),
                },
                body: JSON.stringify({ otp: phoneChangeOtp }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                if (["OTP_EXPIRED", "OTP_TOO_MANY_ATTEMPTS", "OTP_NOT_AVAILABLE", "PHONE_CHANGE_LOCKED_BY_SHIPPED_ORDER", "PHONE_ALREADY_IN_USE"].includes(data.code)) {
                    setPhoneChangeOtpPending(false);
                    setPhoneChangeOtp("");
                }
                throw new Error(data.message || "We couldn't verify that email code.");
            }

            const nextPhone = String(data.phone || "").replace(/^\+91/, "");
            const verifiedSession = {
                ...session,
                token: data.token || session?.token,
                user: {
                    ...session?.user,
                    _id: data._id || session?.user?._id,
                    name: data.name || session?.user?.name,
                    email: data.email || session?.user?.email,
                    role: data.role || session?.user?.role,
                    phone: nextPhone,
                    profileImageUrl: data.profileImageUrl || session?.user?.profileImageUrl || "",
                    profileComplete: Boolean(data.profileComplete),
                    address: data.address || session?.user?.address || {},
                },
            };
            saveSession(verifiedSession);
            phoneWasSaved = true;
            setProfilePhone(nextPhone);
            setPhoneChangeOtp("");
            setPhoneChangeOtpPending(false);

            const profileResponse = await fetch(API_BASE_URL + "/api/auth/profile", {
                method: "PUT",
                signal: AbortSignal.timeout(15000),
                headers: {
                    "Content-Type": "application/json",
                    Authorization: "Bearer " + verifiedSession.token,
                },
                body: JSON.stringify({
                    name: profileName.trim(),
                    profileImageUrl,
                    address: profileAddress,
                }),
            });
            const profileData = await profileResponse.json().catch(() => ({}));
            if (!profileResponse.ok) {
                throw new Error(profileData.message || "The number is saved, but we couldn't save the rest of your profile.");
            }
            storeSession(profileData);
            if (profileData.profileComplete && returnTo) {
                navigate(returnTo, { replace: true });
                return;
            }
            setNotice(profileData.profileComplete
                ? "Email code verified. Your new mobile number and profile details are saved."
                : "Email code verified. Your new mobile number and profile details are saved. Add your delivery address before checkout.");
        } catch (requestError) {
            const failureMessage = requestError.name === "TimeoutError"
                ? "Verification took too long. Check that the backend is running, then try again."
                : requestError.message || "The server could not be reached. Please try again.";
            setError(phoneWasSaved
                ? `Your new number is saved. ${failureMessage} Press Save profile to retry saving the other details.`
                : failureMessage);
        } finally {
            setIsSubmitting(false);
        }
    }

    async function handleCancelPhoneChange() {
        clearMessages();
        setIsSubmitting(true);
        try {
            const response = await fetch(API_BASE_URL + "/api/auth/profile/phone/change/cancel", {
                method: "POST",
                signal: AbortSignal.timeout(15000),
                headers: { Authorization: "Bearer " + (setupToken || session?.token) },
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.message || "We couldn't cancel the phone change.");
            setPhoneChangeOtpPending(false);
            setPhoneChangeOtp("");
            const waitMessage = data.retryAfterSeconds > 0
                ? ` You can request another code in ${data.retryAfterSeconds} seconds.`
                : " You can request a new code now.";
            setNotice((data.message || "The pending number change was cancelled.") + waitMessage);
        } catch (requestError) {
            setError(requestError.message || "The server could not be reached. Please try again.");
        } finally {
            setIsSubmitting(false);
        }
    }

    function handleSignOut() {
        signOut();
        setEmail("");
        setVerifyEmail("");
        setPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setFirstName("");
        setLastName("");
        setShowNewPassword(false);
        setShowConfirmPassword(false);
        setOtp("");
        setPhoneChangeOtp("");
        setPhoneChangeOtpPending(false);
        setSetupToken("");
        setRegistrationToken("");
        setProfileName("");
        setProfilePhone("");
        setProfileAddress({ apartment: "", street: "", landmark: "", city: "", state: "", postalCode: "" });
        setProfileImageUrl("");
        setIsEditingProfile(false);
        setMode("login");
        clearMessages();
    }

    function changeMode(nextMode) {
        clearMessages();
        setMode(nextMode);
    }

    function updateProfileAddress(event) {
        const { name: fieldName, value } = event.target;
        setProfileAddress((current) => fieldName === "state"
            ? { ...current, state: value, city: "" }
            : { ...current, [fieldName]: value });
    }

    function updateProfilePhone(value) {
        const nextPhone = value.replace(/\D/g, "").slice(0, 10);
        if (nextPhone !== profilePhone) clearMessages();
        setProfilePhone(nextPhone);
    }

    const inputClass = "mt-2 w-full min-w-0 rounded-lg border border-[#d8d1c8] px-4 py-3 text-base outline-none transition focus:border-[#FB9F36] focus:ring-2 focus:ring-[#FB9F36]/15";
    const primaryButtonClass = "min-h-12 w-full rounded-lg bg-[#FB9F36] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#e88922] disabled:cursor-wait disabled:opacity-60";
    const secondaryButtonClass = "min-h-12 w-full rounded-lg border border-[#d8d1c8] px-5 py-3 text-sm font-semibold text-[#34312d] transition hover:border-[#FB9F36] disabled:cursor-wait disabled:opacity-60";
    const countdownLabel = `${String(Math.floor(remainingResendSeconds / 60)).padStart(2, "0")}:${String(remainingResendSeconds % 60).padStart(2, "0")}`;
    const isProfileSetup = Boolean(session || mode === "setup");

    return (
        <main className="relative min-h-screen bg-white px-0 py-0 sm:bg-[#faf8f4] sm:px-6 sm:py-10 md:px-10 md:py-14">
            <section className={`mx-auto min-h-screen w-full rounded-none bg-white p-5 shadow-none sm:min-h-0 sm:rounded-2xl sm:p-8 sm:shadow-[0_18px_55px_rgba(41,41,41,0.08)] md:p-10 ${isProfileSetup ? "sm:max-w-4xl lg:max-w-6xl" : "sm:max-w-xl"}`}>
                <div className="mb-2 flex items-center justify-between gap-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#a56a25]">INZEMT account</p>
                    {session && <button type="button" onClick={handleSignOut} className="min-h-10 rounded-full border border-[#d8d1c8] px-4 text-xs font-semibold text-[#34312d] transition hover:border-[#FB9F36] hover:text-[#e88922]">Log out</button>}
                </div>
                {!session && ["login", "register"].includes(mode) && (
                    <div className="mb-6 grid grid-cols-2 rounded-xl bg-[#f6f4f0] p-1" role="tablist" aria-label="Account access">
                        <button type="button" role="tab" aria-selected={mode === "login"} onClick={() => changeMode("login")} className={mode === "login" ? "min-h-11 rounded-lg bg-white px-3 text-sm font-semibold text-[#292929] shadow-sm" : "min-h-11 rounded-lg px-3 text-sm font-medium text-[#6b665f]"}>Sign in</button>
                        <button type="button" role="tab" aria-selected={mode === "register"} onClick={() => changeMode("register")} className={mode === "register" ? "min-h-11 rounded-lg bg-white px-3 text-sm font-semibold text-[#292929] shadow-sm" : "min-h-11 rounded-lg px-3 text-sm font-medium text-[#6b665f]"}>Create account</button>
                    </div>
                )}
                {!session && ["forgotPassword", "verifyPasswordReset", "resetPassword"].includes(mode) && (
                    <ol className="mb-7 grid grid-cols-3 gap-2 text-center text-[11px] font-medium sm:text-xs" aria-label="Password reset steps">
                        {["Email", "Verify", "New password"].map((step, index) => {
                            const activeIndex = mode === "forgotPassword" ? 0 : mode === "verifyPasswordReset" ? 1 : 2;
                            return <li key={step} className={index <= activeIndex ? "rounded-full bg-[#fff1df] px-2 py-2 text-[#b86d18]" : "rounded-full bg-[#f4f2ef] px-2 py-2 text-[#817a72]"}>{index + 1}. {step}</li>;
                        })}
                    </ol>
                )}
                {!session && ["register", "verify", "finishSignup"].includes(mode) && (
                    <ol className="mb-7 grid grid-cols-3 gap-2 text-center text-[11px] font-medium sm:text-xs" aria-label="Account creation steps">
                        {["Email", "Verify", "Account"].map((step, index) => {
                            const activeIndex = mode === "register" ? 0 : mode === "verify" ? 1 : 2;
                            return <li key={step} className={index <= activeIndex ? "rounded-full bg-[#fff1df] px-2 py-2 text-[#b86d18]" : "rounded-full bg-[#f4f2ef] px-2 py-2 text-[#817a72]"}>{index + 1}. {step}</li>;
                        })}
                    </ol>
                )}
                {session?.user?.profileComplete && !isEditingProfile ? (
                    <>
                        {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
                        {notice && <p role="status" className="mb-4 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</p>}
                        <h1 className="mb-3 text-3xl font-semibold text-[#34312d]">Welcome back, {session.user.name}</h1>
                        <div className="mb-6 flex min-w-0 items-center gap-4">
                            {session.user.profileImageUrl ? (
                                <img src={session.user.profileImageUrl} alt="" className="h-16 w-16 rounded-full object-cover" />
                            ) : (
                                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#efe7dc] text-xl font-semibold text-[#89571e]">
                                    {(session.user.name || "I").slice(0, 1).toUpperCase()}
                                </div>
                            )}
                            <div className="text-sm leading-6 text-[#6b665f]">
                                <p>{session.user.email}</p>
                                <p>{session.user.phone || "Phone number not added"}</p>
                            </div>
                        </div>
                        <div className="mb-7 rounded-xl bg-[#f8f6f2] p-4 text-sm leading-6 text-[#6b665f]">
                            <p className="font-semibold text-[#34312d]">Saved address</p>
                            <p>{[session.user.address?.apartment, session.user.address?.street, session.user.address?.landmark, session.user.address?.city, session.user.address?.state, session.user.address?.postalCode].filter(Boolean).join(", ")}</p>
                        </div>
                        <div className="mb-5 grid gap-3 sm:grid-cols-2">
                            <button type="button" onClick={() => {
                                setProfileName(session.user.name || "");
                                setProfilePhone((session.user.phone || "").replace(/^\+91/, ""));
                                setProfileImageUrl(session.user.profileImageUrl || "");
                                setProfileAddress({
                                    apartment: session.user.address?.apartment || "",
                                    street: session.user.address?.street || "",
                                    landmark: session.user.address?.landmark || "",
                                    city: session.user.address?.city || "",
                                    state: session.user.address?.state || "",
                                    postalCode: session.user.address?.postalCode || "",
                                });
                                setIsEditingProfile(true);
                            }} className="min-h-12 w-full rounded-lg bg-[#FB9F36] px-5 py-3 text-sm font-semibold text-white hover:bg-[#e88922]">Edit profile</button>
                            {session.user.role === "admin" && (
                                <button type="button" onClick={() => navigate("/admin")} className="min-h-12 w-full rounded-lg bg-[#292929] px-4 text-sm font-semibold text-white hover:bg-[#e98b22]">Open admin dashboard</button>
                            )}
                        </div>
                        <MyOrders key={session.user._id} token={session.token} />
                    </>
                ) : session || mode === "setup" ? (
                    <>
                        <h1 className="mb-3 text-3xl font-semibold text-[#34312d]">{isEditingProfile ? "Edit your profile" : "Set up your profile"}</h1>
                        <p className="mb-8 text-sm leading-6 text-[#6b665f]">Save your mobile number and delivery address here. Changing your number requires a code sent to your verified email. No SMS code is used.</p>
                        <form onSubmit={handleSaveProfile} className="grid gap-x-8 gap-y-5 md:grid-cols-2">
                            <div className="flex items-center gap-4 md:col-span-2">
                                {profileImageUrl ? (
                                    <img src={profileImageUrl} alt="Profile preview" className="h-20 w-20 rounded-full object-cover" />
                                ) : (
                                    <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#efe7dc] text-2xl font-semibold text-[#89571e]">
                                        {(profileName || "I").slice(0, 1).toUpperCase()}
                                    </div>
                                )}
                                <label className="cursor-pointer rounded-lg border border-[#d8d1c8] px-4 py-2 text-sm font-semibold text-[#34312d] transition hover:border-[#a56a25]">
                                    {isSubmitting ? "Uploading…" : "Choose profile image"}
                                    <input
                                        type="file"
                                        accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                                        onChange={handleProfileImage}
                                        disabled={isSubmitting}
                                        className="sr-only"
                                    />
                                </label>
                            </div>
                            <p className="-mt-3 text-xs text-[#817a72] md:col-span-2">Optional. JPG or PNG only, up to 2 MB.</p>
                            <label className="block text-sm font-medium text-[#34312d]">
                                Name
                                <input
                                    type="text"
                                    value={profileName}
                                    onChange={(event) => setProfileName(event.target.value)}
                                    autoComplete="name"
                                    required
                                    maxLength={100}
                                    className={inputClass}
                                />
                            </label>
                            <label className="block text-sm font-medium text-[#34312d]">
                                Verified email address
                                <input type="email" value={verifyEmail} readOnly className={inputClass + " bg-[#f5f2ed] text-[#6b665f]"} />
                            </label>
                            <label className="block text-sm font-medium text-[#34312d]">
                                Phone number <span className="text-red-600">*</span>
                                <span className="mt-2 flex min-h-12 overflow-hidden rounded-lg border border-[#d8d1c8] transition focus-within:border-[#FB9F36] focus-within:ring-2 focus-within:ring-[#FB9F36]/15">
                                    <span className="flex items-center border-r border-[#d8d1c8] bg-[#f6f4f0] px-4 text-base font-semibold text-[#34312d]">+91</span>
                                    <input
                                        type="tel"
                                        value={profilePhone}
                                        onChange={(event) => updateProfilePhone(event.target.value)}
                                        autoComplete="tel-national"
                                        inputMode="numeric"
                                        pattern="[6-9][0-9]{9}"
                                        minLength={10}
                                        maxLength={10}
                                        required
                                        disabled={phoneChangeOtpPending || isSubmitting}
                                        placeholder="98765 43210"
                                        aria-label="Phone number with India country code"
                                        className="min-w-0 flex-1 px-4 py-3 text-base outline-none"
                                    />
                                </span>
                                <span className="mt-1 block text-xs font-normal text-[#817a72]">We check that another account does not already use this number. A code sent to your verified email is required before a number change is saved.</span>
                            </label>
                            {phoneChangeOtpPending && (
                                <section className="rounded-xl border border-[#f0d9b9] bg-[#fffaf3] p-4 md:col-span-2" aria-label="Verify mobile number change">
                                    <h2 className="text-base font-semibold text-[#34312d]">Verify this number change</h2>
                                    <p className="mt-1 text-sm leading-6 text-[#6b665f]">Enter the 6-digit code sent to your verified email address. The number is not saved until the code is correct.</p>
                                    <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
                                        <input
                                            type="text"
                                            value={phoneChangeOtp}
                                            onChange={(event) => setPhoneChangeOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                                            inputMode="numeric"
                                            autoComplete="one-time-code"
                                            pattern="[0-9]{6}"
                                            maxLength={6}
                                            aria-label="Email verification code for mobile number change"
                                            placeholder="6-digit email code"
                                            className={inputClass + " mt-0"}
                                        />
                                        <button type="button" onClick={handleVerifyPhoneChangeOtp} disabled={isSubmitting || phoneChangeOtp.length !== 6} className="min-h-12 rounded-lg bg-[#292929] px-5 text-sm font-semibold text-white hover:bg-[#e88922] disabled:cursor-wait disabled:opacity-60">
                                            {isSubmitting ? "Checking…" : "Verify and save number"}
                                        </button>
                                        <button type="button" onClick={handleCancelPhoneChange} disabled={isSubmitting} className="min-h-12 rounded-lg border border-[#d8d1c8] px-5 text-sm font-semibold text-[#34312d] hover:border-[#FB9F36] disabled:cursor-wait disabled:opacity-60">
                                            Cancel
                                        </button>
                                    </div>
                                </section>
                            )}
                            <div className="border-t border-gray-100 pt-5 md:col-span-2">
                                <h2 className="text-base font-semibold text-[#34312d]">Delivery address</h2>
                                <p className="mt-1 text-xs leading-5 text-[#817a72]">Required before checkout. Your address stays on your account.</p>
                            </div>
                            <label className="block text-sm font-medium text-[#34312d]">
                                Flat, house number, building <span className="text-red-600">*</span>
                                <input type="text" name="apartment" value={profileAddress.apartment} onChange={updateProfileAddress} autoComplete="address-line1" maxLength={160} placeholder="Flat 4B, Green Apartments" className={inputClass} />
                            </label>
                            <label className="block text-sm font-medium text-[#34312d]">
                                Street address <span className="text-red-600">*</span>
                                <input type="text" name="street" value={profileAddress.street} onChange={updateProfileAddress} autoComplete="address-line2" maxLength={200} placeholder="Street, area or locality" className={inputClass} />
                            </label>
                            <label className="block text-sm font-medium text-[#34312d]">
                                Landmark <span className="text-xs font-normal text-[#817a72]">(optional)</span>
                                <input type="text" name="landmark" value={profileAddress.landmark} onChange={updateProfileAddress} maxLength={160} placeholder="Near a known place" className={inputClass} />
                            </label>
                            <div className="grid gap-4 md:col-span-2 md:grid-cols-2">
                                <label className="block text-sm font-medium text-[#34312d]">
                                    City <span className="text-red-600">*</span>
                                    <input type="text" name="city" value={profileAddress.city} onChange={updateProfileAddress} list="profile-city-options" autoComplete="address-level2" maxLength={100} disabled={!cityOptions.length} placeholder={cityOptions.length ? "Type or choose your city" : "Choose a state first"} className={inputClass + (!cityOptions.length ? " cursor-not-allowed bg-[#f5f2ed]" : "")} />
                                    <datalist id="profile-city-options">
                                        {cityOptions.map((city) => <option key={city} value={city} />)}
                                    </datalist>
                                </label>
                                <label className="block text-sm font-medium text-[#34312d]">
                                    State <span className="text-red-600">*</span>
                                    <input type="text" name="state" value={profileAddress.state} onChange={updateProfileAddress} list="profile-state-options" autoComplete="address-level1" maxLength={100} placeholder="Type to search Indian states/UTs" className={inputClass} />
                                    <datalist id="profile-state-options">
                                        {INDIA_STATES.map((state) => <option key={state} value={state} />)}
                                    </datalist>
                                </label>
                            </div>
                            <label className="block text-sm font-medium text-[#34312d]">
                                PIN code <span className="text-red-600">*</span>
                                <input type="text" name="postalCode" value={profileAddress.postalCode} onChange={(event) => setProfileAddress((current) => ({ ...current, postalCode: event.target.value.replace(/\D/g, "").slice(0, 6) }))} autoComplete="postal-code" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} placeholder="6 digits" className={inputClass} />
                            </label>
                            {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 md:col-span-2">{error}</p>}
                            {notice && <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800 md:col-span-2">{notice}</p>}
                            <button type="submit" disabled={isSubmitting || phoneChangeOtpPending} className={primaryButtonClass + " md:col-span-2"}>
                                {isSubmitting ? "Saving profile…" : phoneChangeOtpPending ? "Verify the email code above" : "Save profile"}
                            </button>
                        </form>
                    </>
                ) : mode === "forgotPassword" ? (
                    <>
                        <h1 className="mb-3 text-3xl font-semibold text-[#34312d]">Forgot your password?</h1>
                        <p className="mb-8 text-sm leading-6 text-[#6b665f]">Enter the email address on your account. A reset code is sent only when the account is registered.</p>
                        <form onSubmit={handleRequestPasswordResetOtp} className="space-y-5">
                            <label className="block text-sm font-medium text-[#34312d]">
                                Registered email address
                                <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required maxLength={160} className={inputClass} />
                            </label>
                            {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
                            {notice && <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</p>}
                            <button type="submit" disabled={isOtpRequestPending} className={primaryButtonClass}>
                                Send password reset code
                            </button>
                            <button type="button" onClick={() => changeMode("login")} className="w-full text-sm text-[#89571e] underline">
                                Back to sign in
                            </button>
                        </form>
                    </>
                ) : mode === "verifyPasswordReset" ? (
                    <>
                        <h1 className="mb-3 text-3xl font-semibold text-[#34312d]">Verify your account</h1>
                        <p className="mb-3 text-sm leading-6 text-[#6b665f]">Enter the 6-digit code for <strong>{verifyEmail}</strong> once it arrives.</p>
                        <p className="mb-8 text-xs leading-5 text-[#817a72]">The code is valid for 10 minutes. You can request another in {countdownLabel}.</p>
                        <form onSubmit={handleVerifyPasswordResetOtp} className="space-y-5">
                            <label className="block text-sm font-medium text-[#34312d]">
                                Verification code
                                <input type="text" value={passwordResetOtp} onChange={(event) => setPasswordResetOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required className={inputClass + " tracking-[0.35em]"} />
                            </label>
                            {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
                            {notice && <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</p>}
                            <button type="submit" disabled={isSubmitting} className={primaryButtonClass}>
                                {isSubmitting ? "Verifying…" : "Verify code"}
                            </button>
                            <button type="button" onClick={handleResendPasswordResetOtp} disabled={isSubmitting || isOtpRequestPending || remainingResendSeconds > 0} className={secondaryButtonClass}>
                                {remainingResendSeconds > 0 ? "Resend code in " + countdownLabel : "Send a new code"}
                            </button>
                            <button type="button" onClick={() => { setEmail(verifyEmail); changeMode("forgotPassword"); }} className="w-full text-sm text-[#89571e] underline">
                                Use a different email
                            </button>
                            <button type="button" onClick={() => changeMode("login")} className="w-full text-sm text-[#89571e] underline">
                                Back to sign in
                            </button>
                        </form>
                    </>
                ) : mode === "resetPassword" ? (
                    <>
                        <h1 className="mb-3 text-3xl font-semibold text-[#34312d]">Create a new password</h1>
                        <p className="mb-8 text-sm leading-6 text-[#6b665f]">Email verified for <strong>{verifyEmail}</strong>. Choose a password with at least 8 characters.</p>
                        <form onSubmit={handleResetPassword} className="space-y-5">
                            <label className="block text-sm font-medium text-[#34312d]">
                                New password
                                <div className="relative mt-2">
                                    <input type={showResetNewPassword ? "text" : "password"} value={resetNewPassword} onChange={(event) => setResetNewPassword(event.target.value)} autoComplete="new-password" minLength={8} required className={inputClass.replace("mt-2 ", "") + " pr-12"} />
                                    <PasswordVisibilityToggle visible={showResetNewPassword} onToggle={() => setShowResetNewPassword((visible) => !visible)} label="new password" />
                                </div>
                            </label>
                            <label className="block text-sm font-medium text-[#34312d]">
                                Confirm new password
                                <div className="relative mt-2">
                                    <input type={showResetConfirmPassword ? "text" : "password"} value={resetConfirmPassword} onChange={(event) => setResetConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} required className={inputClass.replace("mt-2 ", "") + " pr-12"} />
                                    <PasswordVisibilityToggle visible={showResetConfirmPassword} onToggle={() => setShowResetConfirmPassword((visible) => !visible)} label="confirm password" />
                                </div>
                            </label>
                            {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
                            {notice && <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</p>}
                            <button type="submit" disabled={isSubmitting || !passwordResetToken} className={primaryButtonClass}>
                                {isSubmitting ? "Saving password…" : "Save new password"}
                            </button>
                            <button type="button" onClick={() => changeMode("login")} className="w-full text-sm text-[#89571e] underline">
                                Back to sign in
                            </button>
                        </form>
                    </>
                ) : mode === "verify" ? (
                    <>
                        <h1 className="mb-3 text-3xl font-semibold text-[#34312d]">Verify your email</h1>
                        <p className="mb-3 text-sm leading-6 text-[#6b665f]">
                            Enter the 6-digit code for <strong>{verifyEmail}</strong> once it arrives.
                        </p>
                        <p className="mb-8 text-xs leading-5 text-[#817a72]">The code is valid for 10 minutes. A new code will be available in {countdownLabel}.</p>
                        <form onSubmit={handleVerifyOtp} className="space-y-5">
                            <label className="block text-sm font-medium text-[#34312d]">
                                Verification code
                                <input
                                    type="text"
                                    name="otp"
                                    value={otp}
                                    onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                                    inputMode="numeric"
                                    autoComplete="one-time-code"
                                    pattern="[0-9]{6}"
                                    maxLength={6}
                                    required
                                    className={inputClass + " tracking-[0.35em]"}
                                />
                            </label>
                            {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
                            {notice && <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</p>}
                            <button type="submit" disabled={isSubmitting} className={primaryButtonClass}>
                                {isSubmitting ? "Verifying…" : "Verify and continue"}
                            </button>
                            <button type="button" onClick={handleResendOtp} disabled={isSubmitting || isOtpRequestPending || remainingResendSeconds > 0} className={secondaryButtonClass}>
                                {remainingResendSeconds > 0 ? `Resend code in ${countdownLabel}` : "Send a new code"}
                            </button>
                            <button type="button" onClick={() => changeMode("login")} className="w-full text-sm text-[#89571e] underline">
                                Back to sign in
                            </button>
                            <button type="button" onClick={() => changeMode("register")} className="w-full text-sm text-[#89571e] underline">
                                New to Inzemt? Create an account
                            </button>
                        </form>
                    </>
                ) : mode === "register" ? (
                    <>
                        <h1 className="mb-3 text-3xl font-semibold text-[#34312d]">Start with your email</h1>
                        <p className="mb-8 text-sm leading-6 text-[#6b665f]">We will send you a one-time code before asking for your name and password.</p>
                        <form onSubmit={handleRegister} className="space-y-5">
                            <label className="block text-sm font-medium text-[#34312d]">
                                Email address
                                <input
                                    type="email"
                                    value={email}
                                    onChange={(event) => setEmail(event.target.value)}
                                    autoComplete="email"
                                    required
                                    maxLength={160}
                                    className={inputClass}
                                />
                            </label>
                            {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
                            {notice && <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</p>}
                            <button type="submit" disabled={isOtpRequestPending} className={primaryButtonClass}>
                                Send verification code
                            </button>
                        </form>
                    </>
                ) : mode === "finishSignup" ? (
                    <>
                        <h1 className="mb-3 text-3xl font-semibold text-[#34312d]">Create your account</h1>
                        <p className="mb-2 text-sm leading-6 text-[#6b665f]">Your email is verified. Add your first and last name, then choose a password.</p>
                        <p className="mb-8 break-all rounded-lg bg-[#f6f4f0] px-4 py-3 text-sm text-[#6b665f]">{verifyEmail}</p>
                        <form onSubmit={handleCreateAccount} className="space-y-5">
                            <label className="block text-sm font-medium text-[#34312d]">
                                First name
                                <input type="text" value={firstName} onChange={(event) => setFirstName(event.target.value)} autoComplete="given-name" required maxLength={49} className={inputClass} />
                            </label>
                            <label className="block text-sm font-medium text-[#34312d]">
                                Last name
                                <input type="text" value={lastName} onChange={(event) => setLastName(event.target.value)} autoComplete="family-name" required maxLength={50} className={inputClass} />
                            </label>
                            <label className="block text-sm font-medium text-[#34312d]">
                                Create password
                                <div className="relative mt-2">
                                    <input type={showNewPassword ? "text" : "password"} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" minLength={8} required className={inputClass.replace("mt-2 ", "") + " pr-12"} />
                                    <button type="button" onClick={() => setShowNewPassword((visible) => !visible)} aria-label={showNewPassword ? "Hide password" : "Show password"} className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-[#6b665f] hover:text-[#292929]">
                                        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                            {showNewPassword ? <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></> : <><path d="M3 3 21 21" /><path d="M10.6 5.1A11.5 11.5 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3 3.7M6.2 6.2C3.5 8.1 2 12 2 12s3.6 7 10 7c1.2 0 2.3-.2 3.3-.6" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>}
                                        </svg>
                                    </button>
                                </div>
                                <span className="mt-1 block text-xs font-normal text-[#817a72]">Use at least 8 characters.</span>
                            </label>
                            <label className="block text-sm font-medium text-[#34312d]">
                                Confirm password
                                <div className="relative mt-2">
                                    <input type={showConfirmPassword ? "text" : "password"} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} required className={inputClass.replace("mt-2 ", "") + " pr-12"} />
                                    <button type="button" onClick={() => setShowConfirmPassword((visible) => !visible)} aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"} className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-[#6b665f] hover:text-[#292929]">
                                        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                            {showConfirmPassword ? <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></> : <><path d="M3 3 21 21" /><path d="M10.6 5.1A11.5 11.5 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3 3.7M6.2 6.2C3.5 8.1 2 12 2 12s3.6 7 10 7c1.2 0 2.3-.2 3.3-.6" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>}
                                        </svg>
                                    </button>
                                </div>
                            </label>
                            {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
                            {notice && <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</p>}
                            <button type="submit" disabled={isSubmitting || !registrationToken} className={primaryButtonClass}>
                                {isSubmitting ? "Creating account…" : "Create account"}
                            </button>
                        </form>
                    </>
                ) : (
                    <>
                        <h1 className="mb-3 text-3xl font-semibold text-[#34312d]">Sign in</h1>
                        <p className="mb-8 text-sm leading-6 text-[#6b665f]">Use your password or request a one-time email code.</p>
                        <form onSubmit={handleLogin} className="space-y-5">
                            <label className="block text-sm font-medium text-[#34312d]">
                                Email address
                                <input
                                    type="email"
                                    value={email}
                                    onChange={(event) => setEmail(event.target.value)}
                                    autoComplete="username"
                                    required
                                    maxLength={160}
                                    className={inputClass}
                                />
                            </label>
                            <label className="block text-sm font-medium text-[#34312d]">
                                Password
                                <div className="relative mt-2">
                                    <input type={showLoginPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required className={inputClass.replace("mt-2 ", "") + " pr-12"} />
                                    <PasswordVisibilityToggle visible={showLoginPassword} onToggle={() => setShowLoginPassword((visible) => !visible)} label="password" />
                                </div>
                            </label>
                            {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
                            {notice && <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</p>}
                            <button type="submit" disabled={isSubmitting} className={primaryButtonClass}>
                                {isSubmitting ? "Signing in…" : "Sign in with password"}
                            </button>
                            <button type="button" onClick={() => {
                                clearMessages();
                                setVerifyEmail(email.trim());
                                setPasswordResetOtp("");
                                setPasswordResetToken("");
                                setResetNewPassword("");
                                setResetConfirmPassword("");
                                setMode("forgotPassword");
                            }} disabled={isSubmitting} className="w-full text-right text-sm text-[#89571e] underline">
                                Forgot password?
                            </button>
                            <button type="button" onClick={handleRequestLoginOtp} disabled={isSubmitting || isOtpRequestPending || !email.trim()} className={secondaryButtonClass}>
                                Send me a sign-in code
                            </button>
                            <button type="button" onClick={() => changeMode("register")} className="w-full text-sm text-[#89571e] underline">
                                New to Inzemt? Create an account
                            </button>
                        </form>
                    </>
                )}
            </section>

            {otpPopup && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-5" role="presentation">
                    <div role="alertdialog" aria-modal="true" aria-labelledby="otp-error-title" className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
                        <h2 id="otp-error-title" className="mb-2 text-xl font-semibold text-[#34312d]">OTP verification failed</h2>
                        <p className="mb-5 text-sm leading-6 text-red-700">{otpPopup}</p>
                        <button
                            type="button"
                            onClick={() => setOtpPopup("")}
                            className="w-full rounded-lg bg-[#a56a25] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#89571e]"
                        >
                            Try again
                        </button>
                    </div>
                </div>
            )}
        </main>
    );
}

export default Profile;
