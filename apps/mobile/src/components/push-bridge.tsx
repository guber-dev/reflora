// Registers the signed-in device for pushes (without a prompt) and opens the screen a tapped notification points to.
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { useAuth } from '@/lib/auth';
import { ensurePush, pushUrl } from '@/lib/push';

function NativePushBridge() {
  const { session } = useAuth();
  const response = Notifications.useLastNotificationResponse();
  const userId = session?.user.id;

  useEffect(() => {
    if (userId) ensurePush(false);
  }, [userId]);

  useEffect(() => {
    const url = pushUrl(response);
    if (url) router.push(url as never);
  }, [response]);

  return null;
}

export function PushBridge() {
  return Platform.OS === 'web' ? null : <NativePushBridge />;
}
