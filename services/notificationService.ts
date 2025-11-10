// services/notificationService.ts

/**
 * In a production application, this logic should be handled by a Service Worker
 * to ensure notifications can be delivered even when the app tab is closed.
 * This implementation uses setTimeout for simplicity.
 */

let reminderTimeout: number | undefined;

/**
 * Requests permission from the user to send notifications.
 * @returns A promise that resolves with the permission status ('granted', 'denied', 'default').
 */
export const requestNotificationPermission = async (): Promise<NotificationPermission> => {
  if (!('Notification' in window)) {
    console.error('This browser does not support desktop notification');
    return 'denied';
  }
  const permission = await Notification.requestPermission();
  return permission;
};

/**
 * Schedules a local notification to remind the user about the next daily challenge.
 * It schedules the notification for 9 AM the next day.
 * @param currentStreak The user's current streak count.
 */
export const scheduleDailyReminder = (currentStreak: number): void => {
  if (!('Notification' in window) || Notification.permission !== 'granted') {
    return;
  }

  // Clear any previously scheduled reminder
  if (reminderTimeout) {
    clearTimeout(reminderTimeout);
  }

  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0, 0); // 9 AM tomorrow
  const delay = tomorrow.getTime() - now.getTime();
  
  if (delay < 0) {
      // It's already past 9 AM today, so no need to schedule.
      return;
  }

  const title = "🔥 Don't lose your streak!";
  const options: NotificationOptions = {
    body: `Your new daily challenge is ready. You're on a ${currentStreak}-day streak!`,
    icon: '/vite.svg', // Using the existing favicon as the notification icon
    tag: 'skillflash-daily-reminder', // Ensures old notifications are replaced
  };

  reminderTimeout = window.setTimeout(() => {
    // We need to check for permission again inside the timeout,
    // in case the user revokes it after scheduling.
    if (Notification.permission === 'granted') {
      new Notification(title, options);
    }
  }, delay);

  console.log(`[Notification] Reminder scheduled for ${tomorrow.toLocaleString()}`);
};
