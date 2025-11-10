// services/analyticsService.ts

const USER_ID_KEY = 'skillflash_user_id';

/**
 * Retrieves the persistent user ID from localStorage, or creates a new one.
 */
const getUserId = (): string => {
  let userId = localStorage.getItem(USER_ID_KEY);
  if (!userId) {
    userId = crypto.randomUUID();
    localStorage.setItem(USER_ID_KEY, userId);
  }
  return userId;
};

/**
 * This is a mock analytics service. In a real application, you would
 * integrate with a service like Mixpanel, Amplitude, or Google Analytics.
 */
export const analytics = {
  /**
   * Initializes the analytics service and identifies the user.
   */
  init: (): void => {
    const userId = getUserId();
    console.log(`[Analytics] Initialized for user: ${userId}`);
    // In a real service, you might call an identify method here.
    // e.g., mixpanel.identify(userId);
  },

  /**
   * Tracks a custom event with optional properties.
   * @param eventName The name of the event to track.
   * @param properties An object of key-value pairs for event properties.
   */
  track: (eventName: string, properties: Record<string, any> = {}): void => {
    const eventData = {
      ...properties,
      user_id: getUserId(),
      timestamp: new Date().toISOString(),
    };
    console.log(`[Analytics] Event: "${eventName}"`, eventData);
    
    // In a real service, you would send the event.
    // e.g., mixpanel.track(eventName, eventData);
  },
};
