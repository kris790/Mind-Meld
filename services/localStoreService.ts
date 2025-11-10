// services/localStoreService.ts
import { Challenge, UserStats, Completion, User, AIFeedback, LeaderboardEntry, ChatMessage } from '../types';
import { XP_PER_CHALLENGE, LEVEL_BASE_XP, LEVEL_POWER, STREAK_BONUS_DAYS, STREAK_BONUS_XP } from '../config';
import { Timestamp } from 'firebase/firestore';

const USER_KEY = 'skillflash_local_user';
const STATS_KEY = 'skillflash_local_stats';
const COMPLETIONS_KEY = 'skillflash_local_completions';

// --- EVENT DISPATCHER ---
const dispatchAuthChange = (user: User | null) => {
  const event = new CustomEvent('localAuthChange', { detail: { user } });
  window.dispatchEvent(event);
};

// --- MOCK USER ---
const createMockUser = (email: string): User => ({
    uid: `local_${Date.now()}`,
    email,
} as unknown as User);


// --- AUTH ---
export const localSignIn = (email?: string, password?: string) => {
    const user = createMockUser(email || 'local@example.com');
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    dispatchAuthChange(user);
    return Promise.resolve({ user });
};

export const localSignInWithGoogle = async (challenge?: Challenge, response?: string, feedback?: AIFeedback, chatHistory?: ChatMessage[]) => {
    const result = await localSignIn('local-google@example.com'); 
    if (challenge && response && feedback && chatHistory) {
        await localSaveOnboardingCompletion(result.user.uid, challenge, response, feedback, chatHistory);
    }
    return result;
};

export const localCreateUser = (email?: string, password?: string) => {
    const user = createMockUser(email || 'local@example.com');
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    dispatchAuthChange(user);
    return Promise.resolve({ user });
};

export const localSignOut = () => {
    localStorage.removeItem(USER_KEY);
    dispatchAuthChange(null);
    return Promise.resolve();
};

export const getLocalUser = (): User | null => {
    const userJson = localStorage.getItem(USER_KEY);
    return userJson ? JSON.parse(userJson) : null;
};

// --- CROSS-TAB SYNC ---
window.addEventListener('storage', (event) => {
    if (event.key === USER_KEY) {
        const newUser = event.newValue ? JSON.parse(event.newValue) : null;
        dispatchAuthChange(newUser);
    }
});


// --- DATA ---
export const localGetUserStats = async (userId: string): Promise<UserStats> => {
    const statsJson = localStorage.getItem(STATS_KEY);
    if (statsJson) {
        const stats = JSON.parse(statsJson);
        // Ensure preferredCategories exists for backward compatibility
        if (!stats.preferredCategories) {
            stats.preferredCategories = [];
        }
        return stats;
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
    localStorage.setItem(STATS_KEY, JSON.stringify(defaultStats));
    return defaultStats;
};

export const localGetCompletionsForUser = async (userId: string): Promise<Completion[]> => {
    const completionsJson = localStorage.getItem(COMPLETIONS_KEY);
    return completionsJson ? JSON.parse(completionsJson) : [];
};

const saveStats = (stats: UserStats) => {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
};

const saveCompletions = (completions: Completion[]) => {
    localStorage.setItem(COMPLETIONS_KEY, JSON.stringify(completions));
}

const areDatesConsecutive = (dateStr1: string, dateStr2: string): boolean => {
    const d1 = new Date(dateStr1);
    const d2 = new Date(dateStr2);
    d1.setHours(0, 0, 0, 0);
    d2.setHours(0, 0, 0, 0);
    const diffTime = d2.getTime() - d1.getTime();
    const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));
    return diffDays === 1;
};

export const localSaveOnboardingCompletion = async (userId: string, challenge: Challenge, response: string, feedback: AIFeedback, chatHistory: ChatMessage[]) => {
    const completions = await localGetCompletionsForUser(userId);
    const stats = await localGetUserStats(userId);
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];

    const newCompletion: Completion = {
        id: `comp_${Date.now()}`,
        userId,
        challengeId: challenge.id,
        challengeQuestion: challenge.question,
        challengeCategory: challenge.category,
        response,
        feedback,
        chatHistory,
        timestamp: Timestamp.now(),
    };
    
    const newStats: UserStats = {
        ...stats,
        xp: stats.xp + XP_PER_CHALLENGE,
        totalChallenges: stats.totalChallenges + 1,
        lastActive: today.toISOString(),
        lastChallengeCompletedDate: todayStr,
        streak: 1,
        achievements: ["First Flash"],
    };
    
    saveCompletions([...completions, newCompletion]);
    saveStats(newStats);
};

export const localCompleteDailyChallenge = async (userId: string, challenge: Challenge, response: string, feedback: AIFeedback, chatHistory: ChatMessage[]) => {
    const completions = await localGetCompletionsForUser(userId);
    const stats = await localGetUserStats(userId);
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];

    if (stats.lastChallengeCompletedDate === todayStr) {
      return { leveledUp: false };
    }
    
    const newCompletion: Completion = {
        id: `comp_${Date.now()}`,
        userId,
        challengeId: challenge.id,
        challengeQuestion: challenge.question,
        challengeCategory: challenge.category,
        response,
        feedback,
        chatHistory,
        timestamp: Timestamp.now(),
    };

    let newStreak = stats.streak;
    if (areDatesConsecutive(stats.lastActive, today.toISOString())) {
      newStreak++;
    } else {
      newStreak = 1;
    }

    let xpGained = XP_PER_CHALLENGE;
    if (newStreak > 0 && newStreak % STREAK_BONUS_DAYS === 0) {
      xpGained += STREAK_BONUS_XP;
    }
    const newXp = stats.xp + xpGained;
    const newTotalChallenges = stats.totalChallenges + 1;
    
    let newLevel = stats.level;
    let leveledUp = false;
    let xpForNextLevel = Math.floor(LEVEL_BASE_XP * Math.pow(newLevel, LEVEL_POWER));
    
    while (newXp >= xpForNextLevel) {
      newLevel++;
      leveledUp = true;
      xpForNextLevel = Math.floor(LEVEL_BASE_XP * Math.pow(newLevel, LEVEL_POWER));
    }
    
    const newAchievements = [...stats.achievements];
    if (newTotalChallenges === 1 && !newAchievements.includes("First Flash")) newAchievements.push("First Flash");
    if (newStreak === 7 && !newAchievements.includes("7-Day Streak")) newAchievements.push("7-Day Streak");
    
    const categoryKey = challenge.category.toLowerCase();
    const newCategoryCount = (stats.skillBreakdown[categoryKey] || 0) + 1;
    if (newCategoryCount === 5 && !newAchievements.includes(`${challenge.category} Adept`)) newAchievements.push(`${challenge.category} Adept`);

    const newStats: UserStats = {
        ...stats,
        xp: newXp,
        level: newLevel,
        totalChallenges: newTotalChallenges,
        lastActive: today.toISOString(),
        lastChallengeCompletedDate: todayStr,
        streak: newStreak,
        achievements: newAchievements,
        skillBreakdown: {
            ...stats.skillBreakdown,
            [categoryKey]: newCategoryCount,
        }
    };
    
    saveCompletions([newCompletion, ...completions]);
    saveStats(newStats);
    return { leveledUp };
};

export const localGetDailyChallenge = async (userId: string): Promise<Challenge> => {
    // userId is unused in local mode but kept for API consistency
    return { 
        id: 'local_daily_challenge', 
        category: 'Communication', 
        question: 'List a topic that is complex that you would like to learn well', 
        tip: 'Be specific and think about what excites you.' 
    };
};

export const localUpdateUserPreferences = async (userId: string, preferredCategories: string[]) => {
    const stats = await localGetUserStats(userId);
    const newStats = { ...stats, preferredCategories };
    saveStats(newStats);
};

export const localGetLeaderboard = async (): Promise<LeaderboardEntry[]> => {
    return Promise.resolve([
      { userId: 'local1', email: 'lauren@example.com', xp: 1250, level: 5 },
      { userId: 'local2', email: 'david@example.com', xp: 1100, level: 5 },
      { userId: 'local3', email: 'sarah@example.com', xp: 950, level: 4 },
      { userId: 'local4', email: 'mike@example.com', xp: 700, level: 3 },
      { userId: 'local_user', email: 'you@example.com', xp: 500, level: 3 },
    ]);
};