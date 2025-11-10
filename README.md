```markdown
# Mind Meld: Your AI-Powered Micro-Learning Coach

Mind Meld is a dynamic web application designed to help you improve your skills through daily, 60-second micro-challenges. Powered by the Google Gemini API, it provides instant, personalized coaching to turn theoretical knowledge into practical ability.

Whether you want to enhance your communication, creativity, or leadership skills, Mind Meld offers an engaging, gamified experience to make learning a consistent and rewarding daily habit.

---

## ✨ Key Features & Benefits

-   **🤖 AI-Powered Coaching:** Receive instant, personalized feedback on your challenge responses from "Meld," a sophisticated AI coach designed to be witty, insightful, and actionable.
-   **⚡ Daily Micro-Challenges:** Engage in quick, 60-second challenges that fit perfectly into a busy schedule, making consistent learning effortless.
-   **🧠 Conversational Learning:** Go beyond static feedback. Engage in an interactive chat dialogue to explore concepts, ask follow-up questions, and deepen your understanding with your AI coach.
-   **🎯 Personalized Learning Path:** Take control of your growth by selecting preferred skill categories (`persuasion`, `communication`, etc.) to focus your daily practice.
-   **📈 Comprehensive Progress Tracking:** Visualize your journey with an XP and leveling system, detailed skill breakdowns, and a complete, reviewable history of every challenge and coaching conversation.
-   **🏆 Gamification & Motivation:** Stay engaged with daily streaks, unlockable achievements, and a competitive leaderboard to see how you stack up against other learners.
-   **🌐 Zero-Setup Local Mode:** Run the entire application in your browser without needing Firebase or Gemini API keys. This mode uses `localStorage` and provides template feedback, perfect for quick demos and UI testing.

---

## 🚀 Installation and Setup

You can run Mind Meld in two modes: a zero-dependency **Local Mode** for quick evaluation, or a **Full-Featured Mode** with Firebase and Gemini AI integration.

### 1. Running in Local Mode (No API Keys Required)

This is the fastest way to get started. The app will run entirely in your browser.

1.  Open the `config.ts` file.
2.  Ensure the feature flags are set to `false`:
    ```typescript
    const USE_FIREBASE = false;
    const USE_GEMINI = false;
    ```
3.  Open the `index.html` file in a modern web browser. That's it! The application will use your browser's `localStorage` for data persistence and provide template AI feedback.

### 2. Full Setup (Firebase & Gemini AI)

To enable all features, including user accounts and real AI coaching, follow these steps.

#### **Prerequisites:**

-   A [Firebase](https://firebase.google.com/) project.
-   A [Google Gemini API Key](https://aistudio.google.com/app/apikey).

#### **Setup Steps:**

1.  **Configure Firebase:**
    -   In the Firebase Console, create a new project.
    -   Go to **Authentication** -> **Sign-in method** and enable **Email/Password** and **Google**.
    -   Go to **Firestore Database** and create a new database in production mode.
    -   In your Firebase project settings, find and copy your web app's configuration credentials.

2.  **Configure the Application:**
    -   Open the `config.ts` file.
    -   Set the feature flags to `true`:
        ```typescript
        const USE_FIREBASE = true;
        const USE_GEMINI = true;
        ```
    -   Paste your Firebase credentials into the `firebaseConfig` object.
    -   **Important:** The Gemini API key is loaded from an environment variable. You must ensure `process.env.API_KEY` is available in your execution environment.

3.  **Run the App:**
    -   Open `index.html` in your browser. The app will now connect to your Firebase backend and the Gemini API.

---

## 🧭 How to Use the App

1.  **Set Your Goal:** When you first open the app, you'll be prompted to state a skill you want to improve.
2.  **Start Your First Coaching Session:** Your input immediately begins an interactive dialogue with the AI coach, who provides an actionable suggestion based on your goal.
3.  **Create Your Account:** After your initial coaching interaction, you can create an account to save your progress and access the full application.
4.  **Tackle Daily Challenges:** Once logged in, the Home screen presents your daily 60-second "Flash" challenge, tailored to your preferred categories.
5.  **Review & Learn:** After completing a challenge, you enter the "Learning Moment," an interactive chat screen where you receive AI feedback and can ask follow-up questions.
6.  **Track Your Growth:** Visit the **Progress**, **Skills**, and **Leaderboard** tabs to see your XP climb, review past conversations, and manage your skill preferences.

---

## 🛠️ Technologies Used

-   **Frontend:** React, TypeScript, Tailwind CSS
-   **AI & Backend:**
    -   **Google Gemini API (`gemini-2.5-flash`):** Powers the core AI coaching, personalized feedback, and dynamic challenge generation.
    -   **Firebase:** Provides robust services for Authentication (Email, Google) and a NoSQL database (Firestore).
-   **Core Libraries:** `lucide-react` for a clean and modern icon set.
-   **Architecture:** A Single Page Application (SPA) with a clean, service-oriented architecture (`firebaseService.ts`, `geminiService.ts`, etc.) that allows for easy toggling between local and cloud-based backends.

---

## 🤝 Contribution Guidelines

We welcome contributions! Please feel free to submit a pull request for any bug fixes or feature enhancements. For larger changes or feature suggestions, please open an issue first to discuss the idea.

---

## 📧 Contact & Support

For support or inquiries, please open an issue on the GitHub repository where this project is hosted.

---

## 📄 License

This project is licensed under the MIT License. See the `LICENSE` file for details.
```