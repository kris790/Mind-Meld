// config.ts

/**
 * CRITICAL: This file is the single source of truth for all external configuration.
 * 
 * FOR MVP: Set USE_FIREBASE and USE_GEMINI to false to run with localStorage only.
 * This lets you deploy immediately without external dependencies.
 */

// --- Feature Flags ---
const USE_FIREBASE = false; // Set to true when you want to enable Firebase
const USE_GEMINI = true;   // Set to true when you want AI-powered feedback

// --- Firebase Configuration ---
// IMPORTANT: Replace the placeholder values below with the credentials from your new Firebase project.
export const firebaseConfig = {
  apiKey: USE_FIREBASE ? "REPLACE_WITH_YOUR_FIREBASE_API_KEY" : "",
  authDomain: USE_FIREBASE ? "REPLACE_WITH_YOUR_PROJECT_ID.firebaseapp.com" : "",
  projectId: USE_FIREBASE ? "REPLACE_WITH_YOUR_PROJECT_ID" : "",
  storageBucket: USE_FIREBASE ? "REPLACE_WITH_YOUR_PROJECT_ID.appspot.com" : "",
  messagingSenderId: USE_FIREBASE ? "REPLACE_WITH_YOUR_MESSAGING_SENDER_ID" : "",
  appId: USE_FIREBASE ? "REPLACE_WITH_YOUR_APP_ID" : ""
};

// --- Gemini API Configuration ---
export const geminiConfig = {
  enabled: USE_GEMINI
};

// --- Application Constants ---
export const CHALLENGE_TIMER_SECONDS = 60;
export const XP_PER_CHALLENGE = 50;
export const MIN_RESPONSE_LENGTH = 10;
export const MAX_RESPONSE_LENGTH = 500;
export const USE_FIREBASE_AUTH = USE_FIREBASE;

// --- Gamification Constants ---
export const LEVEL_BASE_XP = 100; // XP needed for level 2
export const LEVEL_POWER = 1.5;   // Controls how quickly the XP requirement grows
export const STREAK_BONUS_DAYS = 7; // Award bonus every 7 days
export const STREAK_BONUS_XP = 250; // Bonus XP amount
export const ALL_SKILL_CATEGORIES = ['persuasion', 'communication', 'creativity', 'leadership'];


// --- Environment Validation ---
/**
 * Checks that required configuration values are set based on feature flags.
 * Only validates credentials for features that are actually enabled.
 */
export const validateConfig = () => {
  const placeholderErrors: string[] = [];

  // Only validate Firebase if it's enabled
  if (USE_FIREBASE) {
    if (firebaseConfig.apiKey.startsWith("REPLACE_WITH") || !firebaseConfig.apiKey) {
      placeholderErrors.push("Firebase API Key");
    }
    if (firebaseConfig.projectId.startsWith("REPLACE_WITH") || !firebaseConfig.projectId) {
      placeholderErrors.push("Firebase Project ID");
    }
  }

  if (placeholderErrors.length > 0) {
    throw new Error(
      `FATAL CONFIG ERROR: The following configuration values have not been set. ` +
      `Please replace the placeholder values in config.ts: ${placeholderErrors.join(', ')}.`
    );
  }
  
  // Log current mode for developer clarity
  if (!USE_FIREBASE && !USE_GEMINI) {
    console.log('✅ Running in LOCAL MODE (localStorage + template feedback)');
  } else {
    console.log(`✅ Running with ${USE_FIREBASE ? 'Firebase' : 'localStorage'} + ${USE_GEMINI ? 'Gemini AI' : 'template'} feedback`);
  }
};