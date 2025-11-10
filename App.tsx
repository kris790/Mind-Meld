import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { ScreenName, Challenge, User, UserStats, Completion, ScreenState, AIFeedback, LeaderboardEntry, ChatMessage } from './types';
import { analytics } from './services/analyticsService';
import { getFeedbackForResponse, generatePersonalizedChallenge, getFollowUpFeedback } from './services/geminiService';
import { 
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithGoogle,
  saveOnboardingCompletion,
  signOut,
  getDailyChallenge,
  getUserStats,
  completeDailyChallenge,
  getCompletionsForUser,
  getLeaderboard,
  updateUserPreferences,
  db
} from './services/firebaseService';
import { doc, onSnapshot, collection, query, where, orderBy } from 'firebase/firestore';
// FIX: Added ChevronRight to the list of imported icons to resolve a reference error in the ProgressScreen component.
import { Clock, Loader2, Zap, ArrowLeft, Trophy, BarChart2, Home, Flame, Calendar, Star, TrendingUp, Users, BookOpen, Medal, CheckCircle2, ChevronRight } from './components/Icons';
import BottomNav from './components/BottomNav';
import XPChart from './components/XPChart';
import { useAuth } from './hooks/useAuth';
import { CHALLENGE_TIMER_SECONDS, MIN_RESPONSE_LENGTH, MAX_RESPONSE_LENGTH, XP_PER_CHALLENGE, validateConfig, LEVEL_BASE_XP, LEVEL_POWER, ALL_SKILL_CATEGORIES } from './config';

// MOCK DATA
const initialChallenges: { [key: string]: Challenge } = {
  onboarding: {
    id: 'c0',
    category: 'Goal Setting',
    question: "What is a skill that you want to improve upon today?",
    tip: 'Be specific'
  },
};


// HELPER COMPONENTS

interface ScreenProps {
  onNavigate: (screen: ScreenName, state?: ScreenState) => void;
  screenState: ScreenState;
  user?: User | null; // User is now optional
}

const OnboardingScreen: React.FC<Pick<ScreenProps, 'onNavigate'>> = ({ onNavigate }) => {
  const [response, setResponse] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const challenge = initialChallenges.onboarding;

  const isResponseValid = useMemo(() => response.length >= MIN_RESPONSE_LENGTH, [response]);

  const handleStartChallenge = useCallback(async () => {
    if (isSubmitting || !isResponseValid) return;
    setIsSubmitting(true);
    
    analytics.track('onboarding_skill_submitted', {
      skill: response,
      char_count: response.length,
    });
    
    try {
      // Treat the user's skill input as the first response in a conversation.
      const { feedback, coachMessage } = await getFeedbackForResponse(challenge, response);
      onNavigate('learningMoment', { 
        challenge, 
        response, 
        feedback, 
        initialCoachMessage: coachMessage, 
        from: 'onboarding' 
      });
    } catch(error) {
      console.error("Failed to start conversation", error);
      onNavigate('errorState');
    } finally {
      setIsSubmitting(false);
    }
  }, [isSubmitting, response, onNavigate, isResponseValid, challenge]);

  const handleContinueSession = () => {
    analytics.track('onboarding_skip_to_auth');
    onNavigate('authGate');
  };

  return (
    <div className="flex flex-col h-full p-6 md:p-8 space-y-6 bg-[rgb(var(--background))]">
      <div className="text-center space-y-2 pt-8">
        <div className="text-6xl">⚡</div>
        <h1 className="text-2xl font-bold text-[rgb(var(--foreground))]">Welcome to Mind Meld</h1>
        <p className="text-[rgb(var(--muted-foreground))]">Learn something new in 60 seconds</p>
      </div>
      
      <div className="flex-1 bg-[rgb(var(--card))] rounded-xl shadow-md p-6 space-y-4 flex flex-col">
        <div className="flex items-center justify-between">
          <div className="text-sm font-medium text-[rgb(var(--muted-foreground))]">YOUR FIRST GOAL</div>
        </div>
        <p className="text-lg font-medium leading-relaxed text-[rgb(var(--foreground))]">{challenge.question}</p>
        <textarea 
          className="w-full flex-grow border-2 bg-transparent border-[rgb(var(--border))] rounded-lg p-3 text-sm focus:border-[rgb(var(--ring))] focus:ring-0 focus:outline-none transition text-[rgb(var(--foreground))]"
          placeholder="Type a skill like 'public speaking' or 'creativity'..."
          value={response}
          onChange={(e) => setResponse(e.target.value)}
          aria-label="Challenge response input"
          maxLength={MAX_RESPONSE_LENGTH}
        />
        <div className="flex items-center justify-between text-xs text-[rgb(var(--muted-foreground))]">
          <div>💡 Tip: {challenge.tip}</div>
          <div>{response.length} / {MAX_RESPONSE_LENGTH}</div>
        </div>
      </div>
      
      <div className="space-y-3">
        <button 
          onClick={handleStartChallenge} 
          disabled={isSubmitting || !isResponseValid}
          aria-busy={isSubmitting}
          className="w-full py-4 bg-[rgb(var(--primary))] text-[rgb(var(--primary-foreground))] rounded-xl font-semibold text-lg hover:bg-[rgb(var(--primary)/0.9)] transition-colors disabled:bg-[rgb(var(--muted))] disabled:text-[rgb(var(--muted-foreground))] disabled:cursor-not-allowed flex items-center justify-center"
        >
          {isSubmitting ? <Loader2 className="animate-spin" /> : 'Start Your Journey'}
        </button>
        <button 
          onClick={handleContinueSession}
          className="w-full py-2 text-sm text-[rgb(var(--muted-foreground))] hover:text-[rgb(var(--foreground))] transition-colors"
        >
          Continue last session
        </button>
      </div>
    </div>
  );
};

const LearningMomentScreen: React.FC<ScreenProps> = ({ onNavigate, screenState, user }) => {
  const { response, feedback, challenge, from, initialCoachMessage } = screenState;
  const [isSaving, setIsSaving] = useState(false);
  
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [followUp, setFollowUp] = useState('');
  const [isReplying, setIsReplying] = useState(false);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  
  useEffect(() => {
    if (response && initialCoachMessage) {
      setChatHistory([
        { author: 'user', content: response },
        { author: 'ai', content: initialCoachMessage }
      ]);
    } else if (!feedback || !challenge) {
      onNavigate('errorState');
    }
  }, [response, initialCoachMessage, feedback, challenge, onNavigate]);

  useEffect(() => {
    chatContainerRef.current?.scrollTo({ top: chatContainerRef.current.scrollHeight, behavior: 'smooth' });
  }, [chatHistory]);
  
  const handleDailyChallengeContinue = async () => {
    if (challenge && user && response && feedback) {
      setIsSaving(true);
      const { leveledUp } = await completeDailyChallenge(user.uid, challenge, response, feedback, chatHistory);
      analytics.track('daily_challenge_saved');
      setIsSaving(false);
      onNavigate('home', { leveledUp });
    }
  };
  
  const handleCreateAccount = () => {
    onNavigate('authGate', { ...screenState, chatHistory });
  };

  const handleSendFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUp.trim() || isReplying) return;

    const userMessage: ChatMessage = { author: 'user', content: followUp.trim() };
    const newHistory = [...chatHistory, userMessage];
    setChatHistory(newHistory);
    setFollowUp(''); 
    setIsReplying(true);
    
    try {
      const aiResponse = await getFollowUpFeedback(newHistory);
      const aiMessage: ChatMessage = { author: 'ai', content: aiResponse };
      setChatHistory(prev => [...prev, aiMessage]);
    } catch (error) {
      console.error("Error getting follow-up:", error);
      const errorMessage: ChatMessage = { author: 'ai', content: "Sorry, I ran into a little trouble there. Could you rephrase that?" };
      setChatHistory(prev => [...prev, errorMessage]);
    } finally {
      setIsReplying(false);
    }
  };
  
  const handleBack = () => {
    const destination = from === 'onboarding' ? 'onboarding' : 'challenge';
    onNavigate(destination);
  };

  return (
    <div className="flex flex-col h-full p-6 md:p-8 bg-[rgb(var(--background))]">
      <div className="text-left pt-8 mb-4">
        <button onClick={handleBack} className="flex items-center gap-2 text-[rgb(var(--muted-foreground))] hover:text-[rgb(var(--foreground))] transition-colors">
          <ArrowLeft size={20} />
          {from === 'onboarding' ? 'Back to Goal Setting' : 'Back to Challenge'}
        </button>
      </div>

      <div ref={chatContainerRef} className="flex-1 bg-[rgb(var(--card))] rounded-xl shadow-md p-4 space-y-4 flex flex-col overflow-y-auto">
        {chatHistory.map((message, index) => (
          <div key={index} className={`flex gap-3 ${message.author === 'user' ? 'justify-end' : 'justify-start'}`}>
            {message.author === 'ai' && <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-400 to-purple-500 flex items-center justify-center text-white flex-shrink-0">⚡</div>}
            <div className={`max-w-xs md:max-w-md p-3 rounded-2xl ${
              message.author === 'user' 
                ? 'bg-blue-600 text-white rounded-br-lg' 
                : 'bg-[rgb(var(--secondary))] text-[rgb(var(--secondary-foreground))] rounded-bl-lg'
            }`}>
              <p className="text-sm leading-relaxed">{message.content}</p>
            </div>
          </div>
        ))}
         {isReplying && 
            <div className="flex gap-3 justify-start">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-400 to-purple-500 flex items-center justify-center text-white flex-shrink-0">
                    <Loader2 size={16} className="animate-spin" />
                </div>
                <div className="max-w-xs md:max-w-md p-3 rounded-2xl bg-[rgb(var(--secondary))] text-[rgb(var(--secondary-foreground))] rounded-bl-lg">
                    <p className="text-sm text-[rgb(var(--muted-foreground))] italic">Coach is thinking...</p>
                </div>
            </div>
        }
      </div>

      <div className="mt-4">
        <form onSubmit={handleSendFollowUp} className="flex gap-2 items-center">
          <textarea
            value={followUp}
            onChange={(e) => setFollowUp(e.target.value)}
            placeholder="Type your thoughts..."
            className="w-full flex-grow border-2 bg-transparent border-[rgb(var(--border))] rounded-lg p-3 text-sm focus:border-[rgb(var(--ring))] focus:ring-0 focus:outline-none transition text-[rgb(var(--foreground))]"
            rows={1}
            disabled={isReplying}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendFollowUp(e);
              }
            }}
          />
          <button type="submit" disabled={isReplying || !followUp.trim()} className="p-3 bg-[rgb(var(--primary))] text-[rgb(var(--primary-foreground))] rounded-lg disabled:bg-[rgb(var(--muted))] disabled:text-[rgb(var(--muted-foreground))]">
              <Zap size={20} />
          </button>
        </form>
        {from === 'onboarding' ? (
          <div className="text-center mt-4">
            <button
                onClick={handleCreateAccount}
                className="text-sm text-[rgb(var(--muted-foreground))] hover:text-[rgb(var(--foreground))] transition-colors"
            >
                Ready to save your progress? Create an account.
            </button>
          </div>
        ) : (
          <button
            onClick={handleDailyChallengeContinue}
            disabled={isSaving}
            aria-busy={isSaving}
            className="w-full py-4 mt-3 bg-[rgb(var(--accent))] text-[rgb(var(--accent-foreground))] rounded-xl font-semibold text-lg hover:bg-[rgb(var(--accent)/0.9)] transition-colors disabled:bg-[rgb(var(--muted))] disabled:text-[rgb(var(--muted-foreground))] flex items-center justify-center"
          >
            {isSaving ? <Loader2 className="animate-spin" /> : 'Continue & Save Progress'}
          </button>
        )}
      </div>
    </div>
  );
};

const AuthGateScreen: React.FC<Pick<ScreenProps, 'screenState'>> = ({ screenState }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLogin, setIsLogin] = useState(true);

  const handleGoogleSignIn = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
        const { response, feedback, challenge, chatHistory } = screenState;
        await signInWithGoogle(challenge, response, feedback, chatHistory);
        analytics.track('login_success_google');
    } catch (err: any) {
        setError(err.message);
    } finally {
        setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || !email || !password) return;
    
    setIsSubmitting(true);
    setError(null);

    try {
      if (isLogin) {
        await signInWithEmailAndPassword(email, password);
        analytics.track('login_success');
      } else {
        const userCredential = await createUserWithEmailAndPassword(email, password);
        const user = userCredential.user;
        analytics.track('account_created');
        
        const { response, feedback, challenge, chatHistory } = screenState;
        if (user && response && feedback && challenge && chatHistory) {
          await saveOnboardingCompletion(user.uid, challenge, response, feedback, chatHistory);
        }
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-full px-8 space-y-6 text-center">
      <div className="text-6xl">🎉</div>
      <div className="space-y-3">
        <h1 className="text-3xl font-bold text-[rgb(var(--foreground))]">{isLogin ? 'Welcome Back!' : 'Create an Account'}</h1>
        <p className="text-[rgb(var(--muted-foreground))] leading-relaxed max-w-sm">
          {isLogin ? 'Sign in to continue your learning journey.' : 'Save your progress and get daily challenges.'}
        </p>
      </div>
      
      <div className="w-full max-w-sm space-y-4">
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={isSubmitting}
          aria-busy={isSubmitting}
          className="w-full py-3 bg-[rgb(var(--card))] text-[rgb(var(--card-foreground))] rounded-lg font-medium border-2 border-[rgb(var(--border))] hover:bg-[rgb(var(--secondary))] transition flex justify-center items-center gap-2 disabled:opacity-50"
        >
          <svg role="img" viewBox="0 0 24 24" className="w-5 h-5"><path fill="currentColor" d="M12.48 10.92v3.28h7.84c-.24 1.84-.85 3.18-1.73 4.1-1.02 1.02-2.62 1.98-4.58 1.98-3.58 0-6.5-2.9-6.5-6.5s2.92-6.5 6.5-6.5c1.98 0 3.22.77 4.13 1.65l2.58-2.58C18.04 1.48 15.47 0 12.48 0c-6.25 0-11.48 5.23-11.48 11.48s5.23 11.48 11.48 11.48c6.14 0 11.1-4.03 11.1-11.14 0-.75-.07-1.48-.2-2.18z"></path></svg>
          Continue with Google
        </button>

        <div className="relative flex py-2 items-center">
            <div className="flex-grow border-t border-[rgb(var(--border))]"></div>
            <span className="flex-shrink mx-4 text-xs text-[rgb(var(--muted-foreground))] uppercase">Or</span>
            <div className="flex-grow border-t border-[rgb(var(--border))]"></div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <input type="email" placeholder="Enter your email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full p-4 border-2 bg-transparent border-[rgb(var(--border))] rounded-lg focus:border-[rgb(var(--ring))] focus:outline-none text-[rgb(var(--foreground))]" required aria-label="Email address"/>
          <input type="password" placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full p-4 border-2 bg-transparent border-[rgb(var(--border))] rounded-lg focus:border-[rgb(var(--ring))] focus:outline-none text-[rgb(var(--foreground))]" required aria-label="Password"/>
          {error && <p className="text-[rgb(var(--destructive))] text-sm">{error}</p>}
          <button type="submit" disabled={isSubmitting} aria-busy={isSubmitting} className="w-full py-4 bg-[rgb(var(--primary))] text-[rgb(var(--primary-foreground))] rounded-lg font-medium hover:bg-[rgb(var(--primary)/0.9)] transition disabled:bg-[rgb(var(--muted))] disabled:text-[rgb(var(--muted-foreground))] flex justify-center items-center">
            {isSubmitting ? <Loader2 className="animate-spin" /> : (isLogin ? 'Sign In' : 'Sign Up & Continue')}
          </button>
        </form>
      </div>

      <button onClick={() => setIsLogin(!isLogin)} className="text-sm text-[rgb(var(--muted-foreground))] hover:underline">
        {isLogin ? "Don't have an account? Sign Up" : 'Already have an account? Sign In'}
      </button>
    </div>
  );
};


const ErrorStateScreen: React.FC<Pick<ScreenProps, 'onNavigate'>> = ({ onNavigate }) => (
  <div className="flex flex-col items-center justify-center h-full px-8 space-y-6 text-center">
    <div className="text-6xl">😅</div>
    <div className="space-y-2">
      <h1 className="text-xl font-bold text-[rgb(var(--foreground))]">Something Went Wrong</h1>
      <p className="text-[rgb(var(--muted-foreground))] leading-relaxed">We couldn't process your request. Please try again.</p>
    </div>
    <button onClick={() => onNavigate('onboarding')} className="w-full max-w-sm py-4 bg-[rgb(var(--primary))] text-[rgb(var(--primary-foreground))] rounded-lg font-medium">
      Start Over
    </button>
  </div>
);

const HomeScreen: React.FC<{ user: User, onNavigate: (screen: ScreenName, state?: ScreenState) => void, screenState: ScreenState }> = ({ user, onNavigate, screenState }) => {
  const [todaysChallenge, setTodaysChallenge] = useState<Challenge | null>(null);
  const [userStats, setUserStats] = useState<UserStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [showLevelUp, setShowLevelUp] = useState(false);

  useEffect(() => {
    if (screenState.leveledUp) {
      setShowLevelUp(true);
      const timer = setTimeout(() => setShowLevelUp(false), 4000);
      return () => clearTimeout(timer);
    }
  }, [screenState.leveledUp]);

  useEffect(() => {
    let unsubscribeStats: (() => void) | undefined;
    
    if (user && db) {
      setLoading(true);
      
      if (screenState.personalizedChallenge) {
        setTodaysChallenge(screenState.personalizedChallenge);
        // Clear it from state so it's not used again on refresh
        onNavigate('home', { ...screenState, personalizedChallenge: undefined });
      } else if (!todaysChallenge) { 
        getDailyChallenge(user.uid).then(setTodaysChallenge);
      }

      const userStatsRef = doc(db, 'users', user.uid);
      unsubscribeStats = onSnapshot(userStatsRef, (docSnap) => {
        if (docSnap.exists()) {
          setUserStats(docSnap.data() as UserStats);
        } else {
          getUserStats(user.uid);
        }
        setLoading(false);
      }, (error) => {
        console.error("Error listening to user stats:", error);
        setLoading(false);
      });
    } else {
       setLoading(false);
       setTodaysChallenge(null); // Reset challenge if user logs out
    }
    
    return () => {
      if (unsubscribeStats) unsubscribeStats();
    };
  }, [user, screenState.personalizedChallenge]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };
  
  const onStartChallenge = (challenge: Challenge) => {
    onNavigate('challenge', { challenge });
  };

  const isTodayCompleted = useMemo(() => {
    if (!userStats || !todaysChallenge?.date) return false;
    const todayStr = new Date().toISOString().split('T')[0];
    // A personalized challenge won't have a date, so it's never "completed" on load
    if (todaysChallenge.date !== todayStr) return false;
    return userStats.lastChallengeCompletedDate === todayStr;
  }, [userStats, todaysChallenge]);

  if (loading) {
    return (
      <div className="flex flex-col h-full items-center justify-center space-y-4">
        <div className="text-6xl animate-pulse">⚡</div>
        <div className="text-lg font-medium text-[rgb(var(--foreground))]">Loading your dashboard...</div>
      </div>
    );
  }

  const xpForNextLevel = Math.floor(LEVEL_BASE_XP * Math.pow((userStats?.level || 1), LEVEL_POWER));
  const xpProgress = ((userStats?.xp || 0) / xpForNextLevel) * 100;

  return (
    <div className="flex flex-col h-full bg-[rgb(var(--background))]">
      {showLevelUp && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-green-500 text-white py-2 px-4 rounded-full shadow-lg z-50 animate-bounce">
          🎉 Level Up! You've reached Level {userStats?.level}! 🎉
        </div>
      )}
      <div className="p-6 bg-[rgb(var(--card))] border-b border-[rgb(var(--border))]">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[rgb(var(--foreground))]">{getGreeting()}!</h1>
            <p className="text-[rgb(var(--muted-foreground))] text-sm mt-1">{user?.email}</p>
          </div>
          <button onClick={() => signOut()} className="px-3 py-2 text-sm bg-[rgb(var(--secondary))] text-[rgb(var(--secondary-foreground))] rounded-lg hover:bg-[rgb(var(--secondary)/0.8)]">
            Sign Out
          </button>
        </div>
        <div className="mt-4">
            <div className="flex justify-between items-center mb-1 text-sm">
                <span className="font-semibold text-[rgb(var(--card-foreground))]">Level {userStats?.level || 1}</span>
                <span className="text-[rgb(var(--muted-foreground))]">{userStats?.xp || 0} / {xpForNextLevel} XP</span>
            </div>
            <div className="w-full bg-[rgb(var(--secondary))] rounded-full h-2.5">
                <div className="bg-blue-600 h-2.5 rounded-full" style={{ width: `${xpProgress}%` }}></div>
            </div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-[rgb(var(--card))] rounded-xl p-4 shadow-sm border border-[rgb(var(--border))]"><div className="flex items-center gap-2 mb-2"><Flame className="text-orange-500" size={20} /><span className="font-semibold text-[rgb(var(--card-foreground))]">Streak</span></div><div className="text-2xl font-bold text-[rgb(var(--foreground))]">{userStats?.streak || 0}</div><div className="text-xs text-[rgb(var(--muted-foreground))]">days</div></div>
          <div className="bg-[rgb(var(--card))] rounded-xl p-4 shadow-sm border border-[rgb(var(--border))]"><div className="flex items-center gap-2 mb-2"><Trophy className="text-yellow-500" size={20} /><span className="font-semibold text-[rgb(var(--card-foreground))]">Total XP</span></div><div className="text-2xl font-bold text-[rgb(var(--foreground))]">{userStats?.xp || 0}</div><div className="text-xs text-[rgb(var(--muted-foreground))]">points</div></div>
          <div className="bg-[rgb(var(--card))] rounded-xl p-4 shadow-sm border border-[rgb(var(--border))]"><div className="flex items-center gap-2 mb-2"><TrendingUp className="text-green-500" size={20} /><span className="font-semibold text-[rgb(var(--card-foreground))]">Challenges</span></div><div className="text-2xl font-bold text-[rgb(var(--foreground))]">{userStats?.totalChallenges || 0}</div><div className="text-xs text-[rgb(var(--muted-foreground))]">completed</div></div>
          <div className="bg-[rgb(var(--card))] rounded-xl p-4 shadow-sm border border-[rgb(var(--border))]"><div className="flex items-center gap-2 mb-2"><Star className="text-blue-500" size={20} /><span className="font-semibold text-[rgb(var(--card-foreground))]">Level</span></div><div className="text-2xl font-bold text-[rgb(var(--foreground))]">{userStats?.level || 1}</div><div className="text-xs text-[rgb(var(--muted-foreground))]">achieved</div></div>
        </div>
        {todaysChallenge && (
          <div className={`rounded-2xl p-6 text-white ${isTodayCompleted ? 'bg-gradient-to-br from-gray-600 to-gray-800' : 'bg-gradient-to-br from-blue-500 to-purple-600'}`}>
            <div className="flex items-center justify-between mb-4"><div className="flex items-center gap-2"><Zap size={24} className={isTodayCompleted ? 'text-green-400' : 'text-yellow-300'} /><span className="font-bold text-lg">Today's Flash</span></div><div className="flex items-center gap-1 bg-white/20 px-3 py-1 rounded-full text-sm"><Calendar size={14} /><span>{todaysChallenge.date ? 'Daily' : 'First Step'}</span></div></div>
            <div className="space-y-4">
              <div>
                <div className="text-sm opacity-90 mb-1">💬 {todaysChallenge.category}</div>
                <div className="text-xl font-medium leading-relaxed">{todaysChallenge.question}</div>
              </div>
              {isTodayCompleted ? (
                <div className="w-full py-4 bg-white/20 rounded-xl font-bold text-lg flex items-center justify-center gap-2 text-green-300">
                  <CheckCircle2 size={24} />
                  Completed Today!
                </div>
              ) : (
                <button onClick={() => onStartChallenge(todaysChallenge)} className="w-full py-4 bg-white text-blue-600 rounded-xl font-bold text-lg hover:bg-gray-100 transition-colors flex items-center justify-center gap-2"><Zap size={20} />Start Today's Challenge</button>
              )}
            </div>
          </div>
        )}
        <div className="space-y-4"><h3 className="font-bold text-[rgb(var(--foreground))]">Quick Actions</h3><div className="grid grid-cols-2 gap-3"><button onClick={() => onNavigate('progress')} className="bg-[rgb(var(--card))] border-2 border-[rgb(var(--border))] rounded-xl p-4 text-left hover:border-blue-500 transition-colors"><TrendingUp size={24} className="mb-2 text-blue-600" /><div className="font-semibold text-sm text-[rgb(var(--card-foreground))]">View Progress</div><div className="text-xs text-[rgb(var(--muted-foreground))]">See your growth</div></button><button onClick={() => onNavigate('skills')} className="bg-[rgb(var(--card))] border-2 border-[rgb(var(--border))] rounded-xl p-4 text-left hover:border-green-500 transition-colors"><Trophy size={24} className="mb-2 text-green-600" /><div className="font-semibold text-sm text-[rgb(var(--card-foreground))]">Skills</div><div className="text-xs text-[rgb(var(--muted-foreground))]">Mastered areas</div></button></div></div>
      </div>
    </div>
  );
};

const ChallengeScreen: React.FC<Pick<ScreenProps, 'onNavigate' | 'screenState'>> = ({ onNavigate, screenState }) => {
  const [response, setResponse] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [timer, setTimer] = useState(CHALLENGE_TIMER_SECONDS);
  const { challenge, from } = screenState;

  const isResponseValid = useMemo(() => response.length >= MIN_RESPONSE_LENGTH, [response]);

  const handleComplete = useCallback(async (isAutoCompleted = false) => {
    if (isSubmitting || !challenge || (!isResponseValid && !isAutoCompleted)) return;
    setIsSubmitting(true);
    
    analytics.track(`${from === 'onboarding' ? 'onboarding' : 'daily'}_challenge_completed`, { 
      char_count: response.length, 
      auto_completed: isAutoCompleted 
    });
    
    try {
      const { feedback, coachMessage } = await getFeedbackForResponse(challenge, response);
      onNavigate('learningMoment', { response, feedback, challenge, from: from || 'daily', initialCoachMessage: coachMessage });
    } catch(error) {
      console.error(error);
      onNavigate('errorState');
    } finally {
      setIsSubmitting(false);
    }
  }, [isSubmitting, response, challenge, onNavigate, isResponseValid, from]);

  useEffect(() => {
    const countdown = setInterval(() => {
      setTimer((prev) => {
        if (prev === 1) {
          clearInterval(countdown);
          handleComplete(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(countdown);
  }, [handleComplete]);

  if (!challenge) {
    useEffect(() => { onNavigate('errorState'); }, [onNavigate]);
    return null;
  }

  const handleSkip = () => {
    analytics.track('daily_challenge_skipped');
    onNavigate(from === 'onboarding' ? 'onboarding' : 'home');
  };

  return (
    <div className="flex flex-col h-full p-6 md:p-8 space-y-6 bg-[rgb(var(--background))]">
       <div className="text-left pt-8">
         <button onClick={() => onNavigate(from === 'onboarding' ? 'onboarding' : 'home')} className="flex items-center gap-2 text-[rgb(var(--muted-foreground))] hover:text-[rgb(var(--foreground))] transition-colors">
            <ArrowLeft size={20} />
            {from === 'onboarding' ? 'Back to Goal Setting' : 'Back to Home'}
         </button>
      </div>
      <div className="flex-1 bg-[rgb(var(--card))] rounded-xl shadow-md p-6 space-y-4 flex flex-col">
        <div className="flex items-center justify-between">
          <div className="text-sm font-medium text-[rgb(var(--muted-foreground))]">{from === 'onboarding' ? 'YOUR FIRST CHALLENGE' : 'DAILY FLASH'}</div>
          <div className={`flex items-center gap-1 text-sm ${timer <= 10 ? 'text-red-500 font-bold' : 'text-[rgb(var(--muted-foreground))]'} bg-[rgb(var(--secondary))] px-2 py-1 rounded-full transition-colors`}>
            <Clock size={16} />
            <span>{timer}s</span>
          </div>
        </div>
        <p className="text-lg font-medium leading-relaxed text-[rgb(var(--foreground))]">{challenge.question}</p>
        <textarea 
          className="w-full flex-grow border-2 bg-transparent border-[rgb(var(--border))] rounded-lg p-3 text-sm focus:border-[rgb(var(--ring))] focus:ring-0 focus:outline-none transition text-[rgb(var(--foreground))]"
          placeholder="Type your answer..."
          value={response}
          onChange={(e) => setResponse(e.target.value)}
          aria-label="Daily challenge response input"
          maxLength={MAX_RESPONSE_LENGTH}
        />
        <div className="flex items-center justify-between text-xs text-[rgb(var(--muted-foreground))]">
          <div>💡 Tip: {challenge.tip}</div>
          <div>{response.length} / {MAX_RESPONSE_LENGTH}</div>
        </div>
      </div>
       <div className="space-y-3">
        <button 
          onClick={() => handleComplete(false)} 
          disabled={isSubmitting || !isResponseValid}
          aria-busy={isSubmitting}
          className="w-full py-4 bg-[rgb(var(--primary))] text-[rgb(var(--primary-foreground))] rounded-xl font-semibold text-lg hover:bg-[rgb(var(--primary)/0.9)] transition-colors disabled:bg-[rgb(var(--muted))] disabled:text-[rgb(var(--muted-foreground))] disabled:cursor-not-allowed flex items-center justify-center"
        >
          {isSubmitting ? <Loader2 className="animate-spin" /> : 'Complete Challenge'}
        </button>
        <button 
          onClick={handleSkip}
          className="w-full py-2 text-sm text-[rgb(var(--muted-foreground))] hover:text-[rgb(var(--foreground))] transition-colors"
        >
          Skip for now
        </button>
      </div>
    </div>
  );
};


const ProgressScreen: React.FC<{ user: User }> = ({ user }) => {
  const [completions, setCompletions] = useState<Completion[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (user && db) {
      setLoading(true);
      const completionsCollectionRef = collection(db, 'completions');
      const q = query(completionsCollectionRef, where("userId", "==", user.uid), orderBy("timestamp", "desc"));
      
      const unsubscribe = onSnapshot(q, (querySnapshot) => {
          const completionsData = querySnapshot.docs.map(doc => {
            const data = doc.data();
            // Firestore timestamps need to be converted
            return { 
                id: doc.id, 
                ...data,
                timestamp: data.timestamp 
            }
          }) as Completion[];
          setCompletions(completionsData);
          setLoading(false);
      }, (error) => {
          console.error("Error listening to completions:", error);
          setLoading(false);
      });

      return () => unsubscribe();
    }
  }, [user]);

  const chartData = useMemo(() => completions
    .slice()
    .reverse()
    .map((_, index) => ({
      label: `Day ${index + 1}`,
      value: (index + 1) * XP_PER_CHALLENGE,
    })), [completions]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="animate-spin text-[rgb(var(--muted-foreground))]" size={32} />
      </div>
    );
  }

  const getCompletionDate = (completion: Completion) => {
      if (completion.timestamp && typeof completion.timestamp.toDate === 'function') {
          return completion.timestamp.toDate().toLocaleDateString();
      }
      // Fallback for local storage data which might be a string
      return new Date(completion.timestamp as any).toLocaleDateString();
  }

  return (
    <div className="p-6 space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-[rgb(var(--foreground))]">Your Progress</h1>
        <p className="text-[rgb(var(--muted-foreground))]">Review your growth and past insights.</p>
      </div>
      
      <div>
        <h2 className="text-lg font-semibold mb-2 text-[rgb(var(--foreground))]">XP Over Time</h2>
        <XPChart data={chartData} />
      </div>
      
      <div>
        <h2 className="text-lg font-semibold mb-2 text-[rgb(var(--foreground))]">Completion History</h2>
        {completions.length > 0 ? (
          <div className="space-y-4">
            {completions.map(comp => (
              <div key={comp.id} className="bg-[rgb(var(--card))] border border-[rgb(var(--border))] rounded-lg p-4 transition-all duration-300">
                <button onClick={() => setExpandedId(expandedId === comp.id ? null : comp.id)} className="w-full text-left flex justify-between items-center">
                    <div>
                        <p className="font-medium text-[rgb(var(--foreground))]">{comp.challengeQuestion}</p>
                        <p className="text-xs text-[rgb(var(--muted-foreground))] mt-1">{getCompletionDate(comp)}</p>
                    </div>
                    <ChevronRight className={`transform transition-transform duration-200 ${expandedId === comp.id ? 'rotate-90' : ''}`} size={20} />
                </button>
                {expandedId === comp.id && (
                    <div className="mt-4 pt-4 border-t border-[rgb(var(--border))]">
                        {comp.chatHistory && comp.chatHistory.length > 0 ? (
                             <div className="space-y-4">
                                {comp.chatHistory.map((message, index) => (
                                <div key={index} className={`flex gap-3 ${message.author === 'user' ? 'justify-end' : 'justify-start'}`}>
                                    {message.author === 'ai' && <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-400 to-purple-500 flex items-center justify-center text-white flex-shrink-0">⚡</div>}
                                    <div className={`max-w-xs md:max-w-md p-3 rounded-2xl ${
                                    message.author === 'user' 
                                        ? 'bg-blue-600 text-white rounded-br-lg' 
                                        : 'bg-[rgb(var(--secondary))] text-[rgb(var(--secondary-foreground))] rounded-bl-lg'
                                    }`}>
                                    <p className="text-sm leading-relaxed">{message.content}</p>
                                    </div>
                                </div>
                                ))}
                            </div>
                        ) : (
                            <>
                                <p className="text-sm text-[rgb(var(--card-foreground))] italic bg-[rgb(var(--muted))] p-2 rounded">"{comp.response}"</p>
                                <div className="border-t border-[rgb(var(--border))] my-3"></div>
                                <div className="space-y-2 text-xs">
                                    <p className="font-semibold text-[rgb(var(--accent))] flex items-start gap-1.5"><Zap size={14} className="flex-shrink-0 mt-0.5" /> Core Insight:</p>
                                    <p className="text-[rgb(var(--foreground))] pl-5">{comp.feedback.analysis}</p>
                                </div>
                            </>
                        )}
                    </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-10 bg-[rgb(var(--secondary))] rounded-lg">
            <BookOpen size={40} className="mx-auto text-[rgb(var(--muted-foreground))]" />
            <p className="mt-2 text-sm text-[rgb(var(--muted-foreground))]">You haven't completed any challenges yet.</p>
            <p className="text-xs text-[rgb(var(--muted-foreground))]">Your history will appear here once you do.</p>
          </div>
        )}
      </div>
    </div>
  );
};


const LeaderboardScreen: React.FC = () => {
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    getLeaderboard()
      .then(setLeaderboard)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="animate-spin text-[rgb(var(--muted-foreground))]" size={32} />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-[rgb(var(--foreground))]">Leaderboard</h1>
        <p className="text-[rgb(var(--muted-foreground))]">See how you stack up against other learners.</p>
      </div>
      <div className="space-y-3">
        {leaderboard.map((entry, index) => (
          <div key={entry.userId} className="flex items-center gap-4 bg-[rgb(var(--card))] border border-[rgb(var(--border))] rounded-lg p-4">
            <div className="text-lg font-bold w-6 text-center text-[rgb(var(--muted-foreground))]">
              {index < 3 ? ['🥇', '🥈', '🥉'][index] : index + 1}
            </div>
            <div className="flex-1">
              <div className="font-semibold text-[rgb(var(--card-foreground))]">{entry.email}</div>
              <div className="text-xs text-[rgb(var(--muted-foreground))]">Level {entry.level}</div>
            </div>
            <div className="text-right">
              <div className="font-bold text-lg text-[rgb(var(--accent))]">{entry.xp}</div>
              <div className="text-xs text-[rgb(var(--muted-foreground))]">XP</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const SkillsScreen: React.FC<{ user: User }> = ({ user }) => {
    const [userStats, setUserStats] = useState<UserStats | null>(null);
    const [loading, setLoading] = useState(true);
    const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
    const [isSaving, setIsSaving] = useState(false);
    const [showSuccess, setShowSuccess] = useState(false);
  
    useEffect(() => {
      let unsubscribe: (() => void) | undefined;
      if (user && db) {
        setLoading(true);
        const userDocRef = doc(db, 'users', user.uid);
        unsubscribe = onSnapshot(userDocRef, (doc) => {
          if (doc.exists()) {
            const stats = doc.data() as UserStats;
            setUserStats(stats);
            setSelectedCategories(stats.preferredCategories || []);
          }
          setLoading(false);
        });
      }
      return () => {
        if (unsubscribe) unsubscribe();
      };
    }, [user]);

    const handleCategoryToggle = (category: string) => {
        setSelectedCategories(prev => 
            prev.includes(category) 
                ? prev.filter(c => c !== category) 
                : [...prev, category]
        );
    };

    const handleSavePreferences = async () => {
        if (!user) return;
        setIsSaving(true);
        try {
            await updateUserPreferences(user.uid, selectedCategories);
            setShowSuccess(true);
            setTimeout(() => setShowSuccess(false), 2000);
        } catch (error) {
            console.error("Failed to save preferences", error);
        } finally {
            setIsSaving(false);
        }
    };

    if (loading) {
      return (
        <div className="flex h-full items-center justify-center">
          <Loader2 className="animate-spin text-[rgb(var(--muted-foreground))]" size={32} />
        </div>
      );
    }
  
    const skills = userStats ? Object.entries(userStats.skillBreakdown) : [];
    const maxSkillVal = Math.max(1, ...skills.map(([, val]) => val));
  
    return (
      <div className="p-6 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[rgb(var(--foreground))]">Your Skills</h1>
          <p className="text-[rgb(var(--muted-foreground))]">Manage your skill focus and track your progress.</p>
        </div>
        
        <div className="bg-[rgb(var(--card))] border border-[rgb(var(--border))] rounded-lg p-4 space-y-4">
            <h2 className="text-lg font-semibold text-[rgb(var(--card-foreground))]">Challenge Preferences</h2>
            <p className="text-sm text-[rgb(var(--muted-foreground))]">Select categories to focus on for your daily challenges.</p>
            <div className="flex flex-wrap gap-2">
                {ALL_SKILL_CATEGORIES.map(category => (
                    <button 
                        key={category} 
                        onClick={() => handleCategoryToggle(category)}
                        className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors capitalize ${
                            selectedCategories.includes(category) 
                                ? 'bg-blue-600 text-white' 
                                : 'bg-[rgb(var(--secondary))] text-[rgb(var(--secondary-foreground))] hover:bg-blue-200 dark:hover:bg-blue-900'
                        }`}
                    >
                        {category}
                    </button>
                ))}
            </div>
            <button 
                onClick={handleSavePreferences}
                disabled={isSaving}
                className={`w-full py-2.5 rounded-lg font-semibold transition-colors disabled:opacity-50 flex justify-center items-center ${
                    showSuccess ? 'bg-green-600 text-white' : 'bg-[rgb(var(--primary))] text-[rgb(var(--primary-foreground))] hover:bg-[rgb(var(--primary)/0.9)]'
                }`}
            >
                {isSaving ? <Loader2 className="animate-spin" /> : showSuccess ? <CheckCircle2 /> : 'Save Preferences'}
            </button>
        </div>

        <div className="bg-[rgb(var(--card))] border border-[rgb(var(--border))] rounded-lg p-4 space-y-4">
          <h2 className="text-lg font-semibold text-[rgb(var(--card-foreground))]">Skill Breakdown</h2>
          {skills.map(([skill, value]) => (
            <div key={skill}>
              <div className="flex justify-between items-center mb-1 text-sm">
                <span className="capitalize font-medium text-[rgb(var(--card-foreground))]">{skill}</span>
                <span className="text-xs text-[rgb(var(--muted-foreground))]">{value} challenges</span>
              </div>
              <div className="w-full bg-[rgb(var(--secondary))] rounded-full h-2">
                <div className="bg-green-500 h-2 rounded-full" style={{ width: `${(value / maxSkillVal) * 100}%` }}></div>
              </div>
            </div>
          ))}
        </div>
        
        <div className="bg-[rgb(var(--card))] border border-[rgb(var(--border))] rounded-lg p-4">
            <h2 className="text-lg font-semibold mb-3 text-[rgb(var(--card-foreground))]">Achievements</h2>
            <div className="grid grid-cols-3 gap-4 text-center">
                {userStats?.achievements && userStats.achievements.length > 0 ? (
                    userStats.achievements.map(ach => (
                        <div key={ach} className="flex flex-col items-center gap-1">
                            <div className="bg-yellow-400/20 p-3 rounded-full"><Medal size={28} className="text-yellow-500" /></div>
                            <span className="text-xs font-medium text-[rgb(var(--card-foreground))]">{ach}</span>
                        </div>
                    ))
                ) : (
                    <p className="col-span-3 text-sm text-center text-[rgb(var(--muted-foreground))] py-4">Complete more challenges to unlock achievements!</p>
                )}
            </div>
        </div>
      </div>
    );
  };

const MainApp: React.FC<{ user: User, activeScreen: ScreenName, onNavigate: (screen: ScreenName, state?: ScreenState) => void, screenState: ScreenState }> = ({ user, activeScreen, onNavigate, screenState }) => {
  const renderScreen = () => {
    switch(activeScreen) {
      case 'home': return <HomeScreen user={user} onNavigate={onNavigate} screenState={screenState} />;
      case 'progress': return <ProgressScreen user={user} />;
      case 'leaderboard': return <LeaderboardScreen />;
      case 'skills': return <SkillsScreen user={user} />;
      default: return <HomeScreen user={user} onNavigate={onNavigate} screenState={screenState} />;
    }
  }

  return (
    <div className="flex flex-col h-full">
      <main className="flex-1 overflow-y-auto">{renderScreen()}</main>
      <BottomNav activeScreen={activeScreen} onNavigate={(screen) => onNavigate(screen)} />
    </div>
  )
}

// MAIN APP COMPONENT
export default function App() {
  const [configError, setConfigError] = useState<string | null>(null);
  
  useEffect(() => {
    try {
      validateConfig();
    } catch (error) {
      if (error instanceof Error) {
        setConfigError(error.message);
      } else {
        setConfigError('An unknown configuration error occurred.');
      }
    }
  }, []);

  if (configError) {
    return (
        <div className="flex items-center justify-center min-h-screen p-4 bg-red-50 font-sans">
            <div className="max-w-xl p-8 bg-[rgb(var(--card))] rounded-lg shadow-xl">
                <h1 className="text-2xl font-bold text-[rgb(var(--destructive))] mb-4">⚠️ Configuration Error</h1>
                <p className="text-[rgb(var(--card-foreground))] leading-relaxed mb-6">{configError}</p>
                <div className="bg-[rgb(var(--muted))] p-4 rounded-md">
                    <h2 className="font-semibold text-[rgb(var(--foreground))] mb-2">How to Fix This:</h2>
                    <ol className="list-decimal list-inside text-sm text-[rgb(var(--muted-foreground))] space-y-2">
                        <li>Locate and open the <code className="bg-gray-200 text-red-600 px-1 rounded">config.ts</code> file in your project.</li>
                        <li>Replace the placeholder values (e.g., <code className="bg-gray-200 text-red-600 px-1 rounded">"REPLACE_WITH_YOUR_..."</code>) with your actual credentials from Firebase and Google AI Studio.</li>
                    </ol>
                </div>
            </div>
        </div>
    );
  }

  return <AppContent />;
}

const AppContent: React.FC = () => {
  const { user, status } = useAuth();
  const [currentScreen, setCurrentScreen] = useState<ScreenName>('onboarding');
  const [screenState, setScreenState] = useState<ScreenState>({});
  
  useEffect(() => {
    analytics.init();
  }, []);
  
  useEffect(() => {
    if (status === 'authenticated' && (currentScreen === 'onboarding' || currentScreen === 'authGate')) {
        setCurrentScreen('home');
    }
     if (status === 'unauthenticated' && currentScreen !== 'onboarding' && currentScreen !== 'learningMoment' && currentScreen !== 'authGate' && currentScreen !== 'errorState') {
        setCurrentScreen('onboarding');
    }
  }, [user, status, currentScreen]);

  const onNavigate = useCallback((screen: ScreenName, state: ScreenState = {}) => {
    window.scrollTo(0, 0);
    // Persist screen state only when navigating away from home
    setScreenState(prev => screen === 'home' ? state : { ...prev, ...state });
    setCurrentScreen(screen);
  }, []);
  
  if (status === 'loading') {
    return (<div className="flex items-center justify-center h-screen bg-[rgb(var(--background))]"><Loader2 size={48} className="animate-spin text-[rgb(var(--muted-foreground))]" /></div>);
  }
  
  const renderContent = () => {
    if (status === 'authenticated') {
      const tabScreens: ScreenName[] = ['home', 'progress', 'leaderboard', 'skills'];
      if (tabScreens.includes(currentScreen)) {
        return <MainApp user={user} activeScreen={currentScreen} onNavigate={onNavigate} screenState={screenState} />;
      }
      
      switch (currentScreen) {
        case 'challenge': return <ChallengeScreen onNavigate={onNavigate} screenState={screenState} />;
        case 'learningMoment': return <LearningMomentScreen onNavigate={onNavigate} user={user} screenState={screenState} />;
        default: return <MainApp user={user} activeScreen='home' onNavigate={onNavigate} screenState={screenState} />;
      }
    }
    
    switch (currentScreen) {
      case 'onboarding': return <OnboardingScreen onNavigate={onNavigate} />;
      case 'learningMoment': return <LearningMomentScreen onNavigate={onNavigate} user={user} screenState={screenState} />;
      case 'authGate': return <AuthGateScreen screenState={screenState} />;
      case 'errorState': return <ErrorStateScreen onNavigate={onNavigate} />;
      default: return <OnboardingScreen onNavigate={onNavigate} />;
    }
  };

  return (
    <div className="bg-[rgb(var(--secondary))] font-sans">
      <div className="max-w-md mx-auto bg-[rgb(var(--background))] min-h-screen shadow-2xl flex flex-col">
        {renderContent()}
      </div>
    </div>
  );
}