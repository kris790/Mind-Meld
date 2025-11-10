import { GoogleGenAI, Type } from "@google/genai";
import { Challenge, AIFeedback, ChatMessage } from '../types';
import { geminiConfig } from "../config";

const ai = geminiConfig.enabled
  ? new GoogleGenAI({ apiKey: process.env.API_KEY! }) 
  : null;

const getTemplateFeedback = (challenge: Challenge, response: string): { feedback: AIFeedback, coachMessage: string } => {
  const analysis = response.length > 50
    ? "You provided a detailed response, which is great for showing thorough thinking."
    : "This is an excellent start! Your idea is clear.";
  
  const coachMessage = "That's a really interesting take. What was the first thing that came to your mind when you read the challenge?";
  
  return {
    feedback: { analysis },
    coachMessage
  };
};

export const getFeedbackForResponse = async (challenge: Challenge, response: string): Promise<{ feedback: AIFeedback, coachMessage: string }> => {
  if (!ai) {
    console.log("[Gemini Service] Running in template mode.");
    return Promise.resolve(getTemplateFeedback(challenge, response));
  }

  const defaultErrorFeedback = {
    feedback: {
      analysis: "You've taken the first step by completing the challenge! Consistently practicing is the best way to improve any skill."
    },
    coachMessage: "Great job completing the challenge! What part of it did you find most interesting?"
  };

  try {
    const prompt = `
      You are 'Meld', an AI coach specializing in communication and creative thinking. You are witty, insightful, and your primary goal is to provide immediate, actionable coaching that helps the user improve. You need to be a coach, not just a conversationalist.

      The user was given this challenge:
      - Challenge: "${challenge.question}"
      - Category: "${challenge.category}"

      Their response was:
      - Response: "${response}"

      Your task is to generate a JSON object with two fields: "analysis" and "coachMessage".

      **Your Thought Process:**
      1.  **Analyze the User's Approach:** First, silently analyze the user's response. What is their core strategy, tone, and what specific keywords reveal their thinking?
      2.  **Formulate a Core Insight ("analysis"):** Based on your analysis, create a single, punchy sentence that identifies the key technique or idea in their response. This is the 'what'.
      3.  **Craft an Actionable Coaching Message ("coachMessage"):** This is the most critical step. Build a message that immediately helps the user improve. It must:
          - **Acknowledge and Quote:** Start by positively acknowledging their response and quoting a specific, key phrase. This shows you're listening.
          - **Provide a Concrete Suggestion:** Immediately offer a specific, actionable refinement. This could be a way to add more impact, a different angle to consider, or a technique to make their idea stronger. This is the 'how'.
          - **Ask an Open-Ended Question:** End with a question that encourages the user to apply or build upon your suggestion. This keeps the dialogue moving forward.

      **CRITICAL RULES:**
      - **BE A COACH, NOT A CRITIC:** Your tone is positive and forward-looking. You build on their ideas, you don't just point out flaws.
      - **ACTIONABLE FROM THE START:** The user must get a clear, helpful suggestion in your very first message. Don't just ask reflective questions.
      - **You MUST quote a phrase from the user's response** in your 'coachMessage'.
      - **AVOID GENERIC PRAISE.** Do not use clichés like "Great job!", "Good start!". Be specific.
      - **The output MUST be valid JSON as specified in the schema.**

      **High-Quality Example:**
      - Challenge: "Convince someone to try a new, spicy food."
      - User's Response: "I would start by describing the complex layers of flavor, not just the heat. I'd mention the smoky chipotle and the hint of citrus, and compare it to a familiar, less scary food."
      - A good output would be:
      {
        "analysis": "De-risking a new experience by framing it with familiar, appealing sensory details is a masterful persuasion tactic.",
        "coachMessage": "Focusing on the 'smoky chipotle and the hint of citrus' is a fantastic, empathetic strategy. To build on that, what if you also tied it to a shared memory or experience? For instance, 'It has a smoky flavor, like that barbecue we both loved.' How could you weave a personal connection into your description to make it even more compelling?"
      }
    `;

    const result = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            analysis: { type: Type.STRING },
            coachMessage: { type: Type.STRING }
          },
          required: ["analysis", "coachMessage"]
        }
      }
    });
    
    const responseData = JSON.parse(result.text.trim());
    if (!responseData.analysis || !responseData.coachMessage) {
        return defaultErrorFeedback;
    }

    return {
      feedback: { analysis: responseData.analysis },
      coachMessage: responseData.coachMessage
    };
    
  } catch (error) {
    console.error("Error fetching feedback from Gemini API:", error);
    return defaultErrorFeedback;
  }
};

export const getFollowUpFeedback = async (
  history: ChatMessage[]
): Promise<string> => {
  if (!ai) {
    return Promise.resolve("That's a great point. How else could you approach this?");
  }
  
  const formattedHistory = history.map(turn => `${turn.author === 'user' ? 'User' : 'Coach'}: ${turn.content}`).join('\n');

  const prompt = `
    You are 'Meld', an AI coach specializing in communication and creative thinking. You are witty, insightful, and continuing a conversation with a user. Your goal is to help them reflect and learn, not just to answer questions.

    This is the conversation so far:
    ${formattedHistory}

    Your task is to provide the next response as Meld.

    **CRITICAL RULES:**
    - **Be genuinely curious.** Ask open-ended questions that encourage deeper thinking.
    - **Stay in character.** Maintain your persona as a witty, insightful, and supportive coach.
    - **Keep it concise and conversational.** Aim for 2-3 sentences.
    - **Avoid generic phrases.** Do not say "That's a great question" or "Good point." Engage with the substance of what the user said.
    - **Vary your sentence structure.**
    - **Respond only with the text of your reply.** Do not use JSON or any other formatting.

    User's last message was: "${history[history.length - 1].content}"

    Now, provide your next response as Meld.
  `;
  
  try {
    const result = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });
    
    return result.text.trim();

  } catch (error) {
    console.error("Error fetching follow-up feedback from Gemini API:", error);
    return "I had a bit of trouble processing that. Could you try rephrasing?";
  }
};


export const generatePersonalizedChallenge = async (skill: string): Promise<Challenge> => {
    const fallbackChallenge: Challenge = {
        id: 'personalized_fallback',
        category: 'Getting Started',
        question: `Here's a first step to improve ${skill}: Spend 60 seconds outlining the three most important sub-skills related to it.`,
        tip: 'Break down big goals into small, manageable pieces.'
    };
    
    if (!ai) {
        console.log("[Gemini Service] Running in template mode for personalized challenge.");
        return Promise.resolve(fallbackChallenge);
    }
    
    try {
        const prompt = `
            A user wants to improve the following skill: "${skill}".
            Your task is to generate an engaging, 60-second micro-challenge to help them get started.
            The challenge should be a concrete, actionable first step.
            Provide the output in the following JSON structure:
            {
              "category": "A relevant category for the skill (e.g., 'Productivity', 'Creative Thinking', 'Public Speaking')",
              "question": "The challenge question itself.",
              "tip": "A short, helpful tip related to the question."
            }

            RULES:
            - The question should be something a user can answer in writing in 60 seconds.
            - Keep all fields concise.
            - The tone should be encouraging and motivating.
        `;

        const result = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
            config: {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        category: { type: Type.STRING },
                        question: { type: Type.STRING },
                        tip: { type: Type.STRING }
                    },
                    required: ["category", "question", "tip"]
                }
            }
        });

        const challengeData = JSON.parse(result.text.trim());
        return {
            id: `gemini_${Date.now()}`,
            ...challengeData
        };

    } catch(error) {
        console.error("Error generating personalized challenge from Gemini API:", error);
        return fallbackChallenge;
    }
};