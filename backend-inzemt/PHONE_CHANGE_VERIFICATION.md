# Phone number change verification

The application does not send SMS or use a phone verification provider. A customer changing the saved mobile number receives a one-time code at the verified email address on their account. Configure the existing SMTP settings in `backend-inzemt/.env` for account email delivery.

The code expires after 10 minutes, allows up to five attempts, and is rate-limited by the backend. The number is saved only after the authenticated user verifies the code. No TwoFactor API key or SMS template is required.
