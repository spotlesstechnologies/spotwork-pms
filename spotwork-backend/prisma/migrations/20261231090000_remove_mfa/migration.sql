-- Multi-factor authentication was removed from the product. This deletes enrolled
-- authenticators and recovery codes for good; accounts and passwords are untouched.
DROP TABLE "MfaRecoveryCode";

ALTER TABLE "User" DROP COLUMN "mfaEnabledAt",
DROP COLUMN "mfaLastStep",
DROP COLUMN "mfaSecret";

ALTER TABLE "Session" DROP COLUMN "mfaVerifiedAt";

-- It only marked the permissions that needed MFA.
ALTER TABLE "Permission" DROP COLUMN "privileged";
