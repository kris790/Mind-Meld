import { User as FirebaseUser } from 'firebase/auth';
import { Timestamp } from 'firebase/firestore';

export type ScreenName = 
  | 'onboarding' 
  | 'learningMoment'
  | 'authGate'
  | 'errorState'
  | 'home'
  | 'progress'
  | 'leaderboard'
  | 'skills'
  | 'challenge';

export type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated';

export interface Challenge {
  id: string;
  category: string;
  question: string;
  tip: string;
  difficulty?: string;
  date?: string;
}

export interface AIFeedback {
  analysis: string;
}

export interface ChatMessage {
  author: 'user' | 'ai';
  content: string;
}

export interface Completion {
  id: string;
  userId: string;
  challengeId: string;
  challengeQuestion: string;
  challengeCategory: string;
  response: string;
  feedback: AIFeedback;
  timestamp: Timestamp;
  chatHistory?: ChatMessage[];
}

export interface ScreenState {
  response?: string;
  feedback?: AIFeedback;
  challenge?: Challenge;
  from?: 'onboarding' | 'daily';
  leveledUp?: boolean;
  personalizedChallenge?: Challenge;
  initialCoachMessage?: string;
  chatHistory?: ChatMessage[];
}


export interface UserStats {
  xp: number;
  level: number;
  streak: number;
  totalChallenges: number;
  lastActive: string;
  lastChallengeCompletedDate: string;
  achievements: string[];
  skillBreakdown: {
    [key: string]: number;
    persuasion: number;
    communication: number;
    creativity: number;
    leadership: number;
  };
  preferredCategories?: string[];
}

export interface LeaderboardEntry {
  userId: string;
  email: string;
  xp: number;
  level: number;
}

// Allow for Firebase's User type or null
export type User = FirebaseUser | null;