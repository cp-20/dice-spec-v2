'use client';

import type { UserDocument } from '@/features/account/schema';
import { PlanManagementSection } from '@/features/stripe/PlanManagementSection';

import { ProfileSettingsSection } from './ProfileSettingsSection';

export const AuthenticatedProfile = ({ me, email }: { me: UserDocument; email: string }) => (
  <>
    <ProfileSettingsSection me={me} email={email} />
    <PlanManagementSection me={me} />
  </>
);
