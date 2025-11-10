// services/firebaseService.ts
import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  onAuthStateChanged,
  createUserWithEmailAndPassword as firebaseCreateUser,
  signInWithEmailAndPassword as firebaseSignIn,
  signOut as firebaseSignOut,
  GoogleAuthProvider,
  signInWithPopup,
  getAdditionalUserInfo
} from 'firebase/auth';
import { 
  getFirestore, 
  collection, 
  addDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  query,
  where,
  getDocs,
  serverTimestamp,
  increment,
  orderBy,
  limit
} from 'firebase/firestore';
import { Challenge, UserStats, AIFeedback, LeaderboardEntry, ChatMessage } from '../types';
import { firebaseConfig, XP_PER_CHALLENGE, USE_FIREBASE_AUTH, LEVEL_BASE_XP, LEVEL_POWER, STREAK_BONUS_DAYS, STREAK_BONUS_XP } from '../config';
import * as local from './localStoreService';

// --- Conditional Initialization ---
const app = USE_FIREBASE_AUTH ? initializeApp(firebaseConfig) : null;
export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;


// --- ABSTRACTION LAYER ---
export const createUserWithEmailAndPassword = USE_FIREBASE_AUTH ? firebaseCreateUser : local.localCreateUser;
export const signInWithEmailAndPassword = USE_FIREBASE_AUTH ? firebaseSignIn : local.localSignIn;
export const signInWithGoogle = USE_FIREBASE_AUTH ? firebaseSignInWithGoogle : local.localSignInWithGoogle;
export const signOut = USE_FIREBASE_AUTH && auth ? (() => firebaseSignOut(auth)) : local.localSignOut;

export const saveOnboardingCompletion = USE_FIREBASE_AUTH ? firebaseSaveOnboardingCompletion : local.localSaveOnboardingCompletion;
export const getDailyChallenge = USE_FIREBASE_AUTH ? firebaseGetDailyChallenge : local.localGetDailyChallenge;
export const getUserStats = USE_FIREBASE_AUTH ? firebaseGetUserStats : local.localGetUserStats;
export const completeDailyChallenge = USE_FIREBASE_AUTH ? firebaseCompleteDailyChallenge : local.localCompleteDailyChallenge;
export const getCompletionsForUser = USE_FIREBASE_AUTH ? firebaseGetCompletionsForUser : local.localGetCompletionsForUser;
export const getLeaderboard = USE_FIREBASE_AUTH ? firebaseGetLeaderboard : local.localGetLeaderboard;
export const updateUserPreferences = USE_FIREBASE_AUTH ? firebaseUpdateUserPreferences : local.localUpdateUserPreferences;


// --- FIREBASE IMPLEMENTATIONS ---
async function firebaseSignInWithGoogle(challenge?: Challenge, response?: string, feedback?: AIFeedback, chatHistory?: ChatMessage[]) {
    if (!auth) throw new Error("Firebase Auth not initialized.");
    const provider = new GoogleAuthProvider();
    try {
        const result = await signInWithPopup(auth, provider);
        const user = result.user;
        const additionalInfo = getAdditionalUserInfo(result);

        if (additionalInfo?.isNewUser && user && response && feedback && challenge && chatHistory) {
            await firebaseSaveOnboardingCompletion(user.uid, challenge, response, feedback, chatHistory);
        }
        return result;
    } catch (error) {
        console.error("Firebase: Error signing in with Google: ", error);
        throw error;
    }
}

const completionsCollection = db ? collection(db, 'completions') : null;
const challengesCollection = db ? collection(db, 'challenges') : null;
const usersCollection = db ? collection(db, 'users') : null;

const areDatesConsecutive = (dateStr1: string, dateStr2: string): boolean => {
    const d1 = new Date(dateStr1);
    const d2 = new Date(dateStr2);
    d1.setHours(0, 0, 0, 0);
    d2.setHours(0, 0, 0, 0);
    const diffTime = d2.getTime() - d1.getTime();
    const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
    return diffDays === 1;
};

async function firebaseCompleteDailyChallenge(userId: string, challenge: Challenge, response: string, feedback: AIFeedback, chatHistory: ChatMessage[]) {
    if (!completionsCollection || !usersCollection) throw new Error("Firestore not initialized.");
  
    const userStats = await firebaseGetUserStats(userId);
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];

    // Prevent re-completion for points on the same day
    if (userStats.lastChallengeCompletedDate === todayStr) {
      console.warn("User has already completed the challenge for today.");
      return { leveledUp: false };
    }
  
    await addDoc(completionsCollection, {
      userId,
      challengeId: challenge.id,
      challengeQuestion: challenge.question,
      challengeCategory: challenge.category,
      response,
      feedback,
      chatHistory,
      timestamp: serverTimestamp()
    });

    let newStreak = userStats.streak;
    if (areDatesConsecutive(userStats.lastActive, today.toISOString())) {
      newStreak++;
    } else {
      newStreak = 1;
    }

    let xpGained = XP_PER_CHALLENGE;
    if (newStreak > 0 && newStreak % STREAK_BONUS_DAYS === 0) {
      xpGained += STREAK_BONUS_XP;
    }
    const newXp = userStats.xp + xpGained;
    const newTotalChallenges = userStats.totalChallenges + 1;

    let newLevel = userStats.level;
    let leveledUp = false;
    let xpForNextLevel = Math.floor(LEVEL_BASE_XP * Math.pow(newLevel, LEVEL_POWER));
    
    while (newXp >= xpForNextLevel) {
      newLevel++;
      leveledUp = true;
      xpForNextLevel = Math.floor(LEVEL_BASE_XP * Math.pow(newLevel, LEVEL_POWER));
    }
    
    // Achievement Logic
    const newAchievements = [...userStats.achievements];
    if (newTotalChallenges === 1 && !newAchievements.includes("First Flash")) {
        newAchievements.push("First Flash");
    }
    if (newStreak === 7 && !newAchievements.includes("7-Day Streak")) {
        newAchievements.push("7-Day Streak");
    }
    const categoryKey = challenge.category.toLowerCase();
    const newCategoryCount = (userStats.skillBreakdown[categoryKey] || 0) + 1;
    if (newCategoryCount === 5 && !newAchievements.includes(`${challenge.category} Adept`)) {
        newAchievements.push(`${challenge.category} Adept`);
    }

    const updates: any = {
      xp: newXp,
      level: newLevel,
      totalChallenges: newTotalChallenges,
      lastActive: today.toISOString(),
      lastChallengeCompletedDate: todayStr,
      streak: newStreak,
      achievements: newAchievements,
    };
    
    const skill = categoryKey as keyof UserStats['skillBreakdown'];
    updates[`skillBreakdown.${skill}`] = increment(1);
    
    await firebaseUpdateUserStats(userId, updates);
    console.log("Firebase: Challenge completion saved and user stats updated!");
    return { leveledUp };
};

async function firebaseGetDailyChallenge(userId: string): Promise<Challenge> {
    if (!challengesCollection || !usersCollection) throw new Error("Firestore not initialized.");
  try {
    const todayString = new Date().toISOString().split('T')[0];

    const userStats = await firebaseGetUserStats(userId);
    const preferredCategories = userStats.preferredCategories;

    // Attempt to find a preferred challenge first
    if (preferredCategories && preferredCategories.length > 0) {
        const preferredQuery = query(
            challengesCollection,
            where("date", "==", todayString),
            where("isActive", "==", true),
            where("category", "in", preferredCategories),
            limit(1)
        );
        const preferredSnapshot = await getDocs(preferredQuery);
        if (!preferredSnapshot.empty) {
            const challengeDoc = preferredSnapshot.docs[0];
            const challengeData = challengeDoc.data();
             return {
                id: challengeDoc.id,
                category: challengeData.category,
                question: challengeData.question,
                tip: challengeData.tip,
                difficulty: challengeData.difficulty,
                date: challengeData.date,
            };
        }
    }

    const q = query(
      challengesCollection, 
      where("date", "==", todayString), 
      where("isActive", "==", true),
      limit(1)
    );
    const querySnapshot = await getDocs(q);

    if (!querySnapshot.empty) {
      const challengeDoc = querySnapshot.docs[0];
      const challengeData = challengeDoc.data();
      return {
        id: challengeDoc.id,
        category: challengeData.category,
        question: challengeData.question,
        tip: challengeData.tip,
        difficulty: challengeData.difficulty,
        date: challengeData.date,
      };
    } else {
      console.warn("No active challenge found for today. Using a fallback.");
      return { 
        id: 'fallback_challenge', 
        category: 'Persuasion', 
        question: 'In one sentence, convince someone to drink more water.', 
        tip: 'Use urgency and make it personal' 
      };
    }
  } catch (error) {
    console.error("Error fetching daily challenge from Firestore:", error);
    return { 
      id: 'error_fallback_challenge', 
      category: 'Creativity', 
      question: 'Describe the color blue to someone who has never seen it.', 
      tip: 'Use analogies and senses other than sight' 
    };
  }
};

async function firebaseGetUserStats(userId: string): Promise<UserStats> {
    if (!usersCollection) throw new Error("Firestore not initialized.");
  const userDocRef = doc(usersCollection, userId);
  const userDoc = await getDoc(userDocRef);
  if (userDoc.exists()) {
    return userDoc.data() as UserStats;
  }
  
  const defaultStats: UserStats = {
    xp: 0,
    level: 1,
    streak: 0,
    totalChallenges: 0,
    lastActive: new Date(0).toISOString(),
    lastChallengeCompletedDate: "",
    achievements: [],
    skillBreakdown: { persuasion: 0, communication: 0, creativity: 0, leadership: 0 },
    preferredCategories: []
  };
  
  await setDoc(userDocRef, defaultStats);
  return defaultStats;
};

async function firebaseUpdateUserStats(userId: string, updates: object) {
    if (!usersCollection) throw new Error("Firestore not initialized.");
  const userRef = doc(usersCollection, userId);
  await updateDoc(userRef, updates);
};

async function firebaseUpdateUserPreferences(userId: string, preferredCategories: string[]) {
    if (!usersCollection) throw new Error("Firestore not initialized.");
    const userRef = doc(usersCollection, userId);
    await updateDoc(userRef, { preferredCategories });
};

async function firebaseGetCompletionsForUser(userId: string) {
    if (!completionsCollection) throw new Error("Firestore not initialized.");
  try {
    const q = query(completionsCollection, where("userId", "==", userId), orderBy("timestamp", "desc"));
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  } catch (error) {
    console.error("Error fetching user completions:", error);
    return [];
  }
};

async function firebaseSaveOnboardingCompletion(userId: string, challenge: Challenge, response: string, feedback: AIFeedback, chatHistory: ChatMessage[]) {
    if (!completionsCollection || !usersCollection) throw new Error("Firestore not initialized.");
    try {
        await addDoc(completionsCollection, {
          userId,
          challengeId: challenge.id,
          challengeQuestion: challenge.question,
          challengeCategory: challenge.category,
          response,
          feedback,
          chatHistory,
          timestamp: serverTimestamp()
        });

        const today = new Date();
        const todayStr = today.toISOString().split('T')[0];

        await firebaseGetUserStats(userId); // Ensure user doc exists
        await firebaseUpdateUserStats(userId, {
            xp: increment(XP_PER_CHALLENGE),
            totalChallenges: increment(1),
            lastActive: today.toISOString(),
            lastChallengeCompletedDate: todayStr,
            streak: 1,
            achievements: ["First Flash"]
        });
        console.log("Firebase: Onboarding completion saved successfully!");
    } catch (error) {
        console.error("Firebase: Error saving onboarding completion: ", error);
    }
};

async function firebaseGetLeaderboard(): Promise<LeaderboardEntry[]> {
    if (!usersCollection) throw new Error("Firestore not initialized.");
    try {
        const q = query(usersCollection, orderBy("xp", "desc"), limit(10));
        const querySnapshot = await getDocs(q);
        
        // We need to get the email from the Auth service, as it's not stored in the user doc
        // This is not efficient for large scale, but fine for an MVP.
        // A better approach would be a Cloud Function that aggregates this data.
        
        const leaderboardData: LeaderboardEntry[] = querySnapshot.docs.map(doc => {
            const data = doc.data();
            return {
                userId: doc.id,
                email: '... loading ...', // placeholder
                xp: data.xp,
                level: data.level
            };
        });

        // For this MVP, we'll just show the user ID if the email isn't easily accessible.
        // In a real app, you would fetch user profiles.
        return leaderboardData.map(entry => ({...entry, email: `User...${entry.userId.slice(-5)}`}));

    } catch (error) {
        console.error("Error fetching leaderboard:", error);
        return [];
    }
}